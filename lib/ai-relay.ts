/**
 * 服务端 AI 中转引擎（lib/ai-relay.ts）
 * 仅服务端 Route Handler 调用：保护 AI API 密钥（NFR-07），密钥仅读服务端
 * 运行时配置或环境变量，不暴露给前端；负责构建 Prompt、调用云端模型（30s 超时）、
 * 校验输出、与错误码映射（§2.2：10001/10004/10005/10006/10007/10010）。
 */
import type { FortuneResult } from "@/domain/types";
import { ensureConfigLoaded, getAiConfig } from "@/lib/ai-config";

/** H1 请求体（对齐《接口设计文档》§4.1.1；input_fingerprint 为客户端补充，用于服务端回显与幂等） */
export interface AiRelayRequest {
  request_id: string;
  report_type: "DAILY" | "DIVINATION";
  fortune_date: string;
  input_fingerprint?: string;
  hexagram: { original: string; changing: string; moving_lines: number[] };
  fortune_result: FortuneResult;
  evidence: { source: string; passage_id: string; text: string; rule_id: string }[];
  prompt_version: string;
}

/** H1 成功响应 data（对齐 §4.1.1） */
export interface AiRelaySuccessData {
  request_id: string;
  input_fingerprint: string;
  status: "SUCCESS";
  explanation: {
    overall: { state: string; conclusion: string; caution: string; action_suggestion: string };
    dimensions: {
      career: { conclusion: string; explanation: string; action_suggestion: string };
      study: { conclusion: string; explanation: string; action_suggestion: string };
      finance: { conclusion: string; explanation: string; action_suggestion: string };
      relationships: { conclusion: string; explanation: string; action_suggestion: string };
      travel: { conclusion: string; explanation: string; action_suggestion: string };
    };
  };
  model_name: string;
  prompt_version: string;
}

