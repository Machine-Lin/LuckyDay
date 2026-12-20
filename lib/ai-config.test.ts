/**
 * AI 运行时配置单元测试（lib/ai-config，NFR-07/AC-13）
 * 覆盖：密钥掩码、提供商预设、运行时覆盖与部分更新、客户端视图不回显明文密钥。
 */
import { describe, it, expect } from "vitest";
import {
  maskKey,
  AI_PROVIDER_PRESETS,
  setAiConfig,
  getAiConfig,
  toAiConfigView,
} from "./ai-config";

describe("maskKey（密钥掩码）", () => {
  it("空密钥 → 空串", () => {
    expect(maskKey("")).toBe("");
  });

  it("短密钥（≤4 位）→ 全掩码", () => {
    expect(maskKey("ab")).toBe("****");
    expect(maskKey("abcd")).toBe("****");
  });

  it("长密钥 → 仅保留后 4 位", () => {
    expect(maskKey("sk-secret-1234abcd")).toBe("****abcd");
  });
});

describe("AI_PROVIDER_PRESETS（提供商预设）", () => {
  it("包含 deepseek/gitee/custom 三预设", () => {
    expect(Object.keys(AI_PROVIDER_PRESETS).sort()).toEqual(["custom", "deepseek", "gitee"]);
  });

  it("deepseek/gitee 预设含 baseUrl 与 modelName，custom 留空待用户填写", () => {
    expect(AI_PROVIDER_PRESETS.deepseek.baseUrl).toBeTruthy();
    expect(AI_PROVIDER_PRESETS.deepseek.modelName).toBeTruthy();
    expect(AI_PROVIDER_PRESETS.gitee.baseUrl).toBeTruthy();
    expect(AI_PROVIDER_PRESETS.gitee.modelName).toBeTruthy();
    // custom 为「自定义（OpenAI 兼容）」预设，baseUrl/modelName 由用户运行时填写，预设留空占位
    expect(AI_PROVIDER_PRESETS.custom.baseUrl).toBe("");
    expect(AI_PROVIDER_PRESETS.custom.modelName).toBe("");
  });
});

describe("setAiConfig / getAiConfig（按用户隔离的运行时覆盖）", () => {
  const UID = "user-1";

  it("完整覆盖后 getAiConfig 返回生效配置", () => {
    const cfg = setAiConfig(UID, {
      provider: "custom",
      apiKey: "sk-test-1234",
      baseUrl: "https://example.com/v1",
      modelName: "test-model",
      timeoutMs: 5000,
    });
    expect(cfg.provider).toBe("custom");
    expect(cfg.apiKey).toBe("sk-test-1234");
    const got = getAiConfig(UID);
    expect(got.baseUrl).toBe("https://example.com/v1");
    expect(got.modelName).toBe("test-model");
    expect(got.timeoutMs).toBe(5000);
  });

  it("部分更新：仅覆盖给定字段，其余保留", () => {
    setAiConfig(UID, {
      provider: "deepseek",
      apiKey: "sk-aaa-1111",
      baseUrl: "https://a.com",
      modelName: "m1",
      timeoutMs: 4000,
    });
    const updated = setAiConfig(UID, { modelName: "m2" });
    expect(updated.modelName).toBe("m2");
    expect(updated.provider).toBe("deepseek");
    expect(updated.apiKey).toBe("sk-aaa-1111");
    expect(updated.baseUrl).toBe("https://a.com");
    expect(updated.timeoutMs).toBe(4000);
  });

  it("不同用户配置相互隔离，互不覆盖", () => {
    setAiConfig("alice", { provider: "deepseek", apiKey: "sk-alice-0001", baseUrl: "https://a.com", modelName: "m-a" });
    setAiConfig("bob", { provider: "gitee", apiKey: "sk-bob-0002", baseUrl: "https://b.com", modelName: "m-b" });

    expect(getAiConfig("alice").apiKey).toBe("sk-alice-0001");
    expect(getAiConfig("bob").apiKey).toBe("sk-bob-0002");
    expect(getAiConfig("bob").baseUrl).toBe("https://b.com");
  });
});

describe("toAiConfigView（客户端视图，AC-13/NFR-07）", () => {
  it("仅回显掩码，不回显明文密钥", () => {
    const secret = "sk-plaintext-secret-9f2a";
    setAiConfig("user-view", {
      provider: "gitee",
      apiKey: secret,
      baseUrl: "https://ai.gitee.com/v1",
      modelName: "Qwen",
      timeoutMs: 3000,
    });
    const view = toAiConfigView("user-view");
    expect(view.apiKeyConfigured).toBe(true);
    expect(view.apiKeyMasked).toBe(maskKey(secret));
    expect(JSON.stringify(view)).not.toContain(secret);
    expect(view.apiKeyMasked).not.toContain("plaintext");
  });
});