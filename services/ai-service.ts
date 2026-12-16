/**
 * AI 解读服务（services/ai-service.ts，L9/L10）
 * 编排 AI 解读：生成指纹 → 查缓存 → 调云端 AI（经 H1 中转）→ 校验 → 落库；
 * 失败/超时/离线时降级为本地固定模板（FR-605~FR-612、FR-801~FR-803）。
 * 密钥仅存服务端 env，本服务只通过 HTTP 调用 H1，不接触密钥（NFR-07）。
 */
import { getDbClient, type AiRepository } from "@/lib/db";
import { generateFingerprint, CALENDAR_CALIBER } from "@/lib/fingerprint";
import type { AiExplanation, DimensionExplanation, ExplainInput } from "./types";
import { deriveRequestId } from "./calculation";

/** H1/H2 统一响应包装（§1.4） */
export interface RelayResponse {
  code: number;
  message: string;
  data: unknown;
}

/** AI 中转客户端（可注入，便于测试；默认走 HTTP fetch） */
export interface AiRelayClient {
  post(body: Record<string, unknown>): Promise<RelayResponse>;
  getStatus(requestId: string): Promise<RelayResponse>;
}

/** 默认 HTTP 中转客户端（浏览器/服务端均可用，相对路径） */
export function createHttpRelay(): AiRelayClient {
  return {
    async post(body) {
      const res = await fetch("/api/ai/fortune-explanation", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(process.env.NEXT_PUBLIC_AI_RELAY_TOKEN
            ? { "x-relay-token": process.env.NEXT_PUBLIC_AI_RELAY_TOKEN }
            : {}),
        },
        body: JSON.stringify(body),
      });
      return (await res.json()) as RelayResponse;
    },
    async getStatus(requestId) {
      const res = await fetch(`/api/ai/fortune-explanation/${encodeURIComponent(requestId)}`, {
        method: "GET",
      });
      return (await res.json()) as RelayResponse;
    },
  };
}

/** 由 ExplainInput 计算输入指纹（FR-605） */
export async function computeInputFingerprint(input: ExplainInput): Promise<string> {
  return generateFingerprint({
    userId: input.userId,
    fortuneDate: input.fortuneDate,
    flips: input.flips,
    caliber: CALENDAR_CALIBER,
    profileVersion: input.versions.profileVersion,
    versions: input.versions,
  });
}

/** 本地固定降级模板（FR-801~FR-803）：结论对齐规则结论，白话解释与行动建议由模板生成 */
export function buildFallbackExplanation(input: ExplainInput, requestId: string, fingerprint: string): AiExplanation {
  const { fortuneResult, hexagram } = input;
  const dimension = (label: string, conclusion: string): DimensionExplanation => ({
    conclusion,
    explanation: `从「${label}」维度看，今日方向为「${conclusion}」，宜顺应其势、循序渐进。`,
    action_suggestion: "行动前充分了解信息，稳妥推进。",
  });
  return {
    requestId,
    inputFingerprint: fingerprint,
    status: "DEGRADED",
    degraded: true,
    overall: {
      state: fortuneResult.overall,
      conclusion: `今日「${hexagram.original}」卦象提示：${fortuneResult.overall}。宜结合自身实际情况谨慎行事。`,
      caution: "本解读为本地固定模板生成，仅供参考，不构成决策依据。",
      action_suggestion: "建议结合典籍依据与个人实际情况综合判断。",
    },
    dimensions: {
      career: dimension("事业", fortuneResult.career),
      study: dimension("学习", fortuneResult.study),
      finance: dimension("财务", fortuneResult.finance),
      relationships: dimension("人际", fortuneResult.relationships),
      travel: dimension("出行", fortuneResult.travel),
    },
    promptVersion: input.promptVersion,
  };
}

/** 将 H1 成功响应 data 转为 AiExplanation */
function toAiExplanation(
  data: Record<string, unknown>,
  requestId: string,
  fingerprint: string,
  fallbackPromptVersion: string,
): AiExplanation {
  const explanation = data.explanation as Record<string, unknown>;
  const overall = explanation.overall as Record<string, unknown>;
  const dimensions = explanation.dimensions as Record<string, Record<string, unknown>>;
  return {
    requestId,
    inputFingerprint: fingerprint,
    status: "SUCCESS",
    degraded: false,
    overall: {
      state: overall.state as string,
      conclusion: overall.conclusion as string,
      caution: overall.caution as string,
      action_suggestion: overall.action_suggestion as string,
    },
    dimensions: {
      career: dimensions.career as unknown as DimensionExplanation,
      study: dimensions.study as unknown as DimensionExplanation,
      finance: dimensions.finance as unknown as DimensionExplanation,
      relationships: dimensions.relationships as unknown as DimensionExplanation,
      travel: dimensions.travel as unknown as DimensionExplanation,
    },
    modelName: typeof data.model_name === "string" ? data.model_name : undefined,
    promptVersion: typeof data.prompt_version === "string" ? data.prompt_version : fallbackPromptVersion,
  };
}

/** 从落库 JSON 反序列化 AiExplanation（容错） */
export function deserializeAiExplanation(json: string): AiExplanation | null {
  try {
    return JSON.parse(json) as AiExplanation;
  } catch {
    return null;
  }
}

/** L10：按输入指纹读取缓存结果（FR-606）；仅返回云端成功记录 */
export async function getCachedByFingerprint(fingerprint: string): Promise<AiExplanation | null> {
  const client = await getDbClient();
  const row = await client.repositories.ai.getSuccessByFingerprint(fingerprint);
  if (!row || !row.result_json) return null;
  return deserializeAiExplanation(row.result_json);
}

