/**
 * 数据层 8 个仓储实现（lib/db/repositories.ts）
 * 对齐《接口设计文档》§4.4 的 L16 数据层仓储接口。
 *
 * 说明：
 * - 仓储不自行开启事务；跨表/多步骤写操作（如「起卦确认 → 报告生成 → AI 记录」、
 *   档案「更新 → 新增版本」）由 DbClient.transaction() 统一包装，保证原子性（§5.5-4）。
 * - JSON 字段以字符串原样读写，序列化/反序列化由服务层负责（§1.5）。
 */

import type { BindParams, SqlValue } from "sql.js";
import type { Database } from "sql.js";
import type {
  AiGenerationRecordInput,
  AiGenerationRecordRow,
  AiStatusPatch,
  DailyFortuneInput,
  DailyFortuneRow,
  FortuneReportPatch,
  DailySessionInput,
  DailySessionPatch,
  DailySessionRow,
  DivinationReportInput,
  DivinationReportPatch,
  DivinationReportRow,
  KnowledgeDomain,
  KnowledgeEntryInput,
  KnowledgeEntryRow,
  ProfileVersionInput,
  ProfileVersionRow,
  ReportType,
  RuleDefinitionInput,
  RuleDefinitionRow,
  SystemVersionInput,
  SystemVersionRow,
  UserProfileInput,
  UserProfileRow,
} from "./types";

/** 时钟注入，便于测试（默认 ISO 8601 UTC） */
export type Clock = () => string;
export const defaultClock: Clock = () => new Date().toISOString();

/* ============ SQL 工具函数 ============ */

/** 执行单条写语句，返回受影响行数与自增主键 */
function runWrite(db: Database, sql: string, params?: BindParams): { changes: number; lastId: number } {
  db.run(sql, params);
  const changes = db.getRowsModified();
  const res = db.exec("SELECT last_insert_rowid() AS id");
  const lastId = Number(res[0].values[0][0]);
  return { changes, lastId };
}

/** 查询单行（无结果返回 null） */
function queryOne<T>(db: Database, sql: string, params?: BindParams): T | null {
  const stmt = db.prepare(sql);
  try {
    if (params !== undefined) stmt.bind(params);
    if (stmt.step()) return stmt.getAsObject() as unknown as T;
    return null;
  } finally {
    stmt.free();
  }
}

/** 查询多行 */
function queryAll<T>(db: Database, sql: string, params?: BindParams): T[] {
  const stmt = db.prepare(sql);
  const rows: T[] = [];
  try {
    if (params !== undefined) stmt.bind(params);
    while (stmt.step()) rows.push(stmt.getAsObject() as unknown as T);
    return rows;
  } finally {
    stmt.free();
  }
}

/** 动态构造 SET 子句（用于部分更新） */
function buildSet(patch: Record<string, unknown>): { setSql: string; params: SqlValue[] } {
  const entries = Object.entries(patch).filter(([, v]) => v !== undefined);
  const setSql = entries.map(([key]) => `${key} = ?`).join(", ");
  const params = entries.map(([, v]) => v as SqlValue);
  return { setSql, params };
}

/** 生成 IN 占位符 */
function placeholders(count: number): string {
  return new Array(count).fill("?").join(", ");
}

/* ============ 仓储接口（L16） ============ */

export interface UserRepository {
  ensureUser(userId: number): Promise<void>;
  upsertProfile(profile: UserProfileInput, userId?: number): Promise<number>;
  getProfile(userId: number): Promise<UserProfileRow | null>;
  addProfileVersion(userId: number, snapshot: ProfileVersionInput): Promise<number>;
}

export interface SessionRepository {
  createSession(session: DailySessionInput): Promise<number>;
  getById(sessionId: number): Promise<DailySessionRow | null>;
  updateSession(sessionId: number, patch: DailySessionPatch): Promise<DailySessionRow | null>;
  confirmSession(sessionId: number): Promise<DailySessionRow | null>;
  findOfficialDaily(userId: number, fortuneDate: string): Promise<DailySessionRow | null>;
  findDraftDaily(userId: number, fortuneDate: string): Promise<DailySessionRow | null>;
  deleteSession(sessionId: number): Promise<void>;
}

