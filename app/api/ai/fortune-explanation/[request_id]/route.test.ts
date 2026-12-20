/**
 * AI 任务状态查询接口单元测试（app/api/ai/fortune-explanation/[request_id]，《接口设计文档》§4.1.2）
 * 覆盖：记录不存在（10008）、SUCCESS/PENDING/FAILED 三种状态回显（FR-608）。
 */
import { describe, it, expect, vi } from "vitest";
import { GET } from "./route";
import { setRelayTask } from "@/lib/ai-relay";
import type { AiRelaySuccessData } from "@/lib/ai-relay";

vi.mock("@/lib/user-identity", () => ({
  resolveUserId: () => ({ userId: "u-test", setCookie: null }),
}));

function params(requestId: string) {
  return { params: Promise.resolve({ request_id: requestId }) };
}

function successData(requestId: string): AiRelaySuccessData {
  return {
    request_id: requestId,
    input_fingerprint: `fp-${requestId}`,
    status: "SUCCESS",
    explanation: {
      overall: { state: "吉", conclusion: "结论", caution: "注意", action_suggestion: "建议" },
      dimensions: {
        career: { conclusion: "顺", explanation: "事业顺", action_suggestion: "专注" },
        study: { conclusion: "进", explanation: "学业进", action_suggestion: "坚持" },
        finance: { conclusion: "稳", explanation: "财务稳", action_suggestion: "稳健" },
        relationships: { conclusion: "和", explanation: "人际和", action_suggestion: "沟通" },
        travel: { conclusion: "宜", explanation: "出行宜", action_suggestion: "安全" },
      },
    },
    model_name: "deepseek-chat",
    prompt_version: "v1",
  };
}

describe("AI 任务状态查询接口（H2）", () => {
  it("记录不存在返回 10008", async () => {
    const res = await GET(
      new Request("http://localhost/api/ai/fortune-explanation/nope"),
      params("nope"),
    );
    const body = await res.json();

    expect(body.code).toBe(10008);
    expect(body.message).toBe("record not found");
  });

  it("SUCCESS 任务返回完整解读数据", async () => {
    const data = successData("h2-success");
    setRelayTask({ user_id: "u-test", request_id: "h2-success", input_fingerprint: "fp", status: "SUCCESS", data });

    const res = await GET(
      new Request("http://localhost/api/ai/fortune-explanation/h2-success"),
      params("h2-success"),
    );
    const body = await res.json();

    expect(body.code).toBe(0);
    expect(body.data.status).toBe("SUCCESS");
    expect(body.data.request_id).toBe("h2-success");
    expect(body.data.explanation.overall.state).toBe("吉");
  });

  it("PENDING 任务返回 PENDING 状态", async () => {
    setRelayTask({
      user_id: "u-test",
      request_id: "h2-pending",
      input_fingerprint: "fp",
      status: "PENDING",
    });

    const res = await GET(
      new Request("http://localhost/api/ai/fortune-explanation/h2-pending"),
      params("h2-pending"),
    );
    const body = await res.json();

    expect(body.code).toBe(0);
    expect(body.data.status).toBe("PENDING");
    expect(body.data.request_id).toBe("h2-pending");
  });

  it("FAILED 任务返回 FAILED 状态", async () => {
    setRelayTask({
      user_id: "u-test",
      request_id: "h2-failed",
      input_fingerprint: "fp",
      status: "FAILED",
      error: "boom",
    });

    const res = await GET(
      new Request("http://localhost/api/ai/fortune-explanation/h2-failed"),
      params("h2-failed"),
    );
    const body = await res.json();

    expect(body.code).toBe(0);
    expect(body.data.status).toBe("FAILED");
    expect(body.data.request_id).toBe("h2-failed");
  });
});