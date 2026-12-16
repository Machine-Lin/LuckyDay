/**
 * 数据层 DDL 与种子数据（lib/db/schema.ts）
 * 严格对齐《数据库设计文档》第 4 节（数据字典）与第 5 节（索引与约束设计）。
 *
 * 约束要点（§5.1/§5.3/§5.4）：
 * - 唯一约束：daily_fortunes(user_id, fortune_date)、profile_versions(user_id, version_no)、
 *   ai_generation_records(request_id)、knowledge_entries(knowledge_id)、rule_definitions(rule_id)、
 *   system_versions(version_type, version_no)；
 * - 部分唯一索引：daily_sessions（DAILY+CONFIRMED+is_official=1）、
 *   ai_generation_records（input_fingerprint WHERE SUCCESS）；
 * - 检查约束：见 §5.4（枚举值）；
 * - 外键：除 knowledge_entries.rule_id 为 ON DELETE SET NULL 外，其余均为 ON DELETE RESTRICT（历史不可变）。
 */

import type { Database } from "sql.js";

import { VERSIONS, VERSION_TYPE, type VersionType } from "../version";
import type { SystemVersionInput } from "./types";

/**
 * 9 张表 DDL + 索引 + 外键 + 部分唯一索引。
 * 时间字段 DEFAULT 统一采用 ISO 8601 UTC 字符串（§1.5），仓储层通过时钟注入显式写入。
 */