export interface FortuneRepository {
  insertFortune(fortune: DailyFortuneInput): Promise<number>;
  getByUserAndDate(userId: number, fortuneDate: string): Promise<DailyFortuneRow | null>;
  getByFingerprint(fingerprint: string): Promise<DailyFortuneRow | null>;
  updateFortune(fortuneId: number, patch: FortuneReportPatch): Promise<void>;
  listByUser(userId: number): Promise<DailyFortuneRow[]>;
  deleteById(fortuneId: number): Promise<void>;
}

export interface DivinationRepository {
  insertReport(report: DivinationReportInput): Promise<number>;
  getById(reportId: number): Promise<DivinationReportRow | null>;
  listByUser(userId: number): Promise<DivinationReportRow[]>;
  getByFingerprint(fingerprint: string): Promise<DivinationReportRow | null>;
  updateReport(reportId: number, patch: DivinationReportPatch): Promise<void>;
}

export interface AiRepository {
  createRecord(record: AiGenerationRecordInput): Promise<number>;
  getByRequestId(requestId: string): Promise<AiGenerationRecordRow | null>;
  getSuccessByFingerprint(fingerprint: string): Promise<AiGenerationRecordRow | null>;
  updateStatus(recordId: number, patch: AiStatusPatch): Promise<void>;
  deleteByReport(reportType: ReportType, reportId: number): Promise<void>;
}

export interface KnowledgeRepository {
  queryById(knowledgeId: string): Promise<KnowledgeEntryRow | null>;
  queryByRuleIds(ruleIds: string[]): Promise<KnowledgeEntryRow[]>;
  queryByDomain(domain: KnowledgeDomain): Promise<KnowledgeEntryRow[]>;
  queryByChapter(sourceBook: string, chapter?: string): Promise<KnowledgeEntryRow[]>;
}

export interface RuleRepository {
  getByRuleId(ruleId: string): Promise<RuleDefinitionRow | null>;
  listByDomain(domain: KnowledgeDomain): Promise<RuleDefinitionRow[]>;
}

export interface VersionRepository {
  getVersions(): Promise<SystemVersionRow[]>;
  upsertVersion(version: SystemVersionInput): Promise<void>;
}

/**
 * 档案是否满足「生成运势」的最低要求（必填项：出生日期 + 出生时间 + 性别 + 出生地）。
 * 出生时间支持精确时分（birth_time）或模糊时辰区间（birth_hour_branch，FUZZY 模式）。
 * 起卦/生成报告前必须满足；出生日期缺失时不进行八字计算（FR-104），
 * 因此不完整档案一律拒绝生成报告（用户需求：先完善档案再生成运势）。
 */
export function isProfileComplete(row: UserProfileRow | null | undefined): boolean {
  if (!row) return false;
  // 必填：出生日期 + 出生地 + 性别（用户最新口径）
  if (!row.birth_date || !row.birth_place || !row.gender) return false;
  // 出生时间：精确模式需 birth_time；模糊模式需 birth_hour_branch
  const mode = row.birth_time_mode ?? "PRECISE";
  if (mode === "FUZZY") return !!row.birth_hour_branch;
  return !!row.birth_time;
}

/* ============ 仓储实现 ============ */

export class UserRepositoryImpl implements UserRepository {
  constructor(private db: Database, private clock: Clock = defaultClock) {}

  async ensureUser(userId: number): Promise<void> {
    const existing = queryOne<{ id: number }>(
      this.db,
      `SELECT id FROM user_profiles WHERE id = ?`,
      [userId],
    );
    if (existing) return;
    const now = this.clock();
    runWrite(
      this.db,
      `INSERT INTO user_profiles (id, birth_date, birth_time, birth_place, timezone, gender, current_version, created_at, updated_at)
       VALUES (?, NULL, NULL, NULL, NULL, NULL, 1, ?, ?)`,
      [userId, now, now],
    );
  }

  async upsertProfile(profile: UserProfileInput, userId?: number): Promise<number> {
    const now = this.clock();
    let id: number;

    if (userId !== undefined) {
      // 已存在 → 仅更新档案基础字段；新版本由 addProfileVersion 显式创建（FR-105）
      const res = runWrite(
        this.db,
        `UPDATE user_profiles
           SET birth_date = ?, birth_time = ?, birth_time_mode = ?, birth_hour_branch = ?,
               birth_place = ?, birth_longitude = ?, birth_latitude = ?, solar_time = ?,
               timezone = ?, gender = ?, updated_at = ?
         WHERE id = ?`,
        [
          profile.birth_date ?? null,
          profile.birth_time ?? null,
          profile.birth_time_mode ?? null,
          profile.birth_hour_branch ?? null,
          profile.birth_place ?? null,
          profile.birth_longitude ?? null,
          profile.birth_latitude ?? null,
          profile.solar_time ?? null,
          profile.timezone ?? null,
          profile.gender ?? null,
          now,
          userId,
        ],
      );
      if (res.changes > 0) return userId;

      runWrite(
        this.db,
        `INSERT INTO user_profiles (id, birth_date, birth_time, birth_time_mode, birth_hour_branch,
           birth_place, birth_longitude, birth_latitude, solar_time, timezone, gender,
           current_version, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
        [
          userId,
          profile.birth_date ?? null,
          profile.birth_time ?? null,
          profile.birth_time_mode ?? null,
          profile.birth_hour_branch ?? null,
          profile.birth_place ?? null,
          profile.birth_longitude ?? null,
          profile.birth_latitude ?? null,
          profile.solar_time ?? null,
          profile.timezone ?? null,
          profile.gender ?? null,
          now,
          now,
        ],
      );
      id = userId;
    } else {
      const res = runWrite(
        this.db,
        `INSERT INTO user_profiles (birth_date, birth_time, birth_time_mode, birth_hour_branch,
           birth_place, birth_longitude, birth_latitude, solar_time, timezone, gender,
           current_version, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
        [
          profile.birth_date ?? null,
          profile.birth_time ?? null,
          profile.birth_time_mode ?? null,
          profile.birth_hour_branch ?? null,
          profile.birth_place ?? null,
          profile.birth_longitude ?? null,
          profile.birth_latitude ?? null,
          profile.solar_time ?? null,
          profile.timezone ?? null,
          profile.gender ?? null,
          now,
          now,
        ],
      );
      id = res.lastId;
    }

    // 新建时同步落首个档案版本 version_no=1，保证 current_version 始终指向真实版本快照
    runWrite(
      this.db,
      `INSERT INTO profile_versions (user_id, version_no, birth_date, birth_time, birth_time_mode,
         birth_hour_branch, birth_place, birth_longitude, birth_latitude, solar_time,
         timezone, gender, change_reason, created_at)
       VALUES (?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)`,
      [
        id,
        profile.birth_date ?? null,
        profile.birth_time ?? null,
        profile.birth_time_mode ?? null,
        profile.birth_hour_branch ?? null,
        profile.birth_place ?? null,
        profile.birth_longitude ?? null,
        profile.birth_latitude ?? null,
        profile.solar_time ?? null,
        profile.timezone ?? null,
        profile.gender ?? null,
        now,
      ],
    );
    return id;
  }

  async getProfile(userId: number): Promise<UserProfileRow | null> {
    return queryOne<UserProfileRow>(this.db, `SELECT * FROM user_profiles WHERE id = ?`, [userId]);
  }

  async addProfileVersion(userId: number, snapshot: ProfileVersionInput): Promise<number> {
    const now = this.clock();
    const current = queryOne<{ v: number }>(
      this.db,
      `SELECT COALESCE(MAX(version_no), 0) AS v FROM profile_versions WHERE user_id = ?`,
      [userId],
    );
    const versionNo = (current?.v ?? 0) + 1;

    runWrite(
      this.db,
      `INSERT INTO profile_versions (user_id, version_no, birth_date, birth_time, birth_time_mode,
         birth_hour_branch, birth_place, birth_longitude, birth_latitude, solar_time,
         timezone, gender, change_reason, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        userId,
        versionNo,
        snapshot.birth_date ?? null,
        snapshot.birth_time ?? null,
        snapshot.birth_time_mode ?? null,
        snapshot.birth_hour_branch ?? null,
        snapshot.birth_place ?? null,
        snapshot.birth_longitude ?? null,
        snapshot.birth_latitude ?? null,
        snapshot.solar_time ?? null,
        snapshot.timezone ?? null,
        snapshot.gender ?? null,
        snapshot.change_reason ?? null,
        now,
      ],
    );
    runWrite(this.db, `UPDATE user_profiles SET current_version = ?, updated_at = ? WHERE id = ?`, [
      versionNo,
      now,
      userId,
    ]);
    return versionNo;
  }
}

export class SessionRepositoryImpl implements SessionRepository {
  constructor(private db: Database, private clock: Clock = defaultClock) {}

  async createSession(session: DailySessionInput): Promise<number> {
    const now = this.clock();
    const confirmedAt = session.status === "CONFIRMED" ? now : null;
    const res = runWrite(
      this.db,
      `INSERT INTO daily_sessions (user_id, fortune_date, session_type, divination_topic, coin_mode, flip_results, original_hexagram, changed_hexagram, moving_lines, status, is_official, created_at, confirmed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        session.user_id,
        session.fortune_date,
        session.session_type,
        session.divination_topic ?? null,
        session.coin_mode,
        session.flip_results,
        session.original_hexagram ?? null,
        session.changed_hexagram ?? null,
        session.moving_lines ?? null,
        session.status,
        session.is_official,
        now,
        confirmedAt,
      ],
    );
    return res.lastId;
  }

  async getById(sessionId: number): Promise<DailySessionRow | null> {
    return queryOne<DailySessionRow>(this.db, `SELECT * FROM daily_sessions WHERE id = ?`, [sessionId]);
  }

  async updateSession(sessionId: number, patch: DailySessionPatch): Promise<DailySessionRow | null> {
    const { setSql, params } = buildSet(patch as unknown as Record<string, unknown>);
    if (setSql.length === 0) return this.getById(sessionId);
    runWrite(this.db, `UPDATE daily_sessions SET ${setSql} WHERE id = ?`, [...params, sessionId]);
    return this.getById(sessionId);
  }

  async confirmSession(sessionId: number): Promise<DailySessionRow | null> {
    runWrite(this.db, `UPDATE daily_sessions SET status = 'CONFIRMED', confirmed_at = ? WHERE id = ?`, [
      this.clock(),
      sessionId,
    ]);
    return this.getById(sessionId);
  }

  async findOfficialDaily(userId: number, fortuneDate: string): Promise<DailySessionRow | null> {
    return queryOne<DailySessionRow>(
      this.db,
      `SELECT * FROM daily_sessions
        WHERE user_id = ? AND fortune_date = ? AND session_type = 'DAILY' AND is_official = 1
        ORDER BY id DESC
        LIMIT 1`,
      [userId, fortuneDate],
    );
  }

  async findDraftDaily(userId: number, fortuneDate: string): Promise<DailySessionRow | null> {
    return queryOne<DailySessionRow>(
      this.db,
      `SELECT * FROM daily_sessions
        WHERE user_id = ? AND fortune_date = ? AND session_type = 'DAILY' AND status = 'DRAFT'
        ORDER BY id DESC
        LIMIT 1`,
      [userId, fortuneDate],
    );
  }

  async deleteSession(sessionId: number): Promise<void> {
    runWrite(this.db, `DELETE FROM daily_sessions WHERE id = ?`, [sessionId]);
  }
}

export class FortuneRepositoryImpl implements FortuneRepository {
  constructor(private db: Database, private clock: Clock = defaultClock) {}

  async insertFortune(fortune: DailyFortuneInput): Promise<number> {
    const res = runWrite(
      this.db,
      `INSERT INTO daily_fortunes (user_id, fortune_date, session_id, profile_version, calculation_snapshot, rule_result, evidence_snapshot, ai_explanation, ai_model, prompt_version, input_fingerprint, report_status, is_degraded, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        fortune.user_id,
        fortune.fortune_date,
        fortune.session_id,
        fortune.profile_version,
        fortune.calculation_snapshot,
        fortune.rule_result,
        fortune.evidence_snapshot,
        fortune.ai_explanation ?? null,
        fortune.ai_model ?? null,
        fortune.prompt_version ?? null,
        fortune.input_fingerprint,
        fortune.report_status,
        fortune.is_degraded,
        this.clock(),
      ],
    );
    return res.lastId;
  }

  async getByUserAndDate(userId: number, fortuneDate: string): Promise<DailyFortuneRow | null> {
    return queryOne<DailyFortuneRow>(
      this.db,
      `SELECT * FROM daily_fortunes WHERE user_id = ? AND fortune_date = ?`,
      [userId, fortuneDate],
    );
  }

  async getByFingerprint(fingerprint: string): Promise<DailyFortuneRow | null> {
    return queryOne<DailyFortuneRow>(
      this.db,
      `SELECT * FROM daily_fortunes WHERE input_fingerprint = ?`,
      [fingerprint],
    );
  }

  async updateFortune(fortuneId: number, patch: FortuneReportPatch): Promise<void> {
    const { setSql, params } = buildSet(patch as unknown as Record<string, unknown>);
    if (setSql.length === 0) return;
    this.db.run(`UPDATE daily_fortunes SET ${setSql} WHERE id = ?`, [
      ...params,
      fortuneId,
    ]);
  }

  async listByUser(userId: number): Promise<DailyFortuneRow[]> {
    return queryAll<DailyFortuneRow>(
      this.db,
      `SELECT * FROM daily_fortunes WHERE user_id = ? ORDER BY fortune_date DESC, id DESC`,
      [userId],
    );
  }

  async deleteById(fortuneId: number): Promise<void> {
    runWrite(this.db, `DELETE FROM daily_fortunes WHERE id = ?`, [fortuneId]);
  }
}

export class DivinationRepositoryImpl implements DivinationRepository {
  constructor(private db: Database, private clock: Clock = defaultClock) {}

  async insertReport(report: DivinationReportInput): Promise<number> {
    const res = runWrite(
      this.db,
      `INSERT INTO divination_reports (user_id, session_id, divination_topic, fortune_date, profile_version, calculation_snapshot, rule_result, evidence_snapshot, ai_explanation, ai_model, prompt_version, input_fingerprint, report_status, is_degraded, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        report.user_id,
        report.session_id,
        report.divination_topic,
        report.fortune_date,
        report.profile_version,
        report.calculation_snapshot,
        report.rule_result,
        report.evidence_snapshot,
        report.ai_explanation ?? null,
        report.ai_model ?? null,
        report.prompt_version ?? null,
        report.input_fingerprint,
        report.report_status,
        report.is_degraded,
        this.clock(),
      ],
    );
    return res.lastId;
  }

  async getById(reportId: number): Promise<DivinationReportRow | null> {
    return queryOne<DivinationReportRow>(
      this.db,
      `SELECT * FROM divination_reports WHERE id = ?`,
      [reportId],
    );
  }

  async listByUser(userId: number): Promise<DivinationReportRow[]> {
    return queryAll<DivinationReportRow>(
      this.db,
      `SELECT * FROM divination_reports WHERE user_id = ? ORDER BY created_at DESC, id DESC`,
      [userId],
    );
  }

  async getByFingerprint(fingerprint: string): Promise<DivinationReportRow | null> {
    return queryOne<DivinationReportRow>(
      this.db,
      `SELECT * FROM divination_reports WHERE input_fingerprint = ?`,
      [fingerprint],
    );
  }

  async updateReport(reportId: number, patch: DivinationReportPatch): Promise<void> {
    const { setSql, params } = buildSet(patch as unknown as Record<string, unknown>);
    if (setSql.length === 0) return;
    this.db.run(`UPDATE divination_reports SET ${setSql} WHERE id = ?`, [
      ...params,
      reportId,
    ]);
  }
}

export class AiRepositoryImpl implements AiRepository {
  constructor(private db: Database, private clock: Clock = defaultClock) {}

  async createRecord(record: AiGenerationRecordInput): Promise<number> {
    const res = runWrite(
      this.db,
      `INSERT INTO ai_generation_records (request_id, input_fingerprint, report_type, report_id, model_name, prompt_version, request_status, result_json, error_message, created_at, completed_at)
       VALUES (?, ?, ?, ?, ?, ?, 'PENDING', ?, ?, ?, NULL)`,
      [
        record.request_id,
        record.input_fingerprint,
        record.report_type,
        record.report_id ?? null,
        record.model_name ?? null,
        record.prompt_version ?? null,
        record.result_json ?? null,
        record.error_message ?? null,
        this.clock(),
      ],
    );
    return res.lastId;
  }

  async getByRequestId(requestId: string): Promise<AiGenerationRecordRow | null> {
    return queryOne<AiGenerationRecordRow>(
      this.db,
      `SELECT * FROM ai_generation_records WHERE request_id = ?`,
      [requestId],
    );
  }