/** 中转环境（密钥仅服务端 env，不落前端） */
export interface RelayEnv {
  apiKey?: string;
  baseUrl?: string;
  modelName?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

/** 业务错误（携带 code，映射 §2.2） */
export class RelayError extends Error {
  constructor(
    public code: number,
    message: string,
  ) {
    super(message);
    this.name = "RelayError";
  }
}

const DIMENSIONS = ["career", "study", "finance", "relationships", "travel"] as const;

/** 校验 H1 请求体（§2.2 10001） */
export function validateRelayRequest(body: unknown): AiRelayRequest {
  if (!body || typeof body !== "object") {
    throw new RelayError(10001, "invalid body");
  }
  const b = body as Record<string, unknown>;
  if (typeof b.request_id !== "string" || b.request_id.length === 0) {
    throw new RelayError(10001, "request_id is required");
  }
  if (b.report_type !== "DAILY" && b.report_type !== "DIVINATION") {
    throw new RelayError(10001, "report_type must be DAILY or DIVINATION");
  }
  if (typeof b.fortune_date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(b.fortune_date)) {
    throw new RelayError(10001, "fortune_date must be YYYY-MM-DD");
  }
  if (typeof b.prompt_version !== "string" || b.prompt_version.length === 0) {
    throw new RelayError(10001, "prompt_version is required");
  }

  const hexagram = b.hexagram as Record<string, unknown> | undefined;
  if (!hexagram || typeof hexagram.original !== "string" || typeof hexagram.changing !== "string") {
    throw new RelayError(10001, "hexagram.original/changing are required");
  }
  if (!Array.isArray(hexagram.moving_lines)) {
    throw new RelayError(10001, "hexagram.moving_lines is required");
  }

  const fortune = b.fortune_result as Record<string, unknown> | undefined;
  if (!fortune || typeof fortune.overall !== "string") {
    throw new RelayError(10001, "fortune_result.overall is required");
  }
  for (const d of DIMENSIONS) {
    if (typeof fortune[d] !== "string") {
      throw new RelayError(10001, `fortune_result.${d} is required`);
    }
  }

  if (!Array.isArray(b.evidence)) {
    throw new RelayError(10001, "evidence is required");
  }
  for (const item of b.evidence as unknown[]) {
    const e = item as Record<string, unknown>;
    if (!e || typeof e.source !== "string" || typeof e.passage_id !== "string" || typeof e.rule_id !== "string") {
      throw new RelayError(10001, "evidence item fields are required");
    }
  }

  return {
    request_id: b.request_id,
    report_type: b.report_type,
    fortune_date: b.fortune_date,
    input_fingerprint: typeof b.input_fingerprint === "string" ? b.input_fingerprint : undefined,
    hexagram: {
      original: hexagram.original,
      changing: hexagram.changing,
      moving_lines: (hexagram.moving_lines as number[]).map(Number),
    },
    fortune_result: {
      overall: fortune.overall,
      career: fortune.career as string,
      study: fortune.study as string,
      finance: fortune.finance as string,
      relationships: fortune.relationships as string,
      travel: fortune.travel as string,
    },
    evidence: (b.evidence as Record<string, unknown>[]).map((e) => ({
      source: e.source as string,
      passage_id: e.passage_id as string,
      text: typeof e.text === "string" ? e.text : "",
      rule_id: e.rule_id as string,
    })),
    prompt_version: b.prompt_version,
  };
}

/** 构建发送给云端模型的 Prompt（仅使用输入证据，禁止编造出处/修改结论） */
export function buildPrompt(req: AiRelayRequest): string {
  const evidenceLines = req.evidence
    .map((e) => `- 出处：${e.source}（${e.passage_id}）原文：${e.text}`)
    .join("\n");
  return [
    "你是传统文化白话解读助手。仅基于下方给定的规则结论与典籍依据，将结论转化为现代白话，" +
      "并给出通俗解释与行动建议。",
    "",
    "硬性约束：",
    "1. 不得自行计算卦象、决定吉凶、修改结论；overall.state 与各维度 conclusion 必须逐字等于给定的规则结论。",
    "2. 只能引用下方提供的典籍依据，禁止编造出处或补充依据。",
    "3. 只输出 JSON，不要输出任何解释性文字或 Markdown 代码块。",
    "",
    `本卦：${req.hexagram.original}；变卦：${req.hexagram.changing}；动爻：${JSON.stringify(req.hexagram.moving_lines)}`,
    `运势日期：${req.fortune_date}`,
    "",
    "规则结论：",
    `overall: ${req.fortune_result.overall}`,
    `career: ${req.fortune_result.career}`,
    `study: ${req.fortune_result.study}`,
    `finance: ${req.fortune_result.finance}`,
    `relationships: ${req.fortune_result.relationships}`,
    `travel: ${req.fortune_result.travel}`,
    "",
    "典籍依据：",
    evidenceLines || "（无）",
    "",
    `输出 JSON 结构（字段名固定）：`,
    `{"overall":{"state":"<等于 overall 结论>","conclusion":"<白话结论>","caution":"<注意事项>","action_suggestion":"<行动建议>"},` +
      `"dimensions":{"career":{"conclusion":"<等于 career 结论>","explanation":"<白话解释>","action_suggestion":"<行动建议>"},` +
      `"study":{...},"finance":{...},"relationships":{...},"travel":{...}}}`,
  ].join("\n");
}

/** 输出校验（§2.2：10006 格式错误 / 10007 结论冲突） */
export function parseAndValidateOutput(
  raw: string,
  req: AiRelayRequest,
): AiRelaySuccessData["explanation"] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new RelayError(10006, "AI returned invalid JSON");
  }
  if (!parsed || typeof parsed !== "object") {
    throw new RelayError(10006, "AI returned invalid structure");
  }
  const p = parsed as Record<string, unknown>;
  const overall = p.overall as Record<string, unknown> | undefined;
  const dimensions = p.dimensions as Record<string, unknown> | undefined;
  if (
    !overall ||
    typeof overall.state !== "string" ||
    typeof overall.conclusion !== "string" ||
    typeof overall.caution !== "string" ||
    typeof overall.action_suggestion !== "string" ||
    !dimensions
  ) {
    throw new RelayError(10006, "AI output missing required fields");
  }

  const result: AiRelaySuccessData["explanation"] = {
    overall: {
      state: overall.state,
      conclusion: overall.conclusion,
      caution: overall.caution,
      action_suggestion: overall.action_suggestion,
    },
    dimensions: {} as AiRelaySuccessData["explanation"]["dimensions"],
  };
  for (const d of DIMENSIONS) {
    const dim = dimensions[d] as Record<string, unknown> | undefined;
    if (
      !dim ||
      typeof dim.conclusion !== "string" ||
      typeof dim.explanation !== "string" ||
      typeof dim.action_suggestion !== "string"
    ) {
      throw new RelayError(10006, `AI output missing dimension ${d}`);
    }
    result.dimensions[d] = {
      conclusion: dim.conclusion,
      explanation: dim.explanation,
      action_suggestion: dim.action_suggestion,
    };
  }

  // 结论冲突校验（FR-802）：总体状态与各维度结论必须与规则结论一致，拒绝被修改
  if (result.overall.state !== req.fortune_result.overall) {
    throw new RelayError(10007, "AI modified overall conclusion");
  }
  for (const d of DIMENSIONS) {
    if (result.dimensions[d].conclusion !== req.fortune_result[d]) {
      throw new RelayError(10007, `AI modified ${d} conclusion`);
    }
  }

  return result;
}

