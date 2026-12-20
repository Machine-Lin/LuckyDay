import { describe, it, expect } from "vitest";
import { sha256Hex, sha256FallbackHex } from "./sha256";

const enc = (s: string) => new TextEncoder().encode(s);

describe("sha256 (lib/sha256.ts)", () => {
  it("pure JS matches standard SHA-256 vectors", () => {
    expect(sha256FallbackHex(enc(""))).toBe(
      "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    );
    expect(sha256FallbackHex(enc("abc"))).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });

  it("pure JS matches Web Crypto (multi-byte input)", async () => {
    const samples = ["", "abc", "hello", "六爻起卦", "出生日期:2025-01-01"];
    for (const s of samples) {
      expect(await sha256Hex(s)).toBe(sha256FallbackHex(enc(s)));
    }
  });

  it("sha256Hex outputs 64 lowercase hex chars", async () => {
    expect(await sha256Hex("abc")).toMatch(/^[0-9a-f]{64}$/);
  });
});
