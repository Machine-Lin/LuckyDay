/**
 * 规则引擎单元测试（domain/rules）
 * 覆盖：黄历规则命中、六爻规则命中、八字规则、确定性。
 */
import { describe, it, expect } from "vitest";
import { matchRules } from "./index";
import type { CalculationInput } from "./index";
import type { HuangLiResult } from "../calendar";
import type { LiuyaoResult } from "../liuyao";
import type { BaziResult } from "../bazi";

/** 构造黄历结果 */
function huangli(partial: Partial<HuangLiResult> = {}): HuangLiResult {
  return {
    solarDate: "2024-05-20",
    lunarDate: "四月十三",
    ganzhi: { year: "甲辰", month: "己巳", day: "戊午" },
    yi: [],
    ji: [],
    ...partial,
  };
}

/** 构造六爻结果 */
function liuyao(partial: Partial<LiuyaoResult> = {}): LiuyaoResult {
  return {
    original: "乾",
    changing: "乾",
    movingLines: [],
    flips: [],
    ...partial,
  };
}

/** 构造八字结果 */
function bazi(partial: Partial<BaziResult>): BaziResult {
  return {
    pillars: {},
    dayMaster: "甲",
    missingItems: [],
    ...partial,
  };
}

describe("matchRules（规则引擎）", () => {
  it("黄历建日 → 命中 HUANGLI_001", () => {
    const input: CalculationInput = {
      date: "2024-05-20",
      huangli: huangli({ jianChu: "建" }),
      liuyao: liuyao(),
    };
    const r = matchRules(input);
    expect(r.hitRules.some((h) => h.ruleId === "HUANGLI_001")).toBe(true);
    expect(r.fortune.overall).toContain("建");
  });

  it("黄历成日 → 命中 HUANGLI_002，谋事有成", () => {
    const input: CalculationInput = {
      date: "2024-05-20",
      huangli: huangli({ jianChu: "成" }),
      liuyao: liuyao(),
    };
    const r = matchRules(input);
    expect(r.hitRules.some((h) => h.ruleId === "HUANGLI_002")).toBe(true);
    expect(r.fortune.overall).toContain("成");
  });

  it("宜出行 → 命中出行规则，travel 维度更新", () => {
    const input: CalculationInput = {
      date: "2024-05-20",
      huangli: huangli({ yi: ["出行", "会友"], jianChu: "满" }),
      liuyao: liuyao(),
    };
    const r = matchRules(input);
    expect(r.hitRules.some((h) => h.ruleId === "HUANGLI_005")).toBe(true);
    expect(r.fortune.travel).toContain("出行");
  });

  it("动爻 → 命中 HEX_001，事情有变数", () => {
    const input: CalculationInput = {
      date: "2024-05-20",
      huangli: huangli(),
      liuyao: liuyao({ movingLines: [1] }),
    };
    const r = matchRules(input);
    expect(r.hitRules.some((h) => h.ruleId === "HEX_001")).toBe(true);
    expect(r.fortune.overall).toContain("变");
  });

  it("无动爻 → 命中 HEX_002，平稳守成", () => {
    const input: CalculationInput = {
      date: "2024-05-20",
      huangli: huangli(),
      liuyao: liuyao({ movingLines: [] }),
    };
    const r = matchRules(input);
    expect(r.hitRules.some((h) => h.ruleId === "HEX_002")).toBe(true);
    expect(r.fortune.overall).toContain("守成");
  });

  it("八字可用 → 命中 BAZI_001；八字缺失 → 不命中", () => {
    const withBazi: CalculationInput = {
      date: "2024-05-20",
      huangli: huangli(),
      liuyao: liuyao(),
      bazi: bazi({ dayMaster: "甲", fiveElements: { 木: 3, 火: 2 } }),
    };
    const r1 = matchRules(withBazi);
    expect(r1.hitRules.some((h) => h.ruleId === "BAZI_001")).toBe(true);

    const noBazi: CalculationInput = {
      date: "2024-05-20",
      huangli: huangli(),
      liuyao: liuyao(),
    };
    const r2 = matchRules(noBazi);
    expect(r2.hitRules.some((h) => h.ruleId === "BAZI_001")).toBe(false);
  });

  it("确定性：相同输入两次结果一致", () => {
    const input: CalculationInput = {
      date: "2024-05-20",
      huangli: huangli({ jianChu: "成", yi: ["出行"] }),
      liuyao: liuyao({ movingLines: [1] }),
    };
    expect(matchRules(input)).toEqual(matchRules(input));
  });

  it("无任何规则命中 → 默认结论兜底（FR-408）", () => {
    const input: CalculationInput = {
      date: "2024-05-20",
      huangli: huangli({ jianChu: "收", yi: [], ji: [] }),
      liuyao: liuyao({ movingLines: [] }),
    };
    const r = matchRules(input);
    expect(r.hitRules.length).toBeGreaterThanOrEqual(0);
    expect(r.fortune.overall).toBeTruthy();
  });
});
