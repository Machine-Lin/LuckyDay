import { describe, it, expect } from "vitest";
import {
  generateFingerprint,
  CALENDAR_CALIBER,
  type FingerprintInput,
} from "./fingerprint";
import { getCurrentVersions } from "./version";
import type { CoinFlip } from "@/domain/liuyao";

/** 构造六次投币记录（固定原始输入，FR-603） */
function makeFlips(): CoinFlip[] {
  return [
    { index: 1, side: "HEADS", yinYang: "YANG", moving: true, flipTime: "2025-01-01T00:00:00+08:00" },
    { index: 2, side: "HEADS", yinYang: "YANG", moving: false, flipTime: "2025-01-01T00:00:01+08:00" },
    { index: 3, side: "TAILS", yinYang: "YIN", moving: false, flipTime: "2025-01-01T00:00:02+08:00" },
    { index: 4, side: "TAILS", yinYang: "YIN", moving: true, flipTime: "2025-01-01T00:00:03+08:00" },
    { index: 5, side: "HEADS", yinYang: "YANG", moving: false, flipTime: "2025-01-01T00:00:04+08:00" },
    { index: 6, side: "TAILS", yinYang: "YIN", moving: false, flipTime: "2025-01-01T00:00:05+08:00" },
  ];
}

/** 构造基础指纹输入 */
function makeInput(overrides: Partial<FingerprintInput> = {}): FingerprintInput {
  return {
    userId: 1,
    fortuneDate: "2025-01-01",
    flips: makeFlips(),
    caliber: CALENDAR_CALIBER,
    profileVersion: 1,
    versions: getCurrentVersions(),
    ...overrides,
  };
}

describe("generateFingerprint（FR-605 输入指纹确定性）", () => {
  it("相同输入 → 相同 SHA-256 指纹（64 位十六进制）", async () => {
    const a = await generateFingerprint(makeInput());
    const b = await generateFingerprint(makeInput());
    expect(a).toBe(b);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
  });

  it("userId 变化 → 指纹变化", async () => {
    const a = await generateFingerprint(makeInput());
    const b = await generateFingerprint(makeInput({ userId: 2 }));
    expect(a).not.toBe(b);
  });

  it("fortuneDate 变化 → 指纹变化", async () => {
    const a = await generateFingerprint(makeInput());
    const b = await generateFingerprint(makeInput({ fortuneDate: "2025-01-02" }));
    expect(a).not.toBe(b);
  });

  it("投币数据任一爻变化 → 指纹变化", async () => {
    const a = await generateFingerprint(makeInput());
    const changed = makeFlips();
    changed[2] = { ...changed[2], yinYang: "YANG", side: "HEADS" };
    const b = await generateFingerprint(makeInput({ flips: changed }));
    expect(a).not.toBe(b);
  });

  it("投币顺序变化 → 指纹变化（字段顺序稳定、保证确定性）", async () => {
    const a = await generateFingerprint(makeInput());
    const reordered = makeFlips().reverse();
    const b = await generateFingerprint(makeInput({ flips: reordered }));
    expect(a).not.toBe(b);
  });

  it("历法计算口径变化 → 指纹变化", async () => {
    const a = await generateFingerprint(makeInput());
    const b = await generateFingerprint(
      makeInput({ caliber: { ...CALENDAR_CALIBER, dayBoundary: "Asia/Shanghai-noon" } as unknown as typeof CALENDAR_CALIBER })
    );
    expect(a).not.toBe(b);
  });

  it("出生档案版本变化 → 指纹变化（FR-105）", async () => {
    const a = await generateFingerprint(makeInput());
    const b = await generateFingerprint(makeInput({ profileVersion: 2 }));
    expect(a).not.toBe(b);
  });

  it("算法/规则版本快照变化 → 指纹变化（FR-706）", async () => {
    const a = await generateFingerprint(makeInput());
    const versions = getCurrentVersions();
    const b = await generateFingerprint(
      makeInput({ versions: { ...versions, liuyaoAlgo: "v1.1" } })
    );
    expect(a).not.toBe(b);
  });

  it("专项占卜事项不同 → 指纹变化（区分同一卦象的不同所问）", async () => {
    const a = await generateFingerprint(makeInput({ divinationTopic: "事业" }));
    const b = await generateFingerprint(makeInput({ divinationTopic: "感情" }));
    expect(a).not.toBe(b);
  });

  it("未提供 divinationTopic 与空字符串等价 → 指纹一致", async () => {
    const a = await generateFingerprint(makeInput());
    const b = await generateFingerprint(makeInput({ divinationTopic: "" }));
    expect(a).toBe(b);
  });
});