export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS user_profiles (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  birth_date        TEXT,
  birth_time        TEXT,
  birth_time_mode   TEXT,
  birth_hour_branch TEXT,
  birth_place       TEXT,
  birth_longitude   REAL,
  birth_latitude    REAL,
  solar_time        TEXT,
  timezone          TEXT,
  gender            TEXT,
  current_version   INTEGER NOT NULL DEFAULT 1,
  created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS profile_versions (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id           INTEGER NOT NULL,
  version_no        INTEGER NOT NULL,
  birth_date        TEXT,
  birth_time        TEXT,
  birth_time_mode   TEXT,
  birth_hour_branch TEXT,
  birth_place       TEXT,
  birth_longitude   REAL,
  birth_latitude    REAL,
  solar_time        TEXT,
  timezone          TEXT,
  gender            TEXT,
  change_reason     TEXT,
  created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CONSTRAINT fk_profile_versions_user
    FOREIGN KEY (user_id) REFERENCES user_profiles(id) ON DELETE RESTRICT,
  CONSTRAINT uq_profile_versions_user_no UNIQUE (user_id, version_no)
);

CREATE TABLE IF NOT EXISTS daily_sessions (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id           INTEGER NOT NULL,
  fortune_date      TEXT NOT NULL,
  session_type      TEXT NOT NULL,
  divination_topic  TEXT,
  coin_mode         TEXT NOT NULL,
  flip_results      TEXT NOT NULL,
  original_hexagram TEXT,
  changed_hexagram  TEXT,
  moving_lines      TEXT,
  status            TEXT NOT NULL DEFAULT 'DRAFT',
  is_official       INTEGER NOT NULL DEFAULT 0,
  created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  confirmed_at      TEXT,
  CONSTRAINT fk_daily_sessions_user
    FOREIGN KEY (user_id) REFERENCES user_profiles(id) ON DELETE RESTRICT,
  CONSTRAINT ck_daily_sessions_type CHECK (session_type IN ('DAILY','DIVINATION')),
  CONSTRAINT ck_daily_sessions_coin CHECK (coin_mode IN ('MANUAL','RANDOM')),
  CONSTRAINT ck_daily_sessions_status CHECK (status IN ('DRAFT','CONFIRMED')),
  CONSTRAINT ck_daily_sessions_official CHECK (is_official IN (0,1))
);

CREATE TABLE IF NOT EXISTS daily_fortunes (
  id                   INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id              INTEGER NOT NULL,
  fortune_date         TEXT NOT NULL,
  session_id           INTEGER NOT NULL,
  profile_version      INTEGER NOT NULL,
  calculation_snapshot TEXT NOT NULL,
  rule_result          TEXT NOT NULL,
  evidence_snapshot    TEXT NOT NULL,
  ai_explanation       TEXT,
  ai_model             TEXT,
  prompt_version       TEXT,
  input_fingerprint    TEXT NOT NULL,
  report_status        TEXT NOT NULL,
  is_degraded          INTEGER NOT NULL DEFAULT 0,
  created_at           TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CONSTRAINT fk_daily_fortunes_user
    FOREIGN KEY (user_id) REFERENCES user_profiles(id) ON DELETE RESTRICT,
  CONSTRAINT fk_daily_fortunes_session
    FOREIGN KEY (session_id) REFERENCES daily_sessions(id) ON DELETE RESTRICT,
  CONSTRAINT uq_daily_fortunes_user_date UNIQUE (user_id, fortune_date),
  CONSTRAINT ck_daily_fortunes_status CHECK (report_status IN ('GENERATING','SUCCESS','DEGRADED'))
);

CREATE TABLE IF NOT EXISTS divination_reports (
  id                   INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id              INTEGER NOT NULL,
  session_id           INTEGER NOT NULL,
  divination_topic     TEXT NOT NULL,
  fortune_date         TEXT NOT NULL,
  profile_version      INTEGER NOT NULL,
  calculation_snapshot TEXT NOT NULL,
  rule_result          TEXT NOT NULL,
  evidence_snapshot    TEXT NOT NULL,
  ai_explanation       TEXT,
  ai_model             TEXT,
  prompt_version       TEXT,
  input_fingerprint    TEXT NOT NULL,
  report_status        TEXT NOT NULL,
  is_degraded          INTEGER NOT NULL DEFAULT 0,
  created_at           TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CONSTRAINT fk_divination_reports_user
    FOREIGN KEY (user_id) REFERENCES user_profiles(id) ON DELETE RESTRICT,
  CONSTRAINT fk_divination_reports_session
    FOREIGN KEY (session_id) REFERENCES daily_sessions(id) ON DELETE RESTRICT,
  CONSTRAINT ck_divination_reports_status CHECK (report_status IN ('GENERATING','SUCCESS','DEGRADED'))
);

CREATE TABLE IF NOT EXISTS ai_generation_records (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  request_id        TEXT NOT NULL,
  input_fingerprint TEXT NOT NULL,
  report_type       TEXT NOT NULL,
  report_id         INTEGER,
  model_name        TEXT,
  prompt_version    TEXT,
  request_status    TEXT NOT NULL DEFAULT 'PENDING',
  result_json       TEXT,
  error_message     TEXT,
  created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  completed_at      TEXT,
  CONSTRAINT uq_ai_records_request UNIQUE (request_id),
  CONSTRAINT ck_ai_records_status CHECK (request_status IN ('PENDING','SUCCESS','FAILED')),
  CONSTRAINT ck_ai_records_type CHECK (report_type IN ('DAILY','DIVINATION'))
);

CREATE TABLE IF NOT EXISTS rule_definitions (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  rule_id           TEXT NOT NULL,
  rule_name         TEXT NOT NULL,
  domain            TEXT NOT NULL,
  source_book       TEXT,
  trigger_condition TEXT,
  conclusion        TEXT,
  caliber_note      TEXT,
  version           TEXT NOT NULL,
  status            TEXT NOT NULL DEFAULT 'PENDING',
  created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CONSTRAINT uq_rule_definitions_rule UNIQUE (rule_id),
  CONSTRAINT ck_rule_definitions_domain CHECK (domain IN ('LIUYAO','HUANGLI','BAZI'))
);

CREATE TABLE IF NOT EXISTS knowledge_entries (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  knowledge_id      TEXT NOT NULL,
  domain            TEXT NOT NULL,
  source_book       TEXT NOT NULL,
  original_text     TEXT NOT NULL,
  chapter           TEXT,
  edition           TEXT,
  source_desc       TEXT,
  plain_explanation TEXT NOT NULL,
  rule_id           TEXT,
  conclusion_ref    TEXT,
  status            TEXT NOT NULL DEFAULT 'PENDING',
  version           TEXT NOT NULL,
  created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CONSTRAINT uq_knowledge_entries_id UNIQUE (knowledge_id),
  CONSTRAINT fk_knowledge_entries_rule
    FOREIGN KEY (rule_id) REFERENCES rule_definitions(rule_id) ON DELETE SET NULL,
  CONSTRAINT ck_knowledge_entries_domain CHECK (domain IN ('LIUYAO','HUANGLI','BAZI')),
  CONSTRAINT ck_knowledge_entries_status CHECK (status IN ('PENDING','APPROVED'))
);

CREATE TABLE IF NOT EXISTS system_versions (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  version_type TEXT NOT NULL,
  version_no   TEXT NOT NULL,
  description  TEXT,
  effective_at TEXT,
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CONSTRAINT uq_system_versions_type_no UNIQUE (version_type, version_no)
);

/* ============ 索引清单（§5.2） ============ */
CREATE INDEX IF NOT EXISTS idx_sessions_user_date ON daily_sessions(user_id, fortune_date);
CREATE INDEX IF NOT EXISTS idx_sessions_type ON daily_sessions(session_type);

CREATE UNIQUE INDEX IF NOT EXISTS idx_fortunes_fingerprint ON daily_fortunes(input_fingerprint);
CREATE INDEX IF NOT EXISTS idx_fortunes_session ON daily_fortunes(session_id);

CREATE INDEX IF NOT EXISTS idx_divination_user ON divination_reports(user_id);
CREATE INDEX IF NOT EXISTS idx_divination_session ON divination_reports(session_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_divination_fingerprint ON divination_reports(input_fingerprint);

CREATE INDEX IF NOT EXISTS idx_ai_fingerprint ON ai_generation_records(input_fingerprint);
CREATE INDEX IF NOT EXISTS idx_ai_status ON ai_generation_records(request_status);

CREATE INDEX IF NOT EXISTS idx_knowledge_rule ON knowledge_entries(rule_id);
CREATE INDEX IF NOT EXISTS idx_knowledge_domain ON knowledge_entries(domain);
CREATE INDEX IF NOT EXISTS idx_knowledge_chapter ON knowledge_entries(source_book, chapter);

CREATE INDEX IF NOT EXISTS idx_rule_domain ON rule_definitions(domain);

/* ============ 部分唯一索引（§5.1） ============ */
CREATE UNIQUE INDEX IF NOT EXISTS idx_sessions_official_daily
  ON daily_sessions(user_id, fortune_date)
  WHERE session_type = 'DAILY' AND status = 'CONFIRMED' AND is_official = 1;

CREATE UNIQUE INDEX IF NOT EXISTS idx_ai_success_fingerprint
  ON ai_generation_records(input_fingerprint)
  WHERE request_status = 'SUCCESS';
`;

/** system_versions 种子说明（§6.2） */
const VERSION_DESCRIPTIONS: Record<VersionType, string> = {
  CALENDAR_ALGO: "历法/黄历算法版本",
  BAZI_ALGO: "八字算法版本",
  LIUYAO_ALGO: "六爻算法版本",
  RULE_LIB: "规则库版本",
  KNOWLEDGE_LIB: "知识库版本",
  PROMPT: "AI 提示词版本",
};

/** system_versions 6 条种子数据，对齐 lib/version.ts 的 VERSIONS（§6.2/§6.6-1） */
export function buildSystemVersionSeed(): SystemVersionInput[] {
  return (Object.keys(VERSION_TYPE) as VersionType[]).map((versionType) => ({
    version_type: versionType,
    version_no: VERSIONS[versionType],
    description: VERSION_DESCRIPTIONS[versionType],
    effective_at: null,
  }));
}

/** 档案表新增列（真太阳时/模糊时辰口径），用于旧库升级，幂等 */
const PROFILE_MIGRATION_COLUMNS: { table: string; column: string; ddl: string }[] = [
  { table: "user_profiles", column: "birth_time_mode", ddl: "TEXT" },
  { table: "user_profiles", column: "birth_hour_branch", ddl: "TEXT" },
  { table: "user_profiles", column: "birth_longitude", ddl: "REAL" },
  { table: "user_profiles", column: "birth_latitude", ddl: "REAL" },
  { table: "user_profiles", column: "solar_time", ddl: "TEXT" },
  { table: "profile_versions", column: "birth_time_mode", ddl: "TEXT" },
  { table: "profile_versions", column: "birth_hour_branch", ddl: "TEXT" },
  { table: "profile_versions", column: "birth_longitude", ddl: "REAL" },
  { table: "profile_versions", column: "birth_latitude", ddl: "REAL" },
  { table: "profile_versions", column: "solar_time", ddl: "TEXT" },
];

/**
 * 应用结构迁移（幂等）：
 * - 为旧库补齐档案表新增列（本地 sql.js 持久化，非全新库不重跑 DDL）；
 * - 同步当前算法/规则等版本种子（旧库补充新增版本，如 BAZI_ALGO v1.1）。
 */
export function applySchemaMigrations(db: Database): void {
  for (const { table, column, ddl } of PROFILE_MIGRATION_COLUMNS) {
    const res = db.exec(`PRAGMA table_info(${table})`);
    const columns = res.length ? res[0].values.map((row) => String(row[1])) : [];
    if (!columns.includes(column)) {
      db.run(`ALTER TABLE ${table} ADD COLUMN ${column} ${ddl}`);
    }
  }

  for (const seed of buildSystemVersionSeed()) {
    db.run(
      `INSERT OR IGNORE INTO system_versions (version_type, version_no, description, effective_at)
       VALUES (?, ?, ?, ?)`,
      [seed.version_type, seed.version_no, seed.description ?? null, seed.effective_at ?? null],
    );
  }
}