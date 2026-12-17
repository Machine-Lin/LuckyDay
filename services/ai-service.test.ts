/**
 * AI 解读服务单元测试（services/ai-service）
 * 覆盖 FR-605~FR-612、FR-801~FR-803：
 *  - 输入指纹确定性（FR-605）
 *  - 缓存优先（FR-606）、幂等（FR-607）
 *  - 云端成功 / 10002 幂等命中 / 10003 轮询（FR-608）
 *  - 离线与各类错误码降级为本地模板（FR-801~FR-803）
 */
import { describe, it, expect } from "vitest";
import { getDbClient } from "@/lib/db";
import { getCurrentVersions } from "@/lib/version";
import { buildCoinFlip } from "@/domain/liuyao";
import type { CoinFlip } from "@/domain/liuyao";
import {
  computeInputFingerprint,
  buildFallbackExplanation,
  deserializeAiExplanation,
  explain,
  type AiRelayClient,
  type RelayResponse,
} from "./ai-service";
import { deriveRequestId } from "./calculation";
import type { ExplainInput } from "./types";

/** 构造六次投币记录 */
function flips(): CoinFlip[] {
  const sides: ("HEADS" | "TAILS")[][] = [
    ["HEADS", "HEADS", "TAILS"],
    ["HEADS", "TAILS", "TAILS"],
    ["HEADS", "HEADS", "HEADS"],
    ["TAILS", "TAILS", "TAILS"],
    ["HEADS", "HEADS", "TAILS"],
    ["HEADS", "TAILS", "TAILS"],
  ];
  return sides.map((s, i) => buildCoinFlip(i + 1, s, `2025-01-01T00:00:0${i}+08:00`));
}

/** 构造 AI 解读输入 */
function makeInput(overrides: Partial<ExplainInput> = {}): ExplainInput {
  return {
    userId: 1,
    reportType: "DAILY",
    fortuneDate: "2025-01-01",
    flips: flips(),
    hexagram: { original: "乾", changing: "乾", movingLines: [] },
    fortuneResult: {
      overall: "宜守",
      career: "稳步",
      study: "专注",
      finance: "谨慎",
      relationships: "和睦",
      travel: "宜缓",
    },
    evidence: [{ source: "周易", passageId: "P1", text: "元亨利贞", ruleId: "HEX_001", plainExplanation: "大吉" }],
    promptVersion: "v1.0",
    versions: getCurrentVersions(),
    ...overrides,
  };
}

/** 构造 H1 成功响应 data（snake_case 结构，对齐 §4.1.1） */
function makeSuccessData(reportType: "DAILY" | "DIVINATION"): {
  model_name: string;
  prompt_version: string;
  explanation: {
    overall: Record<string, string>;
    dimensions: Record<string, Record<string, string>>;
  };
} {
  const dim = (conclusion: string) => ({
    conclusion,
    explanation: "白话解释",
    action_suggestion: "行动建议",
  });
  const daily = { career: dim("稳步"), study: dim("专注"), finance: dim("谨慎"), relationships: dim("和睦"), travel: dim("宜缓") };
  const div = { situation: dim("现状"), trend: dim("趋势"), risk: dim("风险"), outcome: dim("结果") };
  return {
    model_name: "deepseek-chat",
    prompt_version: "v1.0",
    explanation: {
      overall: { state: "宜守", conclusion: "总体结论", caution: "注意事项", action_suggestion: "总体建议" },
      dimensions: reportType === "DIVINATION" ? div : daily,
    },
  };
}

/** 可编程的中转客户端（计数 + 指定响应/抛错） */
function makeRelay(opts: {
  post?: () => Promise<RelayResponse> | RelayResponse;
  getStatus?: () => Promise<RelayResponse> | RelayResponse;
} = {}): AiRelayClient & { postCalls: number; statusCalls: number } {
  const relay = {
    postCalls: 0,
    statusCalls: 0,
    async post(body: Record<string, unknown>): Promise<RelayResponse> {
      relay.postCalls += 1;
      if (opts.post) return opts.post();
      return { code: 0, message: "ok", data: makeSuccessData("DAILY") };
    },
    async getStatus(requestId: string): Promise<RelayResponse> {
      relay.statusCalls += 1;
      if (opts.getStatus) return opts.getStatus();
      return { code: 0, message: "ok", data: { status: "SUCCESS", explanation: makeSuccessData("DAILY").explanation } };
    },
  };
  return relay;
}

describe("computeInputFingerprint（FR-605）", () => {
  it("相同输入 → 相同指纹；不同用户 → 不同指纹", async () => {
    const a = await computeInputFingerprint(makeInput());
    const b = await computeInputFingerprint(makeInput());
    const c = await computeInputFingerprint(makeInput({ userId: 999 }));
    expect(a).toBe(b);
    expect(a).not.toBe(c);
  });
});

describe("buildFallbackExplanation（FR-801~FR-803 本地降级模板）", () => {
  it("DAILY → 五维度，DEGRADED，结论对齐规则结论", () => {
    const exp = buildFallbackExplanation(makeInput(), "req-1", "fp-1");
    expect(exp.status).toBe("DEGRADED");
    expect(exp.degraded).toBe(true);
    expect(exp.requestId).toBe("req-1");
    expect(exp.inputFingerprint).toBe("fp-1");
    expect(exp.overall.state).toBe("宜守");
    expect(exp.overall.caution).toContain("本地固定模板");
    expect(Object.keys(exp.dimensions)).toEqual(["career", "study", "finance", "relationships", "travel"]);
    expect(exp.promptVersion).toBe("v1.0");
  });

  it("DIVINATION → 四维度（现状/趋势/风险/结果），围绕所问事项", () => {
    const exp = buildFallbackExplanation(
      makeInput({ reportType: "DIVINATION", divinationTopic: "事业" }),
      "req-2",
      "fp-2",
    );
    expect(Object.keys(exp.dimensions)).toEqual(["situation", "trend", "risk", "outcome"]);
    const text = JSON.stringify(exp);
    expect(text).toContain("事业");
  });
});

describe("deserializeAiExplanation（容错）", () => {
  it("损坏 JSON → null", () => {
    expect(deserializeAiExplanation("{bad")).toBeNull();
  });

  it("合法 JSON → 解析为 AiExplanation", () => {
    const parsed = deserializeAiExplanation(
      JSON.stringify({ requestId: "r", inputFingerprint: "f", status: "DEGRADED", degraded: true }),
    );
    expect(parsed?.requestId).toBe("r");
  });
});

describe("explain（L9 编排：指纹→缓存→云端→校验→落库，失败降级）", () => {
  it("缓存命中（FR-606）：同指纹已有成功结果 → 直接返回，不调用 AI", async () => {
    const input = makeInput({ userId: 7101 });
    const fp = await computeInputFingerprint(input);
    const client = await getDbClient();
    const recordId = await client.repositories.ai.createRecord({
      request_id: "req-seed",
      input_fingerprint: fp,
      report_type: "DAILY",
    });
    await client.repositories.ai.updateStatus(recordId, {
      request_status: "SUCCESS",
      result_json: JSON.stringify({
        requestId: "req-seed",
        inputFingerprint: fp,
        status: "SUCCESS",
        degraded: false,
        overall: { state: "宜守", conclusion: "缓存结论", caution: "", action_suggestion: "" },
        dimensions: makeSuccessData("DAILY").explanation.dimensions,
        promptVersion: "v1.0",
      }),
    });

    const relay = makeRelay();
    const result = await explain(input, relay);
    expect(result.requestId).toBe("req-seed");
    expect(relay.postCalls).toBe(0);
  });

  it("幂等（FR-607）：同 request_id 已有成功记录 → 直接返回", async () => {
    const input = makeInput({ userId: 7102 });
    const fp = await computeInputFingerprint(input);
    const requestId = await deriveRequestId(fp, "DAILY");
    const client = await getDbClient();
    const recordId = await client.repositories.ai.createRecord({
      request_id: requestId,
      input_fingerprint: "other-fp", // 指纹不同，绕过缓存检查
      report_type: "DAILY",
    });
    await client.repositories.ai.updateStatus(recordId, {
      request_status: "SUCCESS",
      result_json: JSON.stringify({
        requestId,
        inputFingerprint: "other-fp",
        status: "SUCCESS",
        degraded: false,
        overall: { state: "宜守", conclusion: "幂等结论", caution: "", action_suggestion: "" },
        dimensions: makeSuccessData("DAILY").explanation.dimensions,
        promptVersion: "v1.0",
      }),
    });

    const relay = makeRelay();
    const result = await explain(input, relay);
    expect(result.overall.conclusion).toBe("幂等结论");
    expect(relay.postCalls).toBe(0);
  });

  it("云端成功（code 0）→ SUCCESS 并落库", async () => {
    const input = makeInput({ userId: 7103 });
    const relay = makeRelay();
    const result = await explain(input, relay);
    expect(result.status).toBe("SUCCESS");
    expect(result.degraded).toBe(false);
    expect(result.modelName).toBe("deepseek-chat");
    expect(result.overall.conclusion).toBe("总体结论");

    const client = await getDbClient();
    const fp = await computeInputFingerprint(input);
    const record = await client.repositories.ai.getSuccessByFingerprint(fp);
    expect(record?.request_status).toBe("SUCCESS");
  });

  it("离线（post 抛错）→ DEGRADED 降级并落库 FAILED", async () => {
    const input = makeInput({ userId: 7104 });
    const relay = makeRelay({ post: () => { throw new Error("network down"); } });
    const result = await explain(input, relay);
    expect(result.status).toBe("DEGRADED");
    expect(result.degraded).toBe(true);

    const client = await getDbClient();
    const requestId = result.requestId;
    const record = await client.repositories.ai.getByRequestId(requestId);
    expect(record?.request_status).toBe("FAILED");
    expect(record?.error_message).toBe("offline");
  });

  it("10004 超时 / 10005 不可用 / 10006 格式错误 / 10007 结论冲突 / 10010 离线 → 降级", async () => {
    for (const code of [10004, 10005, 10006, 10007, 10010]) {
      const input = makeInput({ userId: 7105 + code });
      const relay = makeRelay({ post: () => ({ code, message: `err-${code}`, data: null }) });
      const result = await explain(input, relay);
      expect(result.status).toBe("DEGRADED");
      expect(result.degraded).toBe(true);
    }
  });

  it("10002 幂等命中 → 采用服务端已保存结果", async () => {
    const input = makeInput({ userId: 7120 });
    const relay = makeRelay({ post: () => ({ code: 10002, message: "idempotent", data: makeSuccessData("DAILY") }) });
    const result = await explain(input, relay);
    expect(result.status).toBe("SUCCESS");
    expect(result.overall.conclusion).toBe("总体结论");
  });

  it("10003 任务执行中 → 轮询 H2 成功后采用结果（FR-608）", async () => {
    const input = makeInput({ userId: 7121 });
    const relay = makeRelay({
      post: () => ({ code: 10003, message: "pending", data: null }),
      getStatus: () => ({ code: 0, message: "ok", data: { status: "SUCCESS", explanation: makeSuccessData("DAILY").explanation } }),
    });
    const result = await explain(input, relay);
    expect(result.status).toBe("SUCCESS");
    expect(relay.statusCalls).toBeGreaterThanOrEqual(1);
  });
});