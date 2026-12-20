/**
 * AI 中转引擎单元测试（lib/ai-relay，H1 服务端核心）
 * 覆盖：请求校验（10001）、Prompt 构建、输出校验（10006/10007）、
 * 云端调用错误码映射（10004/10005/10010）、内容指纹、任务存储。
 */
import { describe, it, expect } from "vitest";
import {
  validateRelayRequest,
  buildPrompt,
  parseAndValidateOutput,
  callCloudModel,
  deriveContentFingerprint,
  getRelayTask,
  setRelayTask,
  RelayError,
  type AiRelayRequest,
  type RelayEnv,
} from "./ai-relay";
import type { BaziResult } from "@/domain/bazi";

const DAILY_REQ: AiRelayRequest = {
  request_id: "req-1",
  report_type: "DAILY",
  fortune_date: "2026-12-15",
  input_fingerprint: "fp-1",
  hexagram: { original: "乾为天", changing: "乾为天", moving_lines: [1] },
  fortune_result: {
    overall: "吉",
    career: "顺",
    study: "进",
    finance: "稳",
    relationships: "和",
    travel: "宜",
  },
  evidence: [{ source: "周易", passage_id: "K1", text: "元亨利贞", rule_id: "R1" }],
  prompt_version: "v1.0",
};

/** 捕获同步抛出的 RelayError.code；未抛出则测试失败 */
function codeOf(fn: () => unknown): number {
  try {
    fn();
  } catch (e) {
    if (e instanceof RelayError) return e.code;
    throw e;
  }
  throw new Error("expected function to throw RelayError");
}

/** 捕获异步 reject 的 RelayError.code；未拒绝则测试失败 */
async function codeOfAsync(p: Promise<unknown>): Promise<number> {
  try {
    await p;
  } catch (e) {
    if (e instanceof RelayError) return e.code;
    throw e;
  }
  throw new Error("expected promise to reject with RelayError");
}

function mockFetch(payload: unknown, ok = true, status = 200) {
  return async () => ({ ok, status, json: async () => payload }) as unknown as Response;
}

const ENV: RelayEnv = {
  apiKey: "sk-test",
  baseUrl: "https://example.com",
  modelName: "m",
  timeoutMs: 1000,
};

describe("validateRelayRequest（§2.2 10001）", () => {
  it("合法请求 → 规范化返回", () => {
    const r = validateRelayRequest(DAILY_REQ);
    expect(r.request_id).toBe("req-1");
    expect(r.report_type).toBe("DAILY");
    expect(r.hexagram.moving_lines).toEqual([1]);
    expect(r.evidence[0].text).toBe("元亨利贞");
    expect(r.fortune_result.career).toBe("顺");
  });

  it("非法请求体 → 10001", () => {
    expect(codeOf(() => validateRelayRequest(null))).toBe(10001);
    expect(codeOf(() => validateRelayRequest("x"))).toBe(10001);
    expect(codeOf(() => validateRelayRequest({ ...DAILY_REQ, request_id: "" }))).toBe(10001);
    expect(codeOf(() => validateRelayRequest({ ...DAILY_REQ, report_type: "X" }))).toBe(10001);
    expect(codeOf(() => validateRelayRequest({ ...DAILY_REQ, fortune_date: "2026/12/15" }))).toBe(10001);
    expect(codeOf(() => validateRelayRequest({ ...DAILY_REQ, prompt_version: "" }))).toBe(10001);
  });

  it("DIVINATION 缺少 divination_topic → 10001", () => {
    expect(codeOf(() => validateRelayRequest({ ...DAILY_REQ, report_type: "DIVINATION" }))).toBe(10001);
  });

  it("hexagram/fortune_result/evidence 字段缺失 → 10001", () => {
    expect(codeOf(() => validateRelayRequest({ ...DAILY_REQ, hexagram: { original: "乾为天" } }))).toBe(10001);
    expect(codeOf(() => validateRelayRequest({ ...DAILY_REQ, fortune_result: { overall: "吉" } }))).toBe(10001);
    expect(codeOf(() => validateRelayRequest({ ...DAILY_REQ, evidence: [{ source: "周易" }] }))).toBe(10001);
  });
});