/** 调用云端模型（30s 超时）；异常映射 §2.2（10004 超时 / 10005 不可用 / 10010 离线） */
export async function callCloudModel(req: AiRelayRequest, env: RelayEnv): Promise<string> {
  await ensureConfigLoaded();
  // 优先级：测试注入 env > 运行时配置（AI 设置页/持久化） > 环境变量（getAiConfig 内置回退）
  const cfg = getAiConfig();
  const apiKey = env.apiKey ?? cfg.apiKey;
  const baseUrl = env.baseUrl ?? cfg.baseUrl;
  if (!apiKey || !baseUrl) {
    throw new RelayError(10005, "AI service is not configured");
  }

  const timeoutMs = env.timeoutMs ?? cfg.timeoutMs;
  const fetchImpl = env.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let res: Response;
  try {
    res = await fetchImpl(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: env.modelName ?? cfg.modelName ?? "default",
        messages: [{ role: "user", content: buildPrompt(req) }],
        temperature: 0,
      }),
      signal: controller.signal,
    });
  } catch (err) {
    clearTimeout(timer);
    if (err instanceof Error && err.name === "AbortError") {
      throw new RelayError(10004, "AI service timeout");
    }
    // 网络异常 → 离线（10010）
    throw new RelayError(10010, "offline, use local template");
  }

  clearTimeout(timer);
  if (!res.ok) {
    throw new RelayError(10005, `AI service unavailable (HTTP ${res.status})`);
  }

  const body = (await res.json()) as { choices?: { message?: { content?: string } }[] };
  const content = body.choices?.[0]?.message?.content;
  if (typeof content !== "string" || content.length === 0) {
    throw new RelayError(10006, "AI returned empty content");
  }
  return content;
}

/** 服务端任务状态（H1/H2 共享内存存储；单实例本地应用足够，重启即失效，幂等以客户端本地库为准） */
export type RelayTaskStatus = "PENDING" | "SUCCESS" | "FAILED";

export interface RelayTask {
  request_id: string;
  input_fingerprint: string;
  status: RelayTaskStatus;
  data?: AiRelaySuccessData;
  error?: string;
}

const taskStore = new Map<string, RelayTask>();

export function getRelayTask(requestId: string): RelayTask | undefined {
  return taskStore.get(requestId);
}

export function setRelayTask(task: RelayTask): void {
  taskStore.set(task.request_id, task);
}

/** 服务端内容指纹（客户端未提供 input_fingerprint 时的回退：由请求内容确定性哈希） */
export async function deriveContentFingerprint(req: AiRelayRequest): Promise<string> {
  const canonical = JSON.stringify({
    report_type: req.report_type,
    fortune_date: req.fortune_date,
    hexagram: req.hexagram,
    fortune_result: req.fortune_result,
    evidence: req.evidence,
    prompt_version: req.prompt_version,
  });
  const data = new TextEncoder().encode(canonical);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}