/**
 * AI 白话解读提交接口单元测试（app/api/ai/fortune-explanation，《接口设计文档》§4.1.1）
 * 覆盖：鉴权（10012）、限流（10011）、参数校验（10001）、成功提交、幂等（10002/10003）、
 * 输出校验（10006）、结论冲突（10007）、云端异常（10005）。
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { POST } from "./route";
import { callCloudModel, setRelayTask } from "@/lib/ai-relay";
import type { AiRelaySuccessData } from "@/lib/ai-relay";
import { checkRateLimit } from "@/lib/rate-limit";

vi.mock("@/lib/ai-relay", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/ai-relay")>();
  return { ...actual, callCloudModel: vi.fn() };
});

vi.mock("@/lib/ai-config", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/ai-config")>();
  return {
    ...actual,
    getAiConfig: vi.fn(() => ({
      provider: "deepseek",
      apiKey: "sk-x",
      baseUrl: "https://api.deepseek.com",
      modelName: "deepseek-chat",
      timeoutMs: 30000,
    })),
  };
});

vi.mock("@/lib/rate-limit", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/rate-limit")>();
  return {
    ...actual,
    checkRateLimit: vi.fn(() => ({ allowed: true, remaining: 19, retryAfterSec: 0 })),
    getClientKey: vi.fn(() => "test-client"),
    pruneRateLimits: vi.fn(),
  };
});

vi.mock("@/lib/user-identity", () => ({
  resolveUserId: vi.fn(() => ({ userId: "u-test", setCookie: null })),
}));

const ORIGINAL_RELAY_TOKEN = process.env.AI_RELAY_TOKEN;

afterEach(() => {
  vi.clearAllMocks();
  if (ORIGINAL_RELAY_TOKEN === undefined) delete process.env.AI_RELAY_TOKEN;
  else process.env.AI_RELAY_TOKEN = ORIGINAL_RELAY_TOKEN;
});

function validBody(requestId = "req-1") {
  return {
    request_id: requestId,
    report_type: "DAILY",
    fortune_date: "2026-12-17",
    input_fingerprint: `fp-${requestId}`,
    hexagram: { original: "乾为天", changing: "天风姤", moving_lines: [1] },
    fortune_result: {
      overall: "吉",
      career: "顺",
      study: "进",
      finance: "稳",
      relationships: "和",
      travel: "宜",
    },
    evidence: [{ source: "周易", passage_id: "K1", text: "元亨利贞", rule_id: "R1" }],
    prompt_version: "v1",
  };
}

function postRequest(body: unknown): Request {
  return new Request("http://localhost/api/ai/fortune-explanation", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function explanationOf(state: string): AiRelaySuccessData["explanation"] {
  return {
    overall: { state, conclusion: "结论", caution: "注意", action_suggestion: "建议" },
    dimensions: {
      career: { conclusion: "顺", explanation: "事业顺", action_suggestion: "专注" },
      study: { conclusion: "进", explanation: "学业进", action_suggestion: "坚持" },
      finance: { conclusion: "稳", explanation: "财务稳", action_suggestion: "稳健" },
      relationships: { conclusion: "和", explanation: "人际和", action_suggestion: "沟通" },
      travel: { conclusion: "宜", explanation: "出行宜", action_suggestion: "安全" },
    },
  };
}

const successRaw = JSON.stringify({
  overall: { state: "吉", conclusion: "大吉", caution: "注意", action_suggestion: "宜出行" },
  dimensions: {
    career: { conclusion: "顺", explanation: "事业顺", action_suggestion: "专注" },
    study: { conclusion: "进", explanation: "学业进", action_suggestion: "坚持" },
    finance: { conclusion: "稳", explanation: "财务稳", action_suggestion: "稳健" },
    relationships: { conclusion: "和", explanation: "人际和", action_suggestion: "沟通" },
    travel: { conclusion: "宜", explanation: "出行宜", action_suggestion: "安全" },
  },
});

describe("AI 解读提交接口（H1）", () => {
  it("配置 AI_RELAY_TOKEN 且令牌不匹配时返回 10012（鉴权失败）", async () => {
    process.env.AI_RELAY_TOKEN = "secret-token";

    const res = await POST(postRequest(validBody()));
    const body = await res.json();

    expect(res.status).toBe(403);
    expect(body.code).toBe(10012);
  });

  it("超过限流阈值返回 10011 并携带 Retry-After", async () => {
    vi.mocked(checkRateLimit).mockReturnValueOnce({
      allowed: false,
      remaining: 0,
      retryAfterSec: 5,
    });

    const res = await POST(postRequest(validBody()));
    const body = await res.json();

    expect(res.status).toBe(429);
    expect(body.code).toBe(10011);
    expect(res.headers.get("retry-after")).toBe("5");
  });

  it("缺少必填字段返回 10001", async () => {
    const res = await POST(postRequest({ request_id: "" }));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.code).toBe(10001);
  });

  it("合法请求提交成功，返回 SUCCESS 与模型名", async () => {
    vi.mocked(callCloudModel).mockResolvedValueOnce(successRaw);

    const res = await POST(postRequest(validBody()));
    const body = await res.json();

    expect(body.code).toBe(0);
    expect(body.data.status).toBe("SUCCESS");
    expect(body.data.request_id).toBe("req-1");
    expect(body.data.model_name).toBe("deepseek-chat");
    expect(body.data.prompt_version).toBe("v1");
  });

  it("已完成任务重复提交返回 10002（幂等）", async () => {
    const data: AiRelaySuccessData = {
      request_id: "req-dup",
      input_fingerprint: "fp-dup",
      status: "SUCCESS",
      explanation: explanationOf("吉"),
      model_name: "deepseek-chat",
      prompt_version: "v1",
    };
    setRelayTask({ user_id: "u-test", request_id: "req-dup", input_fingerprint: "fp-dup", status: "SUCCESS", data });

    const res = await POST(postRequest(validBody("req-dup")));
    const body = await res.json();

    expect(body.code).toBe(10002);
    expect(body.data.request_id).toBe("req-dup");
    expect(vi.mocked(callCloudModel)).not.toHaveBeenCalled();
  });

  it("执行中任务返回 10003", async () => {
    setRelayTask({
      user_id: "u-test",
      request_id: "req-pending",
      input_fingerprint: "fp-pending",
      status: "PENDING",
    });

    const res = await POST(postRequest(validBody("req-pending")));
    const body = await res.json();

    expect(body.code).toBe(10003);
    expect(body.data.status).toBe("PENDING");
  });

  it("AI 输出非 JSON 返回 10006（格式校验）", async () => {
    vi.mocked(callCloudModel).mockResolvedValueOnce("not-a-json");

    const res = await POST(postRequest(validBody("req-fmt")));
    const body = await res.json();

    expect(body.code).toBe(10006);
  });

  it("AI 修改总体结论返回 10007（结论冲突，FR-802）", async () => {
    vi.mocked(callCloudModel).mockResolvedValueOnce(JSON.stringify(explanationOf("凶")));

    const res = await POST(postRequest(validBody("req-conflict")));
    const body = await res.json();

    expect(body.code).toBe(10007);
  });

  it("云端模型抛非 RelayError 返回 10005", async () => {
    vi.mocked(callCloudModel).mockRejectedValueOnce(new Error("boom"));

    const res = await POST(postRequest(validBody("req-fail")));
    const body = await res.json();

    expect(body.code).toBe(10005);
    expect(body.message).toBe("AI service error");
  });
});