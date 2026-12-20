﻿﻿﻿/**
 * AI 运行时配置接口单元测试（app/api/ai/config，《接口设计文档》§4.3）
 * 覆盖：GET 密钥掩码回显（NFR-07）、PUT 参数校验（10001）、预设提供商默认值、持久化、
 * 匿名用户身份（Cookie）隔离与下发。
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { GET, PUT } from "./route";
import { ensureConfigLoaded, persistAiConfig, setAiConfig } from "@/lib/ai-config";
import { USER_COOKIE_NAME } from "@/lib/user-identity";

vi.mock("@/lib/ai-config", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/ai-config")>();
  return {
    ...actual,
    ensureConfigLoaded: vi.fn(() => Promise.resolve()),
    persistAiConfig: vi.fn(() => Promise.resolve()),
    setAiConfig: vi.fn(),
  };
});

const ORIGINAL_API_KEY = process.env.AI_API_KEY;
const UID = "test-user";

afterEach(() => {
  vi.clearAllMocks();
  if (ORIGINAL_API_KEY === undefined) delete process.env.AI_API_KEY;
  else process.env.AI_API_KEY = ORIGINAL_API_KEY;
});

function configRequest(method: "GET" | "PUT", body?: unknown, cookie?: string): Request {
  const headers: Record<string, string> = {
    Cookie: cookie ?? `${USER_COOKIE_NAME}=${UID}`,
  };
  if (method === "PUT") headers["Content-Type"] = "application/json";
  return new Request("http://localhost/api/ai/config", {
    method,
    headers,
    body: method === "PUT" ? (typeof body === "string" ? body : JSON.stringify(body)) : undefined,
  });
}

describe("AI 配置接口（/api/ai/config）", () => {
  it("GET 返回掩码配置，不回显明文密钥（NFR-07）", async () => {
    process.env.AI_API_KEY = "sk-secret-plaintext";

    const res = await GET(configRequest("GET"));
    const body = await res.json();

    expect(body.code).toBe(0);
    expect(body.data.apiKeyConfigured).toBe(true);
    expect(body.data.apiKeyMasked).toBe("****text");
    expect(JSON.stringify(body.data)).not.toContain("sk-secret-plaintext");
  });

  it("GET 未配置密钥时 apiKeyConfigured 为 false", async () => {
    delete process.env.AI_API_KEY;

    const res = await GET(configRequest("GET"));
    const body = await res.json();

    expect(body.code).toBe(0);
    expect(body.data.apiKeyConfigured).toBe(false);
    expect(body.data.apiKeyMasked).toBe("");
  });

  it("GET 无 Cookie 时下发新的匿名用户 Cookie（HttpOnly）", async () => {
    delete process.env.AI_API_KEY;

    const res = await GET(configRequest("GET", undefined, ""));
    const setCookie = res.headers.get("set-cookie");

    expect(setCookie).toContain(`${USER_COOKIE_NAME}=`);
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("SameSite=Lax");
  });

  it("PUT 非法 JSON 返回 10001", async () => {
    const res = await PUT(configRequest("PUT", "not-json"));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.code).toBe(10001);
  });

  it("PUT 非法 provider 返回 10001", async () => {
    const res = await PUT(configRequest("PUT", { provider: "openai" }));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.code).toBe(10001);
    expect(body.message).toBe("provider must be deepseek | gitee | custom");
  });

  it("PUT 非法 timeoutMs 返回 10001", async () => {
    const res = await PUT(configRequest("PUT", { timeoutMs: 100 }));
    const body = await res.json();

    expect(body.code).toBe(10001);
    expect(body.message).toBe("timeoutMs must be between 1000 and 120000");
  });

  it("PUT 选择预设提供商时套用预设默认值并持久化（按用户隔离）", async () => {
    const res = await PUT(
      configRequest("PUT", { provider: "deepseek", apiKey: "sk-new-key", timeoutMs: 60000 }),
    );
    const body = await res.json();

    expect(body.code).toBe(0);
    expect(vi.mocked(setAiConfig)).toHaveBeenCalledWith(UID, {
      provider: "deepseek",
      apiKey: "sk-new-key",
      baseUrl: "https://api.deepseek.com",
      modelName: "deepseek-chat",
      timeoutMs: 60000,
    });
    expect(vi.mocked(persistAiConfig)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(ensureConfigLoaded)).toHaveBeenCalled();
  });
});