  async getSuccessByFingerprint(fingerprint: string): Promise<AiGenerationRecordRow | null> {
    return queryOne<AiGenerationRecordRow>(
      this.db,
      `SELECT * FROM ai_generation_records
        WHERE input_fingerprint = ? AND request_status = 'SUCCESS'
        ORDER BY id DESC
        LIMIT 1`,
      [fingerprint],
    );
  }

  async updateStatus(recordId: number, patch: AiStatusPatch): Promise<void> {
    const patchObj: Record<string, unknown> = { request_status: patch.request_status };
    if (patch.result_json !== undefined) patchObj.result_json = patch.result_json;
    if (patch.error_message !== undefined) patchObj.error_message = patch.error_message;
    patchObj.completed_at = patch.request_status === "PENDING" ? null : this.clock();

    const { setSql, params } = buildSet(patchObj);
    runWrite(this.db, `UPDATE ai_generation_records SET ${setSql} WHERE id = ?`, [...params, recordId]);
  }

  async deleteByReport(reportType: ReportType, reportId: number): Promise<void> {
    runWrite(this.db, `DELETE FROM ai_generation_records WHERE report_type = ? AND report_id = ?`, [
      reportType,
      reportId,
    ]);
  }
}

export class KnowledgeRepositoryImpl implements KnowledgeRepository {
  constructor(private db: Database, private clock: Clock = defaultClock) {}

  async queryById(knowledgeId: string): Promise<KnowledgeEntryRow | null> {
    return queryOne<KnowledgeEntryRow>(
      this.db,
      `SELECT * FROM knowledge_entries WHERE knowledge_id = ?`,
      [knowledgeId],
    );
  }

  async queryByRuleIds(ruleIds: string[]): Promise<KnowledgeEntryRow[]> {
    if (ruleIds.length === 0) return [];
    return queryAll<KnowledgeEntryRow>(
      this.db,
      `SELECT * FROM knowledge_entries WHERE rule_id IN (${placeholders(ruleIds.length)}) ORDER BY id`,
      ruleIds,
    );
  }

  async queryByDomain(domain: KnowledgeDomain): Promise<KnowledgeEntryRow[]> {
    return queryAll<KnowledgeEntryRow>(
      this.db,
      `SELECT * FROM knowledge_entries WHERE domain = ? ORDER BY id`,
      [domain],
    );
  }

  async queryByChapter(sourceBook: string, chapter?: string): Promise<KnowledgeEntryRow[]> {
    if (chapter !== undefined) {
      return queryAll<KnowledgeEntryRow>(
        this.db,
        `SELECT * FROM knowledge_entries WHERE source_book = ? AND chapter = ? ORDER BY id`,
        [sourceBook, chapter],
      );
    }
    return queryAll<KnowledgeEntryRow>(
      this.db,
      `SELECT * FROM knowledge_entries WHERE source_book = ? ORDER BY id`,
      [sourceBook],
    );
  }
}

export class RuleRepositoryImpl implements RuleRepository {
  constructor(private db: Database, private clock: Clock = defaultClock) {}

  async getByRuleId(ruleId: string): Promise<RuleDefinitionRow | null> {
    return queryOne<RuleDefinitionRow>(
      this.db,
      `SELECT * FROM rule_definitions WHERE rule_id = ?`,
      [ruleId],
    );
  }

  async listByDomain(domain: KnowledgeDomain): Promise<RuleDefinitionRow[]> {
    return queryAll<RuleDefinitionRow>(
      this.db,
      `SELECT * FROM rule_definitions WHERE domain = ? ORDER BY id`,
      [domain],
    );
  }
}

export class VersionRepositoryImpl implements VersionRepository {
  constructor(private db: Database, private clock: Clock = defaultClock) {}

  async getVersions(): Promise<SystemVersionRow[]> {
    return queryAll<SystemVersionRow>(this.db, `SELECT * FROM system_versions ORDER BY id`);
  }

  async upsertVersion(version: SystemVersionInput): Promise<void> {
    runWrite(
      this.db,
      `INSERT INTO system_versions (version_type, version_no, description, effective_at, created_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(version_type, version_no)
       DO UPDATE SET description = excluded.description, effective_at = excluded.effective_at`,
      [
        version.version_type,
        version.version_no,
        version.description ?? null,
        version.effective_at ?? null,
        this.clock(),
      ],
    );
  }
}