/**
 * L9：AI 解读编排（指纹 → 缓存 → 云端 → 校验 → 落库，失败降级）
 * @param input 解读输入（含投币数据与版本快照，用于指纹）
 * @param relay AI 中转客户端（默认 HTTP；测试注入）
 */
export async function explain(
  input: ExplainInput,
  relay: AiRelayClient = createHttpRelay(),
): Promise<AiExplanation> {
  const client = await getDbClient();
  const aiRepo = client.repositories.ai;

  const fingerprint = await computeInputFingerprint(input);

  // 1. 缓存优先（FR-606）：命中已保存成功结果直接返回，不重复调用 AI
  const cached = await getCachedByFingerprint(fingerprint);
  if (cached) return cached;

  // 2. 幂等标识（FR-607）：request_id 由指纹 + 报告类型确定性派生
  const requestId = input.requestId ?? (await deriveRequestId(fingerprint, input.reportType));

  // 3. 已存在同 request_id 的成功记录 → 直接返回（幂等）
  const existing = await aiRepo.getByRequestId(requestId);
  if (existing?.request_status === "SUCCESS" && existing.result_json) {
    const saved = deserializeAiExplanation(existing.result_json);
    if (saved) return saved;
  }

  // 4. 落库 PENDING 记录（若尚未存在）
  let recordId: number;
  if (existing) {
    recordId = existing.id;
  } else {
    recordId = await aiRepo.createRecord({
      request_id: requestId,
      input_fingerprint: fingerprint,
      report_type: input.reportType,
      report_id: input.reportId ?? null,
      model_name: null,
      prompt_version: input.promptVersion,
      result_json: null,
      error_message: null,
    });
  }

  // 5. 组装 H1 请求体（snake_case，对齐 §4.1.1；附 input_fingerprint 供服务端回显）
  const body = {
    request_id: requestId,
    report_type: input.reportType,
    fortune_date: input.fortuneDate,
    input_fingerprint: fingerprint,
    hexagram: {
      original: input.hexagram.original,
      changing: input.hexagram.changing,
      moving_lines: input.hexagram.movingLines,
    },
    fortune_result: input.fortuneResult,
    evidence: input.evidence.map((e) => ({
      source: e.source,
      passage_id: e.passageId,
      text: e.text,
      rule_id: e.ruleId,
    })),
    prompt_version: input.promptVersion,
  };

  // 6. 调用云端 AI（30s 超时在 H1 服务端控制）
  let res: RelayResponse;
  try {
    res = await relay.post(body);
  } catch {
    return degrade(input, requestId, fingerprint, recordId, aiRepo, "offline");
  }

  // 成功
  if (res.code === 0 && res.data && typeof res.data === "object") {
    const data = res.data as Record<string, unknown>;
    if (data.explanation) {
      const aiExp = toAiExplanation(data, requestId, fingerprint, input.promptVersion);
      await aiRepo.updateStatus(recordId, {
        request_status: "SUCCESS",
        result_json: JSON.stringify(aiExp),
      });
      return aiExp;
    }
  }

  // 幂等命中（10002）：服务端已保存结果，直接采用
  if (res.code === 10002 && res.data && typeof res.data === "object") {
    const data = res.data as Record<string, unknown>;
    if (data.explanation) {
      const aiExp = toAiExplanation(data, requestId, fingerprint, input.promptVersion);
      await aiRepo.updateStatus(recordId, {
        request_status: "SUCCESS",
        result_json: JSON.stringify(aiExp),
      });
      return aiExp;
    }
  }

  // 任务执行中（10003）：轮询 H2 查询状态（FR-608），有界等待
  if (res.code === 10003) {
    const polled = await pollPending(relay, requestId, fingerprint, input.promptVersion, recordId, aiRepo);
    if (polled) return polled;
  }

  // 降级（10004 超时 / 10005 不可用 / 10006 格式错误 / 10007 结论冲突 / 10010 离线）
  return degrade(input, requestId, fingerprint, recordId, aiRepo, res.message);
}

/** 有界轮询 H2（最多 ~2s），等待另一标签页的同指纹任务完成（FR-608） */
async function pollPending(
  relay: AiRelayClient,
  requestId: string,
  fingerprint: string,
  fallbackPromptVersion: string,
  recordId: number,
  aiRepo: AiRepository,
): Promise<AiExplanation | null> {
  for (let i = 0; i < 10; i++) {
    await new Promise((r) => setTimeout(r, 200));
    const statusRes = await relay.getStatus(requestId);
    if (statusRes.code === 0 && statusRes.data && typeof statusRes.data === "object") {
      const data = statusRes.data as Record<string, unknown>;
      if (data.status === "SUCCESS" && data.explanation) {
        const aiExp = toAiExplanation(data, requestId, fingerprint, fallbackPromptVersion);
        await aiRepo.updateStatus(recordId, {
          request_status: "SUCCESS",
          result_json: JSON.stringify(aiExp),
        });
        return aiExp;
      }
      if (data.status === "FAILED") {
        return null;
      }
    }
    if (statusRes.code === 10008) return null;
  }
  return null;
}

/** 降级处理：本地固定模板 + 落库 FAILED */
async function degrade(
  input: ExplainInput,
  requestId: string,
  fingerprint: string,
  recordId: number,
  aiRepo: AiRepository,
  reason: string,
): Promise<AiExplanation> {
  await aiRepo.updateStatus(recordId, {
    request_status: "FAILED",
    error_message: reason || "AI unavailable",
  });
  return buildFallbackExplanation(input, requestId, fingerprint);
}