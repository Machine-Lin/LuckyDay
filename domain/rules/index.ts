/**
 * 规则引擎（领域层，L14）
 * matchRules：规则引擎匹配（FR-504）—— 命中规则 → 结论方向
 * 确定性：相同计算输入 + 相同规则库版本 → 命中相同规则（知识库设计文档 §5.3）。
 *
 * 规则数据以常量定义（对齐 rule_definitions 表结构），结论由规则决定，不依赖 AI（FR-602）。
 * 每个命中的规则都能追溯依据（HitRule.conclusion + 知识库 queryEvidence）。
 */

import type { BaziResult } from "../bazi";
import type { HuangLiResult } from "../calendar";
import type { LiuyaoResult } from "../liuyao";
import type { FortuneResult } from "../types";
import { VERSIONS, VERSION_TYPE } from "@/lib/version";
import { BRANCH_ELEMENT, STEM_ELEMENT, ELEMENT_GENERATES, ELEMENT_CONTROLS } from "../calendar/ganzhi";

/** 计算输入：黄历/八字/六爻结果汇总 */
export interface CalculationInput {
  date: string; // 运势日期（北京时间）
  huangli: HuangLiResult;
  bazi?: BaziResult; // 出生信息不完整时可能缺失
  liuyao: LiuyaoResult;
  divinationTopic?: string; // 专项占卜事项
}

/** 命中的规则条目（用于依据追溯 FR-504） */
export interface HitRule {
  ruleId: string; // 规则 ID（如 HEX_001）
  ruleName: string; // 规则名称
  domain: "LIUYAO" | "HUANGLI" | "BAZI"; // 知识域
  conclusion: string; // 结论方向
}

/** 规则匹配结果 */
export interface RuleResult {
  fortune: FortuneResult;
  hitRules: HitRule[]; // 实际命中的规则（FR-504）
  caliberNotes?: string[]; // 口径说明与流派分歧记录（FR-408、NFR-12）
}

/** 规则库版本（对齐 system_versions RULE_LIB） */
export const RULE_LIB_VERSION = VERSIONS[VERSION_TYPE.RULE_LIB];

/** 规则定义（对齐 rule_definitions 表：rule_id/rule_name/domain/source_book/trigger_condition/conclusion/caliber_note/version/status） */
interface RuleDef {
  ruleId: string;
  ruleName: string;
  domain: "LIUYAO" | "HUANGLI" | "BAZI";
  sourceBook: string;
  triggerCondition: (input: CalculationInput) => boolean;
  conclusion: string;
  dimension?: "overall" | "career" | "study" | "finance" | "relationships" | "travel";
  caliberNote?: string;
}

/** 黄历规则：以黄历结果驱动的规则（建除/值神/宜忌/冲煞） */
const HUANGLI_RULES: RuleDef[] = [
  {
    ruleId: "HUANGLI_001",
    ruleName: "建除十二神·建",
    domain: "HUANGLI",
    sourceBook: "钦定协纪辨方书",
    triggerCondition: (i) => i.huangli.jianChu === "建",
    conclusion: "今日为「建」日，宜开创、立事，忌动土、远行",
    dimension: "overall",
    caliberNote: "建除十二神按当月月建推算（钦定协纪辨方书卷七）",
  },
  {
    ruleId: "HUANGLI_002",
    ruleName: "建除十二神·成",
    domain: "HUANGLI",
    sourceBook: "钦定协纪辨方书",
    triggerCondition: (i) => i.huangli.jianChu === "成",
    conclusion: "今日为「成」日，诸事可为，谋事有成",
    dimension: "overall",
    caliberNote: "建除十二神按当月月建推算（钦定协纪辨方书卷七）",
  },
  {
    ruleId: "HUANGLI_003",
    ruleName: "建除十二神·危",
    domain: "HUANGLI",
    sourceBook: "钦定协纪辨方书",
    triggerCondition: (i) => i.huangli.jianChu === "危",
    conclusion: "今日为「危」日，宜守不宜进，谨慎行事",
    dimension: "overall",
    caliberNote: "建除十二神按当月月建推算（钦定协纪辨方书卷七）",
  },
  {
    ruleId: "HUANGLI_004",
    ruleName: "建除十二神·破",
    domain: "HUANGLI",
    sourceBook: "钦定协纪辨方书",
    triggerCondition: (i) => i.huangli.jianChu === "破",
    conclusion: "今日为「破」日，宜破旧立新，忌婚嫁出行",
    dimension: "overall",
    caliberNote: "建除十二神按当月月建推算（钦定协纪辨方书卷七）",
  },
  {
    ruleId: "HUANGLI_005",
    ruleName: "宜忌·出行",
    domain: "HUANGLI",
    sourceBook: "钦定协纪辨方书",
    triggerCondition: (i) => i.huangli.yi.includes("出行"),
    conclusion: "今日宜出行，出行顺利",
    dimension: "travel",
  },
  {
    ruleId: "HUANGLI_006",
    ruleName: "忌·出行",
    domain: "HUANGLI",
    sourceBook: "钦定协纪辨方书",
    triggerCondition: (i) => i.huangli.ji.includes("出行"),
    conclusion: "今日忌出行，出行宜缓",
    dimension: "travel",
  },
  {
    ruleId: "HUANGLI_007",
    ruleName: "忌·动土/破土",
    domain: "HUANGLI",
    sourceBook: "钦定协纪辨方书",
    triggerCondition: (i) => i.huangli.ji.some((j) => j.includes("动土") || j.includes("破土")),
    conclusion: "今日忌动土破土，工程事宜宜推迟",
    dimension: "career",
  },
];

/** 六爻规则：以本卦/变卦/动爻驱动的规则 */
const LIUYAO_RULES: RuleDef[] = [
  {
    ruleId: "HEX_001",
    ruleName: "动爻所在爻位",
    domain: "LIUYAO",
    sourceBook: "增删卜易",
    triggerCondition: (i) => i.liuyao.movingLines.length > 0,
    conclusion: "有动爻，事情有变数，宜随机应变",
    dimension: "overall",
    caliberNote: "动爻为事之机（增删卜易卷二）",
  },
  {
    ruleId: "HEX_002",
    ruleName: "无动爻",
    domain: "LIUYAO",
    sourceBook: "增删卜易",
    triggerCondition: (i) => i.liuyao.movingLines.length === 0,
    conclusion: "无动爻，事情平稳，宜守成",
    dimension: "overall",
    caliberNote: "静爻为事之常（增删卜易卷二）",
  },
  {
    ruleId: "HEX_003",
    ruleName: "本卦六冲",
    domain: "LIUYAO",
    sourceBook: "卜筮正宗",
    triggerCondition: (i) => isLiuChong(i.liuyao.original),
    conclusion: "本卦六冲，事易散，宜谨慎推进",
    dimension: "overall",
  },
  {
    ruleId: "HEX_004",
    ruleName: "本卦六合",
    domain: "LIUYAO",
    sourceBook: "卜筮正宗",
    triggerCondition: (i) => isLiuHe(i.liuyao.original),
    conclusion: "本卦六合，事易成，宜积极作为",
    dimension: "overall",
  },
  {
    ruleId: "HEX_005",
    ruleName: "变卦与动爻",
    domain: "LIUYAO",
    sourceBook: "增删卜易",
    triggerCondition: (i) => i.liuyao.changing !== i.liuyao.original,
    conclusion: "本卦变卦不同，事情有变化之象，宜关注变化点",
    dimension: "overall",
  },
];

/** 八字规则：以八字结果驱动的规则（出生信息不完整时不命中） */
const BAZI_RULES: RuleDef[] = [
  {
    ruleId: "BAZI_001",
    ruleName: "日主五行旺衰",
    domain: "BAZI",
    sourceBook: "渊海子平",
    triggerCondition: (i) => {
      if (!i.bazi || !i.bazi.fiveElements) return false;
      return true; // 仅当八字可用时参与（具体旺衰判断见 BAZI_002~004）
    },
    conclusion: "日主为纲，综合五行生克论断",
    dimension: "overall",
    caliberNote: "八字口径：真太阳时（FR-102，由出生地经度校正）",
  },
  {
    ruleId: "BAZI_002",
    ruleName: "日主得生",
    domain: "BAZI",
    sourceBook: "渊海子平",
    triggerCondition: (i) => {
      if (!i.bazi || !i.bazi.fiveElements) return false;
      const dm = i.bazi.dayMaster;
      const dmEl = STEM_ELEMENT[dm as keyof typeof STEM_ELEMENT];
      if (!dmEl) return false;
      const gen = ELEMENT_GENERATES[dmEl]; // 生日主的五行
      const genCount = i.bazi.fiveElements[gen] ?? 0;
      return genCount >= 2;
    },
    conclusion: "日主得生扶，运势较顺，宜积极作为",
    dimension: "overall",
    caliberNote:
      "v1.0 简化：仅按天干+地支本气五行计数判断得生/受克，未计十二长生与月令",
  },
  {
    ruleId: "BAZI_003",
    ruleName: "日主受克",
    domain: "BAZI",
    sourceBook: "渊海子平",
    triggerCondition: (i) => {
      if (!i.bazi || !i.bazi.fiveElements) return false;
      const dm = i.bazi.dayMaster;
      const dmEl = STEM_ELEMENT[dm as keyof typeof STEM_ELEMENT];
      if (!dmEl) return false;
      const control = ELEMENT_CONTROLS[dmEl]; // 克日主的五行
      const controlCount = i.bazi.fiveElements[control] ?? 0;
      return controlCount >= 2;
    },
    conclusion: "日主受克，运势稍阻，宜稳中求进",
    dimension: "overall",
    caliberNote:
      "v1.0 简化：仅按天干+地支本气五行计数判断得生/受克，未计十二长生与月令",
  },
];

/** 六冲卦名集合（卜筮正宗：卦逢六冲，事必散） */
const LIUCHONG_HEXAGRAMS = new Set([
  "乾", "坤", "震", "巽", "坎", "离", "艮", "兑",
  "天雷无妄", "雷天大壮", "天地否", "地天泰",
  "水地比", "地水师", "泽风大过", "山雷颐",
]);

/** 六合卦名集合（卜筮正宗：卦逢六合，事必成） */
const LIUHE_HEXAGRAMS = new Set([
  "天地否", "地天泰", "水地比", "地水师",
  "雷天大壮", "天雷无妄", "泽火革", "火泽睽",
]);

function isLiuChong(name: string): boolean {
  return LIUCHONG_HEXAGRAMS.has(name);
}

function isLiuHe(name: string): boolean {
  return LIUHE_HEXAGRAMS.has(name);
}

/** 所有规则（按知识域分组，保证命中顺序稳定） */
const ALL_RULES: RuleDef[] = [...HUANGLI_RULES, ...LIUYAO_RULES, ...BAZI_RULES];

/** 规则元数据（供知识库自动化校验做「规则库 → 知识条目」双向交叉校验；不含触发函数） */
export const RULE_META: {
  ruleId: string;
  domain: "LIUYAO" | "HUANGLI" | "BAZI";
  sourceBook: string;
}[] = ALL_RULES.map((r) => ({ ruleId: r.ruleId, domain: r.domain, sourceBook: r.sourceBook }));

/** 总体无规则命中时的兜底结论（FR-408） */
const DEFAULT_OVERALL = "今日运势平稳，宜按部就班、稳中求进。";

/** 无专属规则命中时的维度兜底结论：结合本卦给出方向性建议，避免「暂无足够依据」占位 */
function defaultDimensions(input: CalculationInput): Omit<FortuneResult, "overall"> {
  const hex = input.liuyao.original || "本卦";
  return {
    career: `事业方面，观「${hex}」卦之象宜审时度势、稳中求进。`,
    study: `学习方面，观「${hex}」卦之象宜专注积累、循序渐进。`,
    finance: `财务方面，观「${hex}」卦之象宜量入为出、稳健理财。`,
    relationships: `人际方面，观「${hex}」卦之象宜真诚沟通、以和为贵。`,
    travel: `出行方面，观「${hex}」卦之象宜提前规划、注意安全。`,
  };
}

/**
 * 规则引擎匹配（L14）
 * 命中规则 → 结论；结论由规则决定，不依赖 AI（FR-602）。
 * 确定性：相同输入 + 相同规则库版本 → 相同命中（知识库设计文档 §5.3）。
 */
export function matchRules(input: CalculationInput): RuleResult {
  const hitRules: HitRule[] = [];
  const caliberNotes: string[] = [];

  for (const rule of ALL_RULES) {
    try {
      if (rule.triggerCondition(input)) {
        hitRules.push({
          ruleId: rule.ruleId,
          ruleName: rule.ruleName,
          domain: rule.domain,
          conclusion: rule.conclusion,
        });
        if (rule.caliberNote) caliberNotes.push(rule.caliberNote);
      }
    } catch {
      // 规则内部异常不影响整体（如八字缺失时部分规则抛错）
    }
  }

  // 按维度汇总结论：同一维度多规则命中 → 用「；」合并结论（保留全部命中信息）
  const dimensionHits: Record<string, string[]> = {
    overall: [],
    career: [],
    study: [],
    finance: [],
    relationships: [],
    travel: [],
  };
  for (const r of hitRules) {
    const dim = findDimension(r.conclusion);
    if (dim) dimensionHits[dim].push(r.conclusion);
  }

  const fortune: FortuneResult = {
    overall: dimensionHits.overall.length > 0 ? dimensionHits.overall.join("；") : DEFAULT_OVERALL,
    ...defaultDimensions(input),
  };
  for (const dim of ["career", "study", "finance", "relationships", "travel"] as const) {
    const hits = dimensionHits[dim];
    if (hits.length > 0) {
      fortune[dim] = hits.join("；");
    }
  }

  return { fortune, hitRules, caliberNotes };
}

/** 从规则结论文本推断所属维度（结论开头含「事业/学习/财务/人际/出行」字样） */
function findDimension(conclusion: string): keyof FortuneResult | null {
  if (conclusion.includes("事业")) return "career";
  if (conclusion.includes("学习")) return "study";
  if (conclusion.includes("财务")) return "finance";
  if (conclusion.includes("人际")) return "relationships";
  if (conclusion.includes("出行")) return "travel";
  return "overall";
}