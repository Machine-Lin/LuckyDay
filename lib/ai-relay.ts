/**
 * 服务端 AI 中转引擎（lib/ai-relay.ts）
 * 仅服务端 Route Handler 调用：保护 AI API 密钥（NFR-07），密钥仅读服务端
 * 运行时配置或环境变量，不暴露给前端；负责构建 Prompt、调用云端模型（30s 超时）、
 * 校验输出、与错误码映射（§2.2：10001/10004/10005/10006/10007/10010）。
 */
import type { FortuneResult } from "@/domain/types";
import type { BaziResult, Pillar } from "@/domain/bazi";
import { ensureConfigLoaded, getAiConfig } from "@/lib/ai-config";
import { DIVINATION_DIMENSIONS } from "@/services/types";
import type { DimensionsExplanation, DivinationDimensionsExplanation } from "@/services/types";

/** H1 请求体（对齐《接口设计文档》§4.1.1；input_fingerprint 为客户端补充，用于服务端回显与幂等） */
export interface AiRelayRequest {
  request_id: string;
  report_type: "DAILY" | "DIVINATION";
  fortune_date: string;
  divination_topic?: string;
  bazi?: BaziResult;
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
    dimensions: DimensionsExplanation | DivinationDimensionsExplanation;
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
  if (b.report_type === "DIVINATION" && (typeof b.divination_topic !== "string" || b.divination_topic.trim().length === 0)) {
    throw new RelayError(10001, "divination_topic is required for DIVINATION");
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
    divination_topic: typeof b.divination_topic === "string" ? b.divination_topic : undefined,
    bazi:
      b.bazi && typeof b.bazi === "object" && typeof (b.bazi as Record<string, unknown>).dayMaster === "string"
        ? (b.bazi as BaziResult)
        : undefined,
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

/** 将个人八字档案格式化为 Prompt 可读的摘要（四柱 + 日主 + 十神 + 五行分布） */
function formatBazi(bazi?: BaziResult): string {
  if (!bazi || !bazi.dayMaster) return "（未填写出生档案）";
  const p = bazi.pillars;
  const pillarStr = p
    ? [p.year, p.month, p.day, p.hour]
        .filter((x): x is Pillar => Boolean(x))
        .map((x) => `${x.stem}${x.branch}`)
        .join(" ")
    : "";
  const elems = bazi.fiveElements
    ? Object.entries(bazi.fiveElements)
        .filter(([, v]) => (v ?? 0) > 0)
        .map(([k, v]) => `${k}${v}`)
        .join(" ")
    : "";
  const tenGods = bazi.tenGods?.length ? bazi.tenGods.join(" ") : "";
  const parts: string[] = [];
  if (pillarStr) parts.push(`四柱：${pillarStr}`);
  parts.push(`日主：${bazi.dayMaster}`);
  if (tenGods) parts.push(`十神：${tenGods}`);
  if (elems) parts.push(`五行分布：${elems}`);
  return parts.join("；");
}

/** 构建发送给云端模型的 Prompt（仅使用输入证据，禁止编造出处/修改结论） */
export function buildPrompt(req: AiRelayRequest): string {
  const evidenceLines = req.evidence
    .map((e) => `- 出处：${e.source}（${e.passage_id}）原文：${e.text}`)
    .join("\n");
  const baziLine = formatBazi(req.bazi);

  if (req.report_type === "DIVINATION") {
    const topic = req.divination_topic?.trim() || "所问事项";
    return [
      "你是传统文化白话占卜解读助手。用户进行的是「专项占卜」，所问事项为：" + topic + "。",
      "请仅基于下方给定的规则结论与典籍依据，围绕该所问事项进行分维度白话解读，并给出针对性建议。",
      "",
      "硬性约束：",
      "1. 不得自行计算卦象、决定吉凶、修改结论；overall.state 必须逐字等于给定的规则结论。",
      "2. 各维度 conclusion 必须逐字等于对应的规则结论（见下方「规则结论」）。",
      "3. 只能引用下方提供的典籍依据，禁止编造出处或补充依据。",
      "4. explanation 必须紧扣用户所问事项「" + topic + "」展开，不得出现与事项无关的通用表述。",
      "5. action_suggestion（建议）必须综合「卦象吉凶与动爻指向 + 个人档案（日主/五行强弱）+ 下方典籍依据」三方面，围绕「" + topic + "」给出具体可落地的建议。",
      "6. 禁止输出「暂无足够依据」「没有给出更多判断依据」等占位性表述；每个维度都要结合卦象与个人档案给出具体解读。",
      "7. 只输出 JSON，不要输出任何解释性文字或 Markdown 代码块。",
      "",
      `本卦：${req.hexagram.original}；变卦：${req.hexagram.changing}；动爻：${JSON.stringify(req.hexagram.moving_lines)}`,
      `占卜日期：${req.fortune_date}`,
      `所问事项：${topic}`,
      `个人档案：${baziLine}`,
      "",
      "规则结论：",
      `overall: ${req.fortune_result.overall}`,
      `situation: ${req.fortune_result.overall}`,
      `trend: ${req.fortune_result.overall}`,
      `risk: ${req.fortune_result.overall}`,
      `outcome: ${req.fortune_result.overall}`,
      "",
      "典籍依据：",
      evidenceLines || "（无）",
      "",
      "输出 JSON 结构（字段名固定）：",
      `{"overall":{"state":"<等于 overall 结论>","conclusion":"<针对所问事项的白话结论>","caution":"<注意事项>","action_suggestion":"<针对所问事项的行动建议>"},` +
        `"dimensions":{"situation":{"conclusion":"<等于 situation 结论>","explanation":"<针对所问事项现状的白话解释>","action_suggestion":"<建议>"},` +
        `"trend":{"conclusion":"<等于 trend 结论>","explanation":"<针对所问事项趋势的白话解释>","action_suggestion":"<建议>"},` +
        `"risk":{"conclusion":"<等于 risk 结论>","explanation":"<针对所问事项风险的白话解释>","action_suggestion":"<建议>"},` +
        `"outcome":{"conclusion":"<等于 outcome 结论>","explanation":"<针对所问事项结果的白话解释>","action_suggestion":"<建议>"}}}`,
    ].join("\n");
  }

  return [
    "你是传统文化白话解读助手。仅基于下方给定的规则结论与典籍依据，将结论转化为现代白话，" +
      "并结合本卦/变卦/动爻与个人八字档案，对每个维度给出通俗解释与行动建议。",
    "",
    "硬性约束：",
    "1. 不得自行计算卦象、决定吉凶、修改结论；overall.state 与各维度 conclusion 必须逐字等于给定的规则结论。",
    "2. 只能引用下方提供的典籍依据，禁止编造出处或补充依据。",
    "3. 每个维度的 explanation 要结合卦象与个人档案展开。",
    "4. action_suggestion（建议）必须综合「卦象吉凶与动爻指向 + 个人档案（日主/五行强弱）+ 下方典籍依据」三方面，给出具体可落地的行动建议。",
    "5. 禁止输出「暂无足够依据」「没有给出更多判断依据」等占位性表述。",
    "6. 只输出 JSON，不要输出任何解释性文字或 Markdown 代码块。",
    "",
    `本卦：${req.hexagram.original}；变卦：${req.hexagram.changing}；动爻：${JSON.stringify(req.hexagram.moving_lines)}`,
    `运势日期：${req.fortune_date}`,
    `个人档案：${baziLine}`,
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

  const dimKeys =
    req.report_type === "DIVINATION"
      ? (DIVINATION_DIMENSIONS.map((d) => d.key) as string[])
      : (DIMENSIONS as unknown as string[]);
  for (const d of dimKeys) {
    const dim = dimensions[d] as Record<string, unknown> | undefined;
    if (
      !dim ||
      typeof dim.conclusion !== "string" ||
      typeof dim.explanation !== "string" ||
      typeof dim.action_suggestion !== "string"
    ) {
      throw new RelayError(10006, `AI output missing dimension ${d}`);
    }
    (result.dimensions as Record<string, unknown>)[d] = {
      conclusion: dim.conclusion,
      explanation: dim.explanation,
      action_suggestion: dim.action_suggestion,
    };
  }

  // 结论冲突校验（FR-802）：总体状态必须与规则结论一致；各维度结论也必须对齐规则结论
  if (result.overall.state !== req.fortune_result.overall) {
    throw new RelayError(10007, "AI modified overall conclusion");
  }
  // 每日运势维度对齐各自规则结论；专项占卜四维度统一对齐 overall 规则结论
  const conclusionSource =
    req.report_type === "DIVINATION"
      ? (Object.fromEntries(
          DIVINATION_DIMENSIONS.map((d) => [d.key, req.fortune_result.overall]),
        ) as Record<string, string>)
      : (req.fortune_result as unknown as Record<string, string>);
  for (const d of dimKeys) {
    const dimConclusion = (result.dimensions as Record<string, { conclusion: string }>)[d]
      ?.conclusion;
    if (dimConclusion !== conclusionSource[d]) {
      throw new RelayError(10007, `AI modified ${d} conclusion`);
    }
  }

  return result;
}

/** 调用云端模型（30s 超时）；异常映射 §2.2（10004 超时 / 10005 不可用 / 10010 离线） */
export async function callCloudModel(
  req: AiRelayRequest,
  env: RelayEnv,
  userId: string,
): Promise<string> {
  await ensureConfigLoaded();
  // 优先级：测试注入 env > 该用户运行时配置（AI 设置页/持久化） > 环境变量（getAiConfig 内置回退）
  const cfg = getAiConfig(userId);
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
  /** 任务归属的匿名用户 ID（HttpOnly Cookie），按用户隔离，避免跨用户查询他人任务 */
  user_id: string;
  request_id: string;
  input_fingerprint: string;
  status: RelayTaskStatus;
  data?: AiRelaySuccessData;
  error?: string;
}

const taskStore = new Map<string, RelayTask>();

/** 任务键：user_id + request_id 复合，保证不同用户的任务互不可见 */
function taskKey(userId: string, requestId: string): string {
  return `${userId}:${requestId}`;
}

export function getRelayTask(userId: string, requestId: string): RelayTask | undefined {
  return taskStore.get(taskKey(userId, requestId));
}

export function setRelayTask(task: RelayTask): void {
  taskStore.set(taskKey(task.user_id, task.request_id), task);
}

/** 服务端内容指纹（客户端未提供 input_fingerprint 时的回退：由请求内容确定性哈希） */
export async function deriveContentFingerprint(req: AiRelayRequest): Promise<string> {
  const canonical = JSON.stringify({
    report_type: req.report_type,
    fortune_date: req.fortune_date,
    divination_topic: req.divination_topic ?? "",
    bazi: req.bazi ?? null,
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