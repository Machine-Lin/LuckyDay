/**
 * 领域层共享类型（domain/types.ts）
 * 领域层引擎（黄历/八字/六爻/规则/知识库）之间传递的统一类型。
 * 对齐《接口设计文档》§4.3 关键数据结构。
 */

/** 投币数据（《接口设计文档》CoinFlip，FR-603 固定原始输入）
 * 采用传统三枚硬币法（每爻三枚，共六次投币）：
 * - side：三枚硬币的多数面（2正1反/3正→HEADS；2反1正/3反→TAILS）
 * - yinYang：该爻阴阳（老阳=YANG+moving、少阳=YANG、老阴=YIN+moving、少阴=YIN）
 * - moving：是否动爻（3正=老阳动、3反=老阴动；2正1反/2反1正为静爻）
 */
export interface CoinFlip {
  index: number; // 第几次投币 1~6（自下而上对应初爻~上爻）
  side: "HEADS" | "TAILS"; // 三枚硬币的多数面
  yinYang: "YIN" | "YANG"; // 阴阳爻
  moving: boolean; // 是否动爻（老阳/老阴为动）
  flipTime: string; // 起卦时间 ISO 8601
}

/** 卦象（六爻计算结果，L13 输出） */
export interface Hexagram {
  original: string; // 本卦
  changing: string; // 变卦
  movingLines: number[]; // 动爻（爻位从下往上 1~6）
}

/** 规则引擎结论（《接口设计文档》FortuneResult） */
export interface FortuneResult {
  overall: string; // 今日总体结论
  career: string; // 事业维度
  study: string; // 学习维度
  finance: string; // 财务维度
  relationships: string; // 人际维度
  travel: string; // 出行维度
}

/** 典籍依据条目（《接口设计文档》EvidenceItem，FR-505） */
export interface EvidenceItem {
  source: string; // 典籍名称
  passageId: string; // knowledge_id
  text: string; // 核验原文
  ruleId: string; // 关联规则 ID
  plainExplanation: string; // 白话解释
  chapter?: string; // 篇章
  edition?: string; // 古籍版本
  sourceDesc?: string; // 来源说明
  conclusionRef?: string; // 关联结论
}

/** 知识库条目（对齐 knowledge_entries 表） */
export interface KnowledgeEntry {
  knowledgeId: string; // knowledge_id
  domain: "LIUYAO" | "HUANGLI" | "BAZI"; // 知识域
  sourceBook: string; // 典籍名称
  originalText: string; // 原文
  chapter: string; // 篇章
  edition?: string; // 古籍版本
  sourceDesc?: string; // 来源说明
  plainExplanation: string; // 白话解释
  ruleId?: string; // 关联规则 ID
  conclusionRef?: string; // 关联结论
  status: "PENDING" | "APPROVED"; // 审核状态
  version: string; // 知识库版本
}
