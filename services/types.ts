/**
 * 服务层共享类型（services/types.ts）
 * 对齐《接口设计文档》§4.1 请求/响应数据结构、§4.2 服务接口、§4.3 关键数据结构。
 * 服务层为业务编排层：领域层（确定性计算）→ 数据层（sql.js 持久化）→ H1/H2（AI 中转）。
 */
import type { CoinFlip, EvidenceItem, FortuneResult, Hexagram } from "@/domain/types";
import type { BaziResult } from "@/domain/bazi";
import type { HuangLiResult } from "@/domain/calendar";
import type { LiuyaoResult } from "@/domain/liuyao";
import type { RuleResult } from "@/domain/rules";
import type { VersionSnapshot } from "@/lib/version";

/** 起卦会话创建输入（§4.2.1 startSession / §4.2.2 createDivination） */
export interface StartSessionInput {
  userId: number;
  fortuneDate: string; // 运势日期（北京时间 YYYY-MM-DD）
  sessionType: "DAILY" | "DIVINATION";
  coinMode: "MANUAL" | "RANDOM";
  divinationTopic?: string; // DIVINATION 必填（FR-301）
}

/** 起卦会话视图（对齐 daily_sessions 表，§4.2.1/§4.2.2 返回） */
export interface DailySession {
  id: number;
  userId: number;
  fortuneDate: string; // 北京时间 YYYY-MM-DD
  sessionType: "DAILY" | "DIVINATION";
  divinationTopic?: string;
  coinMode: "MANUAL" | "RANDOM";
  flipResults: CoinFlip[]; // 六次投币数据（JSON）
  originalHexagram?: string; // 本卦
  changedHexagram?: string; // 变卦
  movingLines?: number[]; // 动爻
  status: "DRAFT" | "CONFIRMED";
  isOfficial: boolean; // 是否为当天正式起卦（当天第一卦）
  createdAt: string;
  confirmedAt?: string;
}

/** 计算快照（daily_fortunes.calculation_snapshot / divination_reports.calculation_snapshot） */
export interface CalculationSnapshot {
  huangli: HuangLiResult;
  bazi?: BaziResult; // 出生信息不完整时缺失
  liuyao: LiuyaoResult;
}

/** 单维度 AI 解读（§4.1.1 explanation.dimensions.*） */
export interface DimensionExplanation {
  conclusion: string; // 结论（对齐规则结论，不得修改）
  explanation: string; // 白话解释
  action_suggestion: string; // 行动建议
}

/** 总体 AI 解读（§4.1.1 explanation.overall） */
export interface OverallExplanation {
  state: string; // 总体状态（对齐规则 overall 结论，不得修改）
  conclusion: string; // 白话结论
  caution: string; // 注意事项
  action_suggestion: string; // 行动建议
}

/** 五维度 AI 解读集合（每日运势的生活维度） */
export interface DimensionsExplanation {
  career: DimensionExplanation;
  study: DimensionExplanation;
  finance: DimensionExplanation;
  relationships: DimensionExplanation;
  travel: DimensionExplanation;
}

/** 专项占卜分维度（围绕所问事项，而非每日运势的生活五维度） */
export const DIVINATION_DIMENSIONS = [
  { key: "situation", label: "现状" },
  { key: "trend", label: "趋势" },
  { key: "risk", label: "风险" },
  { key: "outcome", label: "结果" },
] as const;

export type DivinationDimensionKey = (typeof DIVINATION_DIMENSIONS)[number]["key"];

/** 专项占卜 AI 解读集合（键对齐 DIVINATION_DIMENSIONS） */
export type DivinationDimensionsExplanation = Record<
  DivinationDimensionKey,
  DimensionExplanation
>;

/** 分维度解读联合类型（每日运势五维度 / 专项占卜四维度） */
export type AnyDimensions = DimensionsExplanation | DivinationDimensionsExplanation;

/** AI 解读载荷（云端输出 / 本地降级模板统一结构） */
export interface ExplanationPayload {
  overall: OverallExplanation;
  dimensions: AnyDimensions;
  modelName?: string; // 模型名称（降级时为空）
  promptVersion: string; // Prompt 版本
}

/** AI 解读结果（L9 explain 返回 / 报告 ai_explanation 存储） */
export interface AiExplanation extends ExplanationPayload {
  requestId: string;
  inputFingerprint: string;
  status: "SUCCESS" | "DEGRADED"; // SUCCESS=云端成功；DEGRADED=本地模板降级
  degraded: boolean;
}

/** AI 解读输入（L9 explain 入参） */
export interface ExplainInput {
  userId: number;
  reportType: "DAILY" | "DIVINATION";
  fortuneDate: string;
  flips: CoinFlip[];
  hexagram: Hexagram;
  fortuneResult: FortuneResult;
  evidence: EvidenceItem[];
  promptVersion: string;
  versions: VersionSnapshot;
  requestId?: string; // 可选：由调用方（confirmHexagram/generateDivinationReport）注入幂等 ID
  reportId?: number; // 可选：关联报告 ID（供 ai_generation_records.report_id 落库）
  divinationTopic?: string; // DIVINATION 必填：所问事项，供 AI 生成针对性解读
  bazi?: BaziResult; // 出生八字（个人档案），供 AI 结合命理进行分维度解读
}

/** 确定性计算 + 指纹 + 版本快照的中间结果（fortune/divination 共用） */
export interface ReadingContext {
  hexagram: Hexagram;
  fortuneResult: FortuneResult;
  ruleResult: RuleResult;
  evidence: EvidenceItem[];
  calculationSnapshot: CalculationSnapshot;
  inputFingerprint: string;
  profileVersion: number;
  versions: VersionSnapshot; // 生成时的算法/规则/知识库/Prompt 版本快照（profileVersion 为实际档案版本）
}

/** 每日运势报告视图（§4.2.1 checkTodayFortune/getDailyFortune/confirmHexagram 返回） */
export interface DailyFortune {
  id: number;
  userId: number;
  fortuneDate: string;
  sessionId: number;
  profileVersion: number;
  calculationSnapshot: CalculationSnapshot;
  ruleResult: RuleResult;
  evidence: EvidenceItem[];
  aiExplanation: AiExplanation | null;
  aiModel: string | null;
  promptVersion: string | null;
  inputFingerprint: string;
  reportStatus: "GENERATING" | "SUCCESS" | "DEGRADED";
  isDegraded: boolean;
  createdAt: string;
}

/** 专项占卜报告视图（§4.2.2 generateDivinationReport/listDivinationReports 返回） */
export interface DivinationReport {
  id: number;
  userId: number;
  sessionId: number;
  divinationTopic: string;
  fortuneDate: string;
  profileVersion: number;
  calculationSnapshot: CalculationSnapshot;
  ruleResult: RuleResult;
  evidence: EvidenceItem[];
  aiExplanation: AiExplanation | null;
  aiModel: string | null;
  promptVersion: string | null;
  inputFingerprint: string;
  reportStatus: "GENERATING" | "SUCCESS" | "DEGRADED";
  isDegraded: boolean;
  createdAt: string;
}