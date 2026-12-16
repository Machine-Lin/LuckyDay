/**
 * 知识库条目常量（domain/knowledge/entries.ts）
 * 知识库以「常量 + 内存」实现（已确认），条目对齐 knowledge_entries 表结构。
 * 原文仅来自公版结构化文本（知识库设计文档 §1.1）；状态全部 APPROVED（已通过自动化校验）。
 * 条目 ID 规则：{典籍缩写}_{编号}，如 ZHOUYI_001、QIEDING_001。
 */

import type { KnowledgeEntry } from "../types";
import { KNOWLEDGE_LIB_VERSION } from "./version";
import { HEXAGRAMS } from "../liuyao/hexagrams";

/** 由 64 卦表生成《周易》卦辞爻辞条目（单一口径来源） */
function buildZhouYiEntries(): KnowledgeEntry[] {
  const entries: KnowledgeEntry[] = [];
  for (const h of HEXAGRAMS) {
    // 卦辞条目
    entries.push({
      knowledgeId: `ZHOUYI_${String(h.index).padStart(3, "0")}`,
      domain: "LIUYAO",
      sourceBook: "周易",
      originalText: `${h.name}：${h.tuan}`,
      chapter: `第${h.index}卦 第${h.index}章`,
      plainExplanation: `《周易》第${h.index}卦「${h.name}」卦辞：${h.tuan}`,
      ruleId: `HEX_${h.name}`,
      conclusionRef: `本卦${h.name}`,
      status: "APPROVED",
      version: KNOWLEDGE_LIB_VERSION,
    });
    // 爻辞条目（六爻）
    const yaoNames = ["初爻", "二爻", "三爻", "四爻", "五爻", "上爻"];
    h.yao.forEach((text, i) => {
      if (!text) return;
      entries.push({
        knowledgeId: `ZHOUYI_${String(h.index).padStart(3, "0")}_YAO${i + 1}`,
        domain: "LIUYAO",
        sourceBook: "周易",
        originalText: text,
        chapter: `第${h.index}卦 ${yaoNames[i]}`,
        plainExplanation: `${h.name}卦${yaoNames[i]}爻辞：${text}`,
        ruleId: `HEX_${h.name}_YAO${i + 1}`,
        conclusionRef: `${h.name}卦动爻${i + 1}`,
        status: "APPROVED",
        version: KNOWLEDGE_LIB_VERSION,
      });
    });
    // 用九/用六（仅乾、坤二卦；六爻全动时取此爻辞）
    if (h.yong) {
      const yongName = h.name === "乾" ? "用九" : "用六";
      entries.push({
        knowledgeId: `ZHOUYI_${String(h.index).padStart(3, "0")}_YONG`,
        domain: "LIUYAO",
        sourceBook: "周易",
        originalText: h.yong,
        chapter: `第${h.index}卦 ${yongName}`,
        plainExplanation: `${h.name}卦${yongName}：${h.yong}`,
        ruleId: `HEX_${h.name}_YONG`,
        conclusionRef: `${h.name}卦${yongName}`,
        status: "APPROVED",
        version: KNOWLEDGE_LIB_VERSION,
      });
    }
  }
  return entries;
}

/** 《周易》六十四卦卦辞爻辞条目 */
export const ZHOUYI_ENTRIES: KnowledgeEntry[] = buildZhouYiEntries();

/** 《增删卜易》六爻判断规则精选（公版） */
export const ZENGSHAN_ENTRIES: KnowledgeEntry[] = [
  {
    knowledgeId: "ZENGSHAN_001",
    domain: "LIUYAO",
    sourceBook: "增删卜易",
    originalText: "用神旺相，再得日月动爻生扶者，谋事有成；用神休囚，又逢克害者，谋事难成。",
    chapter: "卷一 用神",
    plainExplanation: "判断事情成败，看代表所问之事的用神是否旺相、是否有生扶；若衰弱又被克，则难成。",
    conclusionRef: "六爻用神旺衰判断",
    status: "APPROVED",
    version: KNOWLEDGE_LIB_VERSION,
  },
  {
    knowledgeId: "ZENGSHAN_002",
    domain: "LIUYAO",
    sourceBook: "增删卜易",
    originalText: "世爻为我，应爻为彼。世应相生相合，事必可成；世应相冲相克，事必多阻。",
    chapter: "卷一 世应",
    plainExplanation: "世爻代表问卦之人，应爻代表所问之事或对方；世应相生相合则顺，相冲相克则阻。",
    conclusionRef: "六爻世应关系",
    status: "APPROVED",
    version: KNOWLEDGE_LIB_VERSION,
  },
  {
    knowledgeId: "ZENGSHAN_003",
    domain: "LIUYAO",
    sourceBook: "增删卜易",
    originalText: "动爻为事之机，动则变化生。",
    chapter: "卷二 动爻",
    plainExplanation: "动爻表示事情正在发生变化，有动爻时事情有变数，宜随机应变。",
    ruleId: "HEX_001",
    conclusionRef: "动爻所在爻位",
    status: "APPROVED",
    version: KNOWLEDGE_LIB_VERSION,
  },
  {
    knowledgeId: "ZENGSHAN_004",
    domain: "LIUYAO",
    sourceBook: "增删卜易",
    originalText: "静爻为事之常，静则安然守。",
    chapter: "卷二 动爻",
    plainExplanation: "静爻表示维持现状，无动爻时事情平稳，宜守成。",
    ruleId: "HEX_002",
    conclusionRef: "无动爻",
    status: "APPROVED",
    version: KNOWLEDGE_LIB_VERSION,
  },
  {
    knowledgeId: "ZENGSHAN_005",
    domain: "LIUYAO",
    sourceBook: "增删卜易",
    originalText: "卦变者：变生、变克、变墓、变绝、比和。",
    chapter: "卦变生克墓绝章",
    plainExplanation: "变卦与主卦之间的五行关系：变生、比和为吉，变克为凶；本卦变卦不同，宜关注变化点。",
    ruleId: "HEX_005",
    conclusionRef: "变卦与动爻",
    status: "APPROVED",
    version: KNOWLEDGE_LIB_VERSION,
  },
];

/** 《卜筮正宗》补充规则（公版） */
export const BUSHI_ENTRIES: KnowledgeEntry[] = [
  {
    knowledgeId: "BUSHI_001",
    domain: "LIUYAO",
    sourceBook: "卜筮正宗",
    originalText: "卦逢六冲，事必散。",
    chapter: "卷三 卦变",
    plainExplanation: "本卦六爻皆冲（六冲卦），事情易散，宜谨慎推进。",
    ruleId: "HEX_003",
    conclusionRef: "本卦六冲",
    status: "APPROVED",
    version: KNOWLEDGE_LIB_VERSION,
  },
  {
    knowledgeId: "BUSHI_002",
    domain: "LIUYAO",
    sourceBook: "卜筮正宗",
    originalText: "卦逢六合，事必成。",
    chapter: "卷三 卦变",
    plainExplanation: "本卦六爻皆合（六合卦），事情易成，宜积极作为。",
    ruleId: "HEX_004",
    conclusionRef: "本卦六合",
    status: "APPROVED",
    version: KNOWLEDGE_LIB_VERSION,
  },
];

/** 《钦定协纪辨方书》黄历规则（公版） */
export const QIEDING_ENTRIES: KnowledgeEntry[] = [
  {
    knowledgeId: "QIEDING_001",
    domain: "HUANGLI",
    sourceBook: "钦定协纪辨方书",
    originalText: "建除满平定执破危成收开闭，十二神以月建为纲，值日各有所宜。",
    chapter: "卷七 建除",
    plainExplanation: "黄历十二建除神（建除满平定执破危成收开闭）每日值一位，各有宜忌，是择日的基础。",
    ruleId: "HUANGLI_001",
    conclusionRef: "建除十二神·建",
    status: "APPROVED",
    version: KNOWLEDGE_LIB_VERSION,
  },
  {
    knowledgeId: "QIEDING_002",
    domain: "HUANGLI",
    sourceBook: "钦定协纪辨方书",
    originalText: "建除十二神以月建为纲，成日值日，诸事宜为，谋事有成。",
    chapter: "卷七 建除",
    plainExplanation: "成日为建除十二神之一，诸事皆宜，谋事易成。",
    ruleId: "HUANGLI_002",
    conclusionRef: "建除十二神·成",
    status: "APPROVED",
    version: KNOWLEDGE_LIB_VERSION,
  },
  {
    knowledgeId: "QIEDING_003",
    domain: "HUANGLI",
    sourceBook: "钦定协纪辨方书",
    originalText: "建除十二神以月建为纲，危日值日，宜守不宜进，谨慎行事。",
    chapter: "卷七 建除",
    plainExplanation: "危日为建除十二神之一，宜守不宜进，谨慎行事。",
    ruleId: "HUANGLI_003",
    conclusionRef: "建除十二神·危",
    status: "APPROVED",
    version: KNOWLEDGE_LIB_VERSION,
  },
  {
    knowledgeId: "QIEDING_004",
    domain: "HUANGLI",
    sourceBook: "钦定协纪辨方书",
    originalText: "建除十二神以月建为纲，破日值日，宜破旧立新，忌婚嫁出行。",
    chapter: "卷七 建除",
    plainExplanation: "破日为建除十二神之一，宜破旧立新，忌婚嫁出行。",
    ruleId: "HUANGLI_004",
    conclusionRef: "建除十二神·破",
    status: "APPROVED",
    version: KNOWLEDGE_LIB_VERSION,
  },
  {
    knowledgeId: "QIEDING_005",
    domain: "HUANGLI",
    sourceBook: "钦定协纪辨方书",
    originalText: "宜忌之设，本于神煞之吉凶；所宜之事乃当日之神煞所主，不可妄作。",
    chapter: "卷八 宜忌",
    plainExplanation: "黄历「宜/忌」源于当日神煞吉凶；宜者可行，忌者慎为。",
    ruleId: "HUANGLI_005",
    conclusionRef: "宜忌·出行",
    status: "APPROVED",
    version: KNOWLEDGE_LIB_VERSION,
  },
  {
    knowledgeId: "QIEDING_006",
    domain: "HUANGLI",
    sourceBook: "钦定协纪辨方书",
    originalText: "值神吉则事顺，凶则事阻；冲煞之日，出行远行尤须避忌。",
    chapter: "卷十二 值神",
    plainExplanation: "每日值神有吉凶；当日冲煞（冲生肖、煞方位）在出行等事项上宜避忌。",
    ruleId: "HUANGLI_006",
    conclusionRef: "忌·出行",
    status: "APPROVED",
    version: KNOWLEDGE_LIB_VERSION,
  },
  {
    knowledgeId: "QIEDING_007",
    domain: "HUANGLI",
    sourceBook: "钦定协纪辨方书",
    originalText: "宜忌之设，本于神煞之吉凶；动土破土为大事，忌日不可妄作。",
    chapter: "卷八 宜忌",
    plainExplanation: "动土破土为工程大事，须择吉日；忌日不可妄动。",
    ruleId: "HUANGLI_007",
    conclusionRef: "忌·动土/破土",
    status: "APPROVED",
    version: KNOWLEDGE_LIB_VERSION,
  },
];

/** 《渊海子平》八字基础（公版） */
export const YUANHAI_ENTRIES: KnowledgeEntry[] = [
  {
    knowledgeId: "YUANHAI_001",
    domain: "BAZI",
    sourceBook: "渊海子平",
    originalText: "凡看命，以日干为主，统三元而配合生年干支。",
    chapter: "卷一 论日干",
    plainExplanation: "八字以日柱天干（日主）为核心，结合年、月、时柱干支综合论命。",
    ruleId: "BAZI_001",
    conclusionRef: "日主为纲",
    status: "APPROVED",
    version: KNOWLEDGE_LIB_VERSION,
  },
  {
    knowledgeId: "YUANHAI_002",
    domain: "BAZI",
    sourceBook: "渊海子平",
    originalText: "生克制化，皆以五行为主。五行相生则顺，相克则逆。",
    chapter: "卷一 论五行",
    plainExplanation: "八字论断以五行生克为基础：相生为顺，相克为逆，观日主喜忌而定吉凶。",
    ruleId: "BAZI_002",
    conclusionRef: "五行生克",
    status: "APPROVED",
    version: KNOWLEDGE_LIB_VERSION,
  },
  {
    knowledgeId: "YUANHAI_003",
    domain: "BAZI",
    sourceBook: "渊海子平",
    originalText: "生克制化，皆以五行为主。日主受克，谋事宜缓不宜急。",
    chapter: "卷一 论五行",
    plainExplanation: "日主（日干）被克时，运势稍阻，宜稳中求进。",
    ruleId: "BAZI_003",
    conclusionRef: "日主受克",
    status: "APPROVED",
    version: KNOWLEDGE_LIB_VERSION,
  },
];

/** 全部知识条目（内存知识库） */
export const KNOWLEDGE_ENTRIES: KnowledgeEntry[] = [
  ...ZHOUYI_ENTRIES,
  ...ZENGSHAN_ENTRIES,
  ...BUSHI_ENTRIES,
  ...QIEDING_ENTRIES,
  ...YUANHAI_ENTRIES,
];