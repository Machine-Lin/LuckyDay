/**
 * 干支基础库单元测试（domain/calendar/ganzhi）
 * 覆盖：干支序数计算、六十甲子索引、合法性、五行生克、藏干、十神。
 */
import { describe, it, expect } from "vitest";
import {
  STEMS,
  BRANCHES,
  getStemBranchIndex,
  getGanzhiByIndex,
  isValidGanzhi,
  ELEMENT_GENERATES,
  ELEMENT_CONTROLS,
  BRANCH_CHONG,
  BRANCH_HE,
  HIDDEN_STEMS,
  getTenGod,
  getHourStem,
  SHICHEN_RANGES,
} from "./ganzhi";

describe("干支序数与六十甲子", () => {
  it("甲子 = 索引 0", () => {
    expect(getStemBranchIndex("甲", "子")).toBe(0);
  });

  it("癸亥 = 索引 59", () => {
    expect(getStemBranchIndex("癸", "亥")).toBe(59);
  });

  it("甲戌 = 索引 10（甲子旬中戌亥空亡边界）", () => {
    // 甲子 0，甲戌 10
    expect(getStemBranchIndex("甲", "戌")).toBe(10);
  });

  it("getGanzhiByIndex 与 getStemBranchIndex 互逆", () => {
    for (let i = 0; i < 60; i++) {
      const { stem, branch } = getGanzhiByIndex(i);
      expect(getStemBranchIndex(stem, branch)).toBe(i);
    }
  });

  it("甲子~癸亥 六十甲子全部合法", () => {
    for (let i = 0; i < 60; i++) {
      const { stem, branch } = getGanzhiByIndex(i);
      expect(isValidGanzhi(stem, branch)).toBe(true);
    }
  });

  it("阴阳属性不同的干支组合非法（如甲丑）", () => {
    expect(isValidGanzhi("甲", "丑")).toBe(false);
    expect(isValidGanzhi("乙", "子")).toBe(false);
  });
});

describe("五行生克", () => {
  it("木生火、火生土、土生金、金生水、水生木", () => {
    expect(ELEMENT_GENERATES["木"]).toBe("火");
    expect(ELEMENT_GENERATES["火"]).toBe("土");
    expect(ELEMENT_GENERATES["土"]).toBe("金");
    expect(ELEMENT_GENERATES["金"]).toBe("水");
    expect(ELEMENT_GENERATES["水"]).toBe("木");
  });

  it("木克土、土克水、水克火、火克金、金克木", () => {
    expect(ELEMENT_CONTROLS["木"]).toBe("土");
    expect(ELEMENT_CONTROLS["土"]).toBe("水");
    expect(ELEMENT_CONTROLS["水"]).toBe("火");
    expect(ELEMENT_CONTROLS["火"]).toBe("金");
    expect(ELEMENT_CONTROLS["金"]).toBe("木");
  });
});

describe("地支冲合藏干", () => {
  it("子午冲、丑未冲、寅申冲", () => {
    expect(BRANCH_CHONG["子"]).toBe("午");
    expect(BRANCH_CHONG["丑"]).toBe("未");
    expect(BRANCH_CHONG["寅"]).toBe("申");
  });

  it("子丑合、寅亥合", () => {
    expect(BRANCH_HE["子"]).toBe("丑");
    expect(BRANCH_HE["寅"]).toBe("亥");
  });

  it("藏干：子藏癸、丑藏己癸辛、寅藏甲丙戊", () => {
    expect(HIDDEN_STEMS["子"]).toEqual(["癸"]);
    expect(HIDDEN_STEMS["丑"]).toEqual(["己", "癸", "辛"]);
    expect(HIDDEN_STEMS["寅"]).toEqual(["甲", "丙", "戊"]);
  });
});

describe("十神", () => {
  it("同我者为比劫：甲见甲=比肩，甲见乙=劫财", () => {
    expect(getTenGod("甲", "甲")).toBe("比肩");
    expect(getTenGod("甲", "乙")).toBe("劫财");
  });

  it("我生者为食伤：甲见丙=食神，甲见丁=伤官", () => {
    expect(getTenGod("甲", "丙")).toBe("食神");
    expect(getTenGod("甲", "丁")).toBe("伤官");
  });

  it("我克者为财：甲见戊=偏财，甲见己=正财", () => {
    expect(getTenGod("甲", "戊")).toBe("偏财");
    expect(getTenGod("甲", "己")).toBe("正财");
  });

  it("克我者为官杀：甲见庚=七杀，甲见辛=正官", () => {
    expect(getTenGod("甲", "庚")).toBe("七杀");
    expect(getTenGod("甲", "辛")).toBe("正官");
  });

  it("生我者为印：甲见壬=偏印，甲见癸=正印", () => {
    expect(getTenGod("甲", "壬")).toBe("偏印");
    expect(getTenGod("甲", "癸")).toBe("正印");
  });
});

describe("十二时辰区间与五鼠遁（模糊出生时间）", () => {
  it("SHICHEN_RANGES 覆盖十二时辰且顺序正确", () => {
    expect(SHICHEN_RANGES).toHaveLength(12);
    expect(SHICHEN_RANGES.map((s) => s.branch)).toEqual([...BRANCHES]);
    expect(SHICHEN_RANGES[0].range).toBe("23:00–01:00"); // 子时跨日
  });

  it("日上起时（五鼠遁）：甲己还加甲", () => {
    expect(getHourStem("甲", "子")).toBe("甲");
    expect(getHourStem("甲", "午")).toBe("庚");
    expect(getHourStem("己", "子")).toBe("甲");
    expect(getHourStem("己", "丑")).toBe("乙");
  });

  it("日上起时（五鼠遁）：乙庚丙作初", () => {
    expect(getHourStem("乙", "子")).toBe("丙");
    expect(getHourStem("庚", "子")).toBe("丙");
    expect(getHourStem("庚", "寅")).toBe("戊");
  });

  it("日上起时（五鼠遁）：丙辛从戊起", () => {
    expect(getHourStem("丙", "子")).toBe("戊");
    expect(getHourStem("辛", "子")).toBe("戊");
  });

  it("日上起时（五鼠遁）：丁壬庚子居", () => {
    expect(getHourStem("丁", "子")).toBe("庚");
    expect(getHourStem("壬", "子")).toBe("庚");
  });

  it("日上起时（五鼠遁）：戊癸壬子发", () => {
    expect(getHourStem("戊", "子")).toBe("壬");
    expect(getHourStem("癸", "子")).toBe("壬");
  });
});