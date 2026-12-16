/**
 * 系统版本常量 —— 对齐《数据库设计文档》§6.5 system_versions.version_type 枚举。
 * 算法/规则/知识库/Prompt 均需版本化（FR-706、NFR-13），
 * 报告保留生成时的完整版本快照（FR-707）。
 */

/** version_type 枚举（与数据库设计文档 §6.5 一致） */
export const VERSION_TYPE = {
  CALENDAR_ALGO: "CALENDAR_ALGO", // 历法/黄历算法版本
  BAZI_ALGO: "BAZI_ALGO", // 八字算法版本
  LIUYAO_ALGO: "LIUYAO_ALGO", // 六爻算法版本
  RULE_LIB: "RULE_LIB", // 规则库版本
  KNOWLEDGE_LIB: "KNOWLEDGE_LIB", // 知识库版本
  PROMPT: "PROMPT", // AI 提示词版本
} as const;

export type VersionType = keyof typeof VERSION_TYPE;

/** 各版本类型当前版本号（对齐《数据库设计文档》§6.2 system_versions 初始化数据） */
export const VERSIONS: Record<VersionType, string> = {
  CALENDAR_ALGO: "v1.0",
  BAZI_ALGO: "v1.1", // 八字算法升级：改用真太阳时校正（由出生地经度 + 时区中央经线 + 均时差）
  LIUYAO_ALGO: "v1.0",
  RULE_LIB: "v1.0",
  KNOWLEDGE_LIB: "v1.0",
  PROMPT: "v1.0",
};

/** 报告版本快照（FR-706）：生成时的档案/算法/规则/知识库/Prompt/模型版本 */
export interface VersionSnapshot {
  profileVersion: number; // 出生档案版本（FR-105）
  calendarAlgo: string; // 历法算法版本
  baziAlgo: string; // 八字算法版本
  liuyaoAlgo: string; // 六爻算法版本
  ruleLib: string; // 规则库版本
  knowledgeLib: string; // 知识库版本
  prompt: string; // Prompt 版本
  modelName?: string; // AI 模型名称（降级时为空）
}

/** 获取当前各版本快照 */
export function getCurrentVersions(): VersionSnapshot {
  return {
    profileVersion: 1,
    calendarAlgo: VERSIONS.CALENDAR_ALGO,
    baziAlgo: VERSIONS.BAZI_ALGO,
    liuyaoAlgo: VERSIONS.LIUYAO_ALGO,
    ruleLib: VERSIONS.RULE_LIB,
    knowledgeLib: VERSIONS.KNOWLEDGE_LIB,
    prompt: VERSIONS.PROMPT,
  };
}