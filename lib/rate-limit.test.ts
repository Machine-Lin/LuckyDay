/**
 * 服务端内存限流单元测试（lib/rate-limit，H1 接口限流）
 * 覆盖：固定窗口计数、窗口重置、过期清理、客户端来源提取、环境变量阈值。
 */
import { describe, it, expect } from "vitest";
import { checkRateLimit, pruneRateLimits, getClientKey } from "./rate-limit";

describe("checkRateLimit（固定窗口）", () => {
  it("首次请求放行，remaining = max - 1", () => {
    const r = checkRateLimit("a-1", 0);
    expect(r.allowed).toBe(true);
    expect(r.remaining).toBe(19); // 默认 max=20
    expect(r.retryAfterSec).toBe(0);
  });

  it("同一 key 连续计数，达到阈值后拒绝", () => {
    for (let i = 0; i < 20; i++) {
      expect(checkRateLimit("a-2", 0).allowed).toBe(true);
    }
    const blocked = checkRateLimit("a-2", 0);
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.retryAfterSec).toBeGreaterThanOrEqual(1);
  });

  it("窗口过期后重置计数", () => {
    checkRateLimit("a-3", 0);
    const r = checkRateLimit("a-3", 60_000);
    expect(r.allowed).toBe(true);
    expect(r.remaining).toBe(19);
  });

  it("环境变量覆盖阈值（AI_RATE_LIMIT_MAX）", () => {
    const prev = process.env.AI_RATE_LIMIT_MAX;
    process.env.AI_RATE_LIMIT_MAX = "3";
    try {
      expect(checkRateLimit("a-4", 0).remaining).toBe(2);
      expect(checkRateLimit("a-4", 0).remaining).toBe(1);
      expect(checkRateLimit("a-4", 0).remaining).toBe(0);
      expect(checkRateLimit("a-4", 0).allowed).toBe(false);
    } finally {
      if (prev === undefined) delete process.env.AI_RATE_LIMIT_MAX;
      else process.env.AI_RATE_LIMIT_MAX = prev;
    }
  });
});

describe("pruneRateLimits（过期清理）", () => {
  it("仅清理过期窗口，未过期窗口保留（计数不被重置）", () => {
    checkRateLimit("p-1", 0); // 窗口起始 0
    pruneRateLimits(1_000); // 1000 - 0 < 60000，未过期
    const r = checkRateLimit("p-1", 1_000);
    expect(r.remaining).toBe(18); // 计数从 1 → 2，说明未被重置
  });
});

describe("getClientKey（限流维度）", () => {
  it("优先取 x-forwarded-for 首个 IP", () => {
    const req = new Request("http://x", { headers: { "x-forwarded-for": "1.2.3.4, 5.6.7.8" } });
    expect(getClientKey(req)).toBe("1.2.3.4");
  });

  it("x-forwarded-for 为空时回退 x-real-ip", () => {
    const req = new Request("http://x", { headers: { "x-forwarded-for": "  ", "x-real-ip": "9.9.9.9" } });
    expect(getClientKey(req)).toBe("9.9.9.9");
  });

  it("均无法识别时回退 local", () => {
    const req = new Request("http://x");
    expect(getClientKey(req)).toBe("local");
  });
});