describe("buildPrompt（Prompt 构建）", () => {
  it("DAILY：包含五维度规则结论、卦象与日期", () => {
    const p = buildPrompt(DAILY_REQ);
    expect(p).toContain("career:");
    expect(p).toContain("study:");
    expect(p).toContain("travel:");
    expect(p).toContain("乾为天");
    expect(p).toContain("2026-12-15");
  });

  it("未填档案 → 标注未填写", () => {
    expect(buildPrompt(DAILY_REQ)).toContain("（未填写出生档案）");
  });

  it("携带八字 → 摘要含四柱/日主/十神/五行", () => {
    const bazi: BaziResult = {
      pillars: {
        year: { stem: "庚", branch: "午" },
        month: { stem: "壬", branch: "午" },
        day: { stem: "丙", branch: "寅" },
        hour: { stem: "戊", branch: "子" },
      },
      dayMaster: "丙",
      tenGods: ["比肩", "食神"],
      fiveElements: { 木: 1, 火: 2, 土: 1 },
      missingItems: [],
    };
    const p = buildPrompt({ ...DAILY_REQ, bazi });
    expect(p).toContain("四柱：庚午 壬午 丙寅 戊子");
    expect(p).toContain("日主：丙");
    expect(p).toContain("十神：比肩 食神");
    expect(p).toContain("五行分布：木1 火2 土1");
  });

  it("DIVINATION：围绕所问事项，含 situation/outcome 维度，不含生活五维度", () => {
    const p = buildPrompt({
      ...DAILY_REQ,
      report_type: "DIVINATION",
      divination_topic: "求职",
      fortune_result: { ...DAILY_REQ.fortune_result, overall: "宜" },
    });
    expect(p).toContain("求职");
    expect(p).toContain("situation:");
    expect(p).toContain("outcome:");
    expect(p).not.toContain("career:");
  });
});

const DAILY_OUTPUT = JSON.stringify({
  overall: { state: "吉", conclusion: "大吉", caution: "谨慎", action_suggestion: "稳" },
  dimensions: {
    career: { conclusion: "顺", explanation: "e", action_suggestion: "a" },
    study: { conclusion: "进", explanation: "e", action_suggestion: "a" },
    finance: { conclusion: "稳", explanation: "e", action_suggestion: "a" },
    relationships: { conclusion: "和", explanation: "e", action_suggestion: "a" },
    travel: { conclusion: "宜", explanation: "e", action_suggestion: "a" },
  },
});

describe("parseAndValidateOutput（§2.2 10006/10007）", () => {
  it("合法输出（结论对齐）→ 返回结构", () => {
    const r = parseAndValidateOutput(DAILY_OUTPUT, DAILY_REQ);
    expect(r.overall.state).toBe("吉");
    expect((r.dimensions as { career: { conclusion: string } }).career.conclusion).toBe("顺");
  });

  it("非法 JSON / 缺字段 → 10006", () => {
    expect(codeOf(() => parseAndValidateOutput("not json", DAILY_REQ))).toBe(10006);
    const missing = JSON.stringify({
      overall: { state: "吉", conclusion: "c", caution: "c", action_suggestion: "a" },
    });
    expect(codeOf(() => parseAndValidateOutput(missing, DAILY_REQ))).toBe(10006);
  });

  it("总体结论冲突 → 10007", () => {
    const bad = JSON.parse(DAILY_OUTPUT);
    bad.overall.state = "凶";
    expect(codeOf(() => parseAndValidateOutput(JSON.stringify(bad), DAILY_REQ))).toBe(10007);
  });

  it("维度结论冲突 → 10007", () => {
    const bad = JSON.parse(DAILY_OUTPUT);
    bad.dimensions.career.conclusion = "凶";
    expect(codeOf(() => parseAndValidateOutput(JSON.stringify(bad), DAILY_REQ))).toBe(10007);
  });

  it("DIVINATION：四维度 conclusion 对齐 overall", () => {
    const divReq: AiRelayRequest = {
      ...DAILY_REQ,
      report_type: "DIVINATION",
      divination_topic: "求职",
      fortune_result: { ...DAILY_REQ.fortune_result, overall: "宜" },
    };
    const out = JSON.stringify({
      overall: { state: "宜", conclusion: "c", caution: "c", action_suggestion: "a" },
      dimensions: {
        situation: { conclusion: "宜", explanation: "e", action_suggestion: "a" },
        trend: { conclusion: "宜", explanation: "e", action_suggestion: "a" },
        risk: { conclusion: "宜", explanation: "e", action_suggestion: "a" },
        outcome: { conclusion: "宜", explanation: "e", action_suggestion: "a" },
      },
    });
    const r = parseAndValidateOutput(out, divReq);
    expect((r.dimensions as { risk: { conclusion: string } }).risk.conclusion).toBe("宜");
  });
});

describe("callCloudModel（错误码映射）", () => {
  it("成功 → 返回模型内容", async () => {
    const env: RelayEnv = { ...ENV, fetchImpl: mockFetch({ choices: [{ message: { content: "hello" } }] }) };
    expect(await callCloudModel(DAILY_REQ, env, "test-user")).toBe("hello");
  });

  it("HTTP 非 2xx → 10005", async () => {
    const env: RelayEnv = { ...ENV, fetchImpl: mockFetch({}, false, 500) };
    expect(await codeOfAsync(callCloudModel(DAILY_REQ, env, "test-user"))).toBe(10005);
  });

  it("空内容 → 10006", async () => {
    const env: RelayEnv = { ...ENV, fetchImpl: mockFetch({ choices: [{ message: { content: "" } }] }) };
    expect(await codeOfAsync(callCloudModel(DAILY_REQ, env, "test-user"))).toBe(10006);
  });

  it("超时（AbortError）→ 10004", async () => {
    const env: RelayEnv = {
      ...ENV,
      fetchImpl: async () => {
        const e = new Error("aborted");
        e.name = "AbortError";
        throw e;
      },
    };
    expect(await codeOfAsync(callCloudModel(DAILY_REQ, env, "test-user"))).toBe(10004);
  });

  it("网络异常 → 10010", async () => {
    const env: RelayEnv = {
      ...ENV,
      fetchImpl: async () => {
        throw new Error("network down");
      },
    };
    expect(await codeOfAsync(callCloudModel(DAILY_REQ, env, "test-user"))).toBe(10010);
  });

  it("未配置密钥/基址 → 10005", async () => {
    const env: RelayEnv = { apiKey: "", baseUrl: "" };
    expect(await codeOfAsync(callCloudModel(DAILY_REQ, env, "test-user"))).toBe(10005);
  });
});

describe("deriveContentFingerprint（内容指纹）", () => {
  it("确定性 + 64 位 hex", async () => {
    const a = await deriveContentFingerprint(DAILY_REQ);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(await deriveContentFingerprint(DAILY_REQ)).toBe(a);
  });

  it("内容变化 → 指纹变化；request_id 不参与", async () => {
    const a = await deriveContentFingerprint(DAILY_REQ);
    expect(await deriveContentFingerprint({ ...DAILY_REQ, request_id: "req-2" })).toBe(a);
    expect(await deriveContentFingerprint({ ...DAILY_REQ, fortune_date: "2026-12-16" })).not.toBe(a);
  });
});

describe("RelayTask 内存任务存储", () => {
  it("set/get 往返一致，未知 id 返回 undefined，且按用户隔离", () => {
    setRelayTask({ user_id: "u1", request_id: "t1", input_fingerprint: "fp", status: "SUCCESS" });
    expect(getRelayTask("u1", "t1")?.status).toBe("SUCCESS");
    expect(getRelayTask("u1", "nope")).toBeUndefined();
    expect(getRelayTask("u2", "t1")).toBeUndefined();
  });
});