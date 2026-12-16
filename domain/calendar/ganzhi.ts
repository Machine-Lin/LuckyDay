/**
 * 干支基础库（domain/calendar/ganzhi.ts）
 * 天干地支、六十甲子、五行/阴阳属性、地支藏干、十神与生克/冲合刑害关系。
 * 纯函数化、确定性、无网络依赖（FR-604）。
 *
 * 依赖方：八字引擎（calcBazi）、规则引擎（matchRules）。
 * 职责边界：本库为「干支基础库」；农历、节气由 lunar-javascript 直接提供，
 * 黄历引擎（calcHuangLi）与六爻引擎（calcLiuyao）未复用本库。
 */

/** 天干（十干） */
export const STEMS = [
  "甲", "乙", "丙", "丁", "戊", "己", "庚", "辛", "壬", "癸",
] as const;
export type Stem = (typeof STEMS)[number];

/** 地支（十二支） */
export const BRANCHES = [
  "子", "丑", "寅", "卯", "辰", "巳", "午", "未", "申", "酉", "戌", "亥",
] as const;
export type Branch = (typeof BRANCHES)[number];

/** 干支五行（天干） */
export const STEM_ELEMENT: Record<Stem, "木" | "火" | "土" | "金" | "水"> = {
  甲: "木", 乙: "木", 丙: "火", 丁: "火", 戊: "土", 己: "土",
  庚: "金", 辛: "金", 壬: "水", 癸: "水",
};

/** 干支五行（地支） */
export const BRANCH_ELEMENT: Record<Branch, "木" | "火" | "土" | "金" | "水"> = {
  子: "水", 丑: "土", 寅: "木", 卯: "木", 辰: "土", 巳: "火",
  午: "火", 未: "土", 申: "金", 酉: "金", 戌: "土", 亥: "水",
};

/** 天干阴阳（甲丙戊庚壬为阳，乙丁己辛癸为阴） */
export const STEM_YINYANG: Record<Stem, "YANG" | "YIN"> = {
  甲: "YANG", 乙: "YIN", 丙: "YANG", 丁: "YIN", 戊: "YANG",
  己: "YIN", 庚: "YANG", 辛: "YIN", 壬: "YANG", 癸: "YIN",
};

/** 地支阴阳（子寅辰午申戌为阳，丑卯巳未酉亥为阴） */
export const BRANCH_YINYANG: Record<Branch, "YANG" | "YIN"> = {
  子: "YANG", 丑: "YIN", 寅: "YANG", 卯: "YIN", 辰: "YANG",
  巳: "YIN", 午: "YANG", 未: "YIN", 申: "YANG", 酉: "YIN", 戌: "YANG", 亥: "YIN",
};

/** 地支藏干（本气、中气、余气；顺序为本气 → 中气 → 余气） */
export const HIDDEN_STEMS: Record<Branch, Stem[]> = {
  子: ["癸"],
  丑: ["己", "癸", "辛"],
  寅: ["甲", "丙", "戊"],
  卯: ["乙"],
  辰: ["戊", "乙", "癸"],
  巳: ["丙", "庚", "戊"],
  午: ["丁", "己"],
  未: ["己", "丁", "乙"],
  申: ["庚", "壬", "戊"],
  酉: ["辛"],
  戌: ["戊", "辛", "丁"],
  亥: ["壬", "甲"],
};

/** 六十甲子序号索引（0=甲子, 59=癸亥） */
export function getStemBranchIndex(stem: Stem, branch: Branch): number {
  const stemIdx = STEMS.indexOf(stem);
  const branchIdx = BRANCHES.indexOf(branch);
  // 六十甲子中，天干与地支索引差为偶数才合法（干支同阴阳配）
  // 例如甲子: stemIdx=0, branchIdx=0；乙丑: 1,1；丙寅: 2,2...
  // 干支序号 = (stemIdx - branchIdx) % 60，但因每对干支 stemIdx 与 branchIdx 同奇偶，
  // 直接由 stemIdx 计算：序号 = stemIdx + 60*((branchIdx - stemIdx)/2) 不直观，
  // 使用标准算法：序号 = (stemIdx % 10) 与 (branchIdx % 12) 的最小公倍数周期 60。
  // 实际公式：n = (stemIdx * 6 - branchIdx * 5) % 60
  const n = (stemIdx * 6 - branchIdx * 5) % 60;
  return ((n % 60) + 60) % 60;
}

/** 按六十甲子序号取干支（0=甲子） */
export function getGanzhiByIndex(index: number): { stem: Stem; branch: Branch } {
  const i = ((index % 60) + 60) % 60;
  return {
    stem: STEMS[i % 10],
    branch: BRANCHES[i % 12],
  };
}

/** 干支组合是否为合法甲子组合（同奇偶） */
export function isValidGanzhi(stem: Stem, branch: Branch): boolean {
  const stemIdx = STEMS.indexOf(stem);
  const branchIdx = BRANCHES.indexOf(branch);
  return (stemIdx - branchIdx) % 2 === 0;
}

/** 五行相生（木→火→土→金→水→木） */
export const ELEMENT_GENERATES: Record<"木" | "火" | "土" | "金" | "水", "木" | "火" | "土" | "金" | "水"> = {
  木: "火",
  火: "土",
  土: "金",
  金: "水",
  水: "木",
};

/** 五行相克（木→土→水→火→金→木） */
export const ELEMENT_CONTROLS: Record<"木" | "火" | "土" | "金" | "水", "木" | "火" | "土" | "金" | "水"> = {
  木: "土",
  土: "水",
  水: "火",
  火: "金",
  金: "木",
};

/** 六冲（地支六冲） */
export const BRANCH_CHONG: Record<Branch, Branch> = {
  子: "午", 午: "子",
  丑: "未", 未: "丑",
  寅: "申", 申: "寅",
  卯: "酉", 酉: "卯",
  辰: "戌", 戌: "辰",
  巳: "亥", 亥: "巳",
};

/** 六合（地支六合） */
export const BRANCH_HE: Record<Branch, Branch> = {
  子: "丑", 丑: "子",
  寅: "亥", 亥: "寅",
  卯: "戌", 戌: "卯",
  辰: "酉", 酉: "辰",
  巳: "申", 申: "巳",
  午: "未", 未: "午",
};

/** 地支三合局 */
export const BRANCH_SANHE: Record<Branch, { element: "木" | "火" | "土" | "金" | "水"; partners: [Branch, Branch] }> = {
  申: { element: "水", partners: ["子", "辰"] },
  子: { element: "水", partners: ["申", "辰"] },
  辰: { element: "水", partners: ["申", "子"] },
  寅: { element: "木", partners: ["午", "戌"] },
  午: { element: "木", partners: ["寅", "戌"] },
  戌: { element: "木", partners: ["寅", "午"] },
  巳: { element: "火", partners: ["酉", "丑"] },
  酉: { element: "火", partners: ["巳", "丑"] },
  丑: { element: "火", partners: ["巳", "酉"] },
  亥: { element: "金", partners: ["卯", "未"] },
  卯: { element: "金", partners: ["亥", "未"] },
  未: { element: "金", partners: ["亥", "卯"] },
};

/** 地支三刑 */
export const BRANCH_XING: Record<Branch, Branch | null> = {
  子: "卯", 卯: "子", // 子卯相刑
  寅: "巳", 巳: "申", 申: "寅", // 寅巳申无恩之刑
  丑: "戌", 戌: "未", 未: "丑", // 丑戌未恃势之刑
  辰: null, 午: null, 酉: null, 亥: null, // 辰午酉亥自刑
};

/** 十二时辰区间（模糊出生时间输入用，标准口径） */
export const SHICHEN_RANGES: { branch: Branch; label: string; range: string }[] = [
  { branch: "子", label: "子时", range: "23:00–01:00" },
  { branch: "丑", label: "丑时", range: "01:00–03:00" },
  { branch: "寅", label: "寅时", range: "03:00–05:00" },
  { branch: "卯", label: "卯时", range: "05:00–07:00" },
  { branch: "辰", label: "辰时", range: "07:00–09:00" },
  { branch: "巳", label: "巳时", range: "09:00–11:00" },
  { branch: "午", label: "午时", range: "11:00–13:00" },
  { branch: "未", label: "未时", range: "13:00–15:00" },
  { branch: "申", label: "申时", range: "15:00–17:00" },
  { branch: "酉", label: "酉时", range: "17:00–19:00" },
  { branch: "戌", label: "戌时", range: "19:00–21:00" },
  { branch: "亥", label: "亥时", range: "21:00–23:00" },
];

/** 日上起时（五鼠遁）：由日干 + 时辰地支 推时干（时柱天干） */
const HOUR_STEM_START: Record<Stem, Stem> = {
  甲: "甲", 己: "甲", // 甲己还加甲
  乙: "丙", 庚: "丙", // 乙庚丙作初
  丙: "戊", 辛: "戊", // 丙辛从戊起
  丁: "庚", 壬: "庚", // 丁壬庚子居
  戊: "壬", 癸: "壬", // 戊癸壬子发
};

export function getHourStem(dayStem: Stem, hourBranch: Branch): Stem {
  const start = HOUR_STEM_START[dayStem];
  const startIdx = STEMS.indexOf(start);
  const branchIdx = BRANCHES.indexOf(hourBranch);
  return STEMS[(startIdx + branchIdx) % 10];
}

/** 十神（以日干为基准，其它天干/藏干相对日干的十神） */
export type TenGod =
  | "比肩" | "劫财" | "食神" | "伤官" | "偏财" | "正财"
  | "七杀" | "正官" | "偏印" | "正印";

/** 计算某天干相对日干的十神（同五行且同阴阳=比肩，同五行异阴阳=劫财；生我=印，我生=食伤，克我=官杀，我克=财） */
export function getTenGod(dayStem: Stem, otherStem: Stem): TenGod {
  const dayElem = STEM_ELEMENT[dayStem];
  const otherElem = STEM_ELEMENT[otherStem];
  const dayYang = STEM_YINYANG[dayStem] === "YANG";
  const otherYang = STEM_YINYANG[otherStem] === "YANG";
  const sameElement = dayElem === otherElem;

  if (sameElement) {
    return dayYang === otherYang ? "比肩" : "劫财";
  }
  // 生我者为印
  if (ELEMENT_GENERATES[otherElem] === dayElem) {
    return dayYang === otherYang ? "偏印" : "正印";
  }
  // 我生者为食伤
  if (ELEMENT_GENERATES[dayElem] === otherElem) {
    return dayYang === otherYang ? "食神" : "伤官";
  }
  // 克我者为官杀
  if (ELEMENT_CONTROLS[otherElem] === dayElem) {
    return dayYang === otherYang ? "七杀" : "正官";
  }
  // 我克者为财
  if (ELEMENT_CONTROLS[dayElem] === otherElem) {
    return dayYang === otherYang ? "偏财" : "正财";
  }
  // 不应到达
  return "比肩";
}