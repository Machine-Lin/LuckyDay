/**
 * 数据层行类型与写入类型（lib/db/types.ts）
 * 对齐《数据库设计文档》第 4 节 9 张表字段（字段名与表结构严格一致，snake_case）。
 *
 * JSON 字段（flip_results / moving_lines / calculation_snapshot / rule_result /
 * evidence_snapshot / ai_explanation / result_json）在库中以 TEXT 存储，
 * 序列化 / 反序列化由调用方（服务层）负责，数据层仅做原样持久化（§1.5）。
 */

/** 枚举值（对齐《数据库设计文档》§6.5） */
export type Gender = "MALE" | "FEMALE" | "UNKNOWN";
export type BirthTimeMode = "PRECISE" | "FUZZY";
export type SessionType = "DAILY" | "DIVINATION";
export type CoinMode = "MANUAL" | "RANDOM";
export type SessionStatus = "DRAFT" | "CONFIRMED";
export type ReportStatus = "GENERATING" | "SUCCESS" | "DEGRADED";
export type ReportType = "DAILY" | "DIVINATION";
export type RequestStatus = "PENDING" | "SUCCESS" | "FAILED";
export type KnowledgeDomain = "LIUYAO" | "HUANGLI" | "BAZI";
export type ApprovalStatus = "PENDING" | "APPROVED";
export type VersionType =
  | "CALENDAR_ALGO"
  | "BAZI_ALGO"
  | "LIUYAO_ALGO"
  | "RULE_LIB"
  | "KNOWLEDGE_LIB"
  | "PROMPT";

/** 布尔标志列（§4.3/§4.4/§4.5：0=否，1=是） */
export type Flag = 0 | 1;

/** user_profiles 用户档案表（§4.1） */
export interface UserProfileRow {
  id: number;
  birth_date: string | null;
  birth_time: string | null;
  birth_time_mode: BirthTimeMode | null;
  birth_hour_branch: string | null;
  birth_place: string | null;
  birth_longitude: number | null;
  birth_latitude: number | null;
  solar_time: string | null;
  timezone: string | null;
  gender: Gender | null;
  current_version: number;
  created_at: string;
  updated_at: string;
}

/** profile_versions 出生档案版本表（§4.2） */
export interface ProfileVersionRow {
  id: number;
  user_id: number;
  version_no: number;
  birth_date: string | null;
  birth_time: string | null;
  birth_time_mode: BirthTimeMode | null;
  birth_hour_branch: string | null;
  birth_place: string | null;
  birth_longitude: number | null;
  birth_latitude: number | null;
  solar_time: string | null;
  timezone: string | null;
  gender: Gender | null;
  change_reason: string | null;
  created_at: string;
}

/** daily_sessions 起卦会话表（§4.3） */
export interface DailySessionRow {
  id: number;
  user_id: number;
  fortune_date: string;
  session_type: SessionType;
  divination_topic: string | null;
  coin_mode: CoinMode;
  flip_results: string;
  original_hexagram: string | null;
  changed_hexagram: string | null;
  moving_lines: string | null;
  status: SessionStatus;
  is_official: Flag;
  created_at: string;
  confirmed_at: string | null;
}

/** daily_fortunes 每日运势报告表（§4.4） */
export interface DailyFortuneRow {
  id: number;
  user_id: number;
  fortune_date: string;
  session_id: number;
  profile_version: number;
  calculation_snapshot: string;
  rule_result: string;
  evidence_snapshot: string;
  ai_explanation: string | null;
  ai_model: string | null;
  prompt_version: string | null;
  input_fingerprint: string;
  report_status: ReportStatus;
  is_degraded: Flag;
  created_at: string;
}

/** divination_reports 专项占卜报告表（§4.5） */
export interface DivinationReportRow {
  id: number;
  user_id: number;
  session_id: number;
  divination_topic: string;
  fortune_date: string;
  profile_version: number;
  calculation_snapshot: string;
  rule_result: string;
  evidence_snapshot: string;
  ai_explanation: string | null;
  ai_model: string | null;
  prompt_version: string | null;
  input_fingerprint: string;
  report_status: ReportStatus;
  is_degraded: Flag;
  created_at: string;
}

/** ai_generation_records AI 生成记录表（§4.6） */
export interface AiGenerationRecordRow {
  id: number;
  request_id: string;
  input_fingerprint: string;
  report_type: ReportType;
  report_id: number | null;
  model_name: string | null;
  prompt_version: string | null;
  request_status: RequestStatus;
  result_json: string | null;
  error_message: string | null;
  created_at: string;
  completed_at: string | null;
}

/** rule_definitions 规则定义表（§4.7） */
export interface RuleDefinitionRow {
  id: number;
  rule_id: string;
  rule_name: string;
  domain: KnowledgeDomain;
  source_book: string | null;
  trigger_condition: string | null;
  conclusion: string | null;
  caliber_note: string | null;
  version: string;
  status: ApprovalStatus;
  created_at: string;
}

/** knowledge_entries 知识库条目表（§4.8） */
export interface KnowledgeEntryRow {
  id: number;
  knowledge_id: string;
  domain: KnowledgeDomain;
  source_book: string;
  original_text: string;
  chapter: string | null;
  edition: string | null;
  source_desc: string | null;
  plain_explanation: string;
  rule_id: string | null;
  conclusion_ref: string | null;
  status: ApprovalStatus;
  version: string;
  created_at: string;
}

/** system_versions 系统版本表（§4.9） */
export interface SystemVersionRow {
  id: number;
  version_type: VersionType;
  version_no: string;
  description: string | null;
  effective_at: string | null;
  created_at: string;
}

/* ============ 写入类型（不含自增主键与自动时间戳） ============ */

/**
 * 将可空字段转为可选：写入时可省略，仓储以 NULL 落库。
 * 通过拆分「必填键」与「可选键」两组映射再交叉，使可空键真正变为 `?:` 而非仅 `| undefined`。
 */
type OptionalKeys<T> = {
  [K in keyof T]-?: null extends T[K] ? K : never;
}[keyof T];

type NullableKeysOptional<T> = {
  [K in Exclude<keyof T, OptionalKeys<T>>]: T[K];
} & {
  [K in OptionalKeys<T>]?: T[K];
};

/** 用户档案写入：不含 id / current_version（新增时置 1，由 addProfileVersion 递增）/ 时间戳 */
export type UserProfileInput = NullableKeysOptional<
  Omit<UserProfileRow, "id" | "current_version" | "created_at" | "updated_at">
>;

/** 档案版本写入：不含 id / user_id（由 addProfileVersion 入参提供）/ version_no（仓储自动 max+1）/ created_at */
export type ProfileVersionInput = NullableKeysOptional<
  Omit<ProfileVersionRow, "id" | "user_id" | "version_no" | "created_at">
>;

/** 起卦会话写入：不含 id / confirmed_at（confirmSession 写入）/ created_at */
export type DailySessionInput = NullableKeysOptional<
  Omit<DailySessionRow, "id" | "confirmed_at" | "created_at">
>;

/** 起卦会话更新补丁 */
export type DailySessionPatch = Partial<
  Omit<DailySessionRow, "id" | "user_id" | "created_at">
>;

/** 每日运势报告写入：不含 id / created_at */
export type DailyFortuneInput = NullableKeysOptional<
  Omit<DailyFortuneRow, "id" | "created_at">
>;

/** 每日运势报告更新补丁（仅 AI 解读相关字段，供服务层在 AI 完成后落库） */
export type FortuneReportPatch = Partial<
  Pick<
    DailyFortuneRow,
    "ai_explanation" | "ai_model" | "prompt_version" | "report_status" | "is_degraded"
  >
>;

/** 专项占卜报告写入：不含 id / created_at */
export type DivinationReportInput = NullableKeysOptional<
  Omit<DivinationReportRow, "id" | "created_at">
>;

/** 专项占卜报告更新补丁（仅 AI 解读相关字段） */
export type DivinationReportPatch = Partial<
  Pick<
    DivinationReportRow,
    "ai_explanation" | "ai_model" | "prompt_version" | "report_status" | "is_degraded"
  >
>;

/** AI 生成记录写入：不含 id / request_status（默认 PENDING）/ completed_at / created_at */
export type AiGenerationRecordInput = NullableKeysOptional<
  Omit<AiGenerationRecordRow, "id" | "request_status" | "completed_at" | "created_at">
>;

/** AI 状态更新补丁（completed_at 由仓储按状态写入） */
export interface AiStatusPatch {
  request_status: RequestStatus;
  result_json?: string | null;
  error_message?: string | null;
}

/** 规则定义写入：不含 id / created_at */
export type RuleDefinitionInput = NullableKeysOptional<
  Omit<RuleDefinitionRow, "id" | "created_at">
>;

/** 知识库条目写入：不含 id / created_at */
export type KnowledgeEntryInput = NullableKeysOptional<
  Omit<KnowledgeEntryRow, "id" | "created_at">
>;

/** 系统版本写入：不含 id / created_at */
export type SystemVersionInput = NullableKeysOptional<
  Omit<SystemVersionRow, "id" | "created_at">
>;