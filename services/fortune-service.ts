/**
 * 运势生成编排（应用层，L1~L5，对齐《接口设计文档》§4.2.1）
 * 当天第一卦锁定为每日运势报告（FR-201~FR-204、FR-208）。
 * 确认流程「会话确认 → 报告生成 → AI 记录」在同一事务内原子完成（数据库设计文档 §5.5-4）。
 */
import { getDbClient, isProfileComplete } from "@/lib/db";
import type { DailyFortuneRow, DailySessionPatch, DailySessionRow } from "@/lib/db";
import { calcLiuyao, type CoinFlip } from "@/domain/liuyao";
import {
  computeReading,
  deriveRequestId,
  toExplainInput,
  serializeCalculation,
  serializeRuleResult,
  serializeEvidence,
  deserializeCalculation,
  deserializeRuleResult,
  deserializeEvidence,
  deserializeFlips,
} from "./calculation";
import { explain, deserializeAiExplanation } from "./ai-service";
import type { DailyFortune, DailySession, StartSessionInput } from "./types";

// 向后兼容：对外透传共享视图类型与数据层枚举
export type { DailySession, StartSessionInput } from "./types";
export type { SessionType, CoinMode, SessionStatus } from "@/lib/db";

/** 判断是否唯一约束冲突（并发下另一请求已生成报告，FR-609） */
function isUniqueViolation(err: unknown): boolean {
  return err instanceof Error && err.message.includes("UNIQUE constraint failed");
}

/** 反序列化动爻（容错） */
function parseMovingLines(json: string | null): number[] | undefined {
  if (!json) return undefined;
  try {
    const parsed = JSON.parse(json) as number[];
    return Array.isArray(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

/** 数据层行 → 起卦会话视图 */
function toDailySession(row: DailySessionRow): DailySession {
  return {
    id: row.id,
    userId: row.user_id,
    fortuneDate: row.fortune_date,
    sessionType: row.session_type,
    divinationTopic: row.divination_topic ?? undefined,
    coinMode: row.coin_mode,
    flipResults: deserializeFlips(row.flip_results),
    originalHexagram: row.original_hexagram ?? undefined,
    changedHexagram: row.changed_hexagram ?? undefined,
    movingLines: parseMovingLines(row.moving_lines),
    status: row.status,
    isOfficial: row.is_official === 1,
    createdAt: row.created_at,
    confirmedAt: row.confirmed_at ?? undefined,
  };
}

/** 数据层行 → 每日运势报告视图 */
function toDailyFortune(row: DailyFortuneRow): DailyFortune {
  return {
    id: row.id,
    userId: row.user_id,
    fortuneDate: row.fortune_date,
    sessionId: row.session_id,
    profileVersion: row.profile_version,
    calculationSnapshot: deserializeCalculation(row.calculation_snapshot),
    ruleResult: deserializeRuleResult(row.rule_result),
    evidence: deserializeEvidence(row.evidence_snapshot),
    aiExplanation: row.ai_explanation ? deserializeAiExplanation(row.ai_explanation) : null,
    aiModel: row.ai_model,
    promptVersion: row.prompt_version,
    inputFingerprint: row.input_fingerprint,
    reportStatus: row.report_status,
    isDegraded: row.is_degraded === 1,
    createdAt: row.created_at,
  };
}

/**
 * L1 检查当天是否已存在每日运势报告（FR-201/FR-202）
 */
export async function checkTodayFortune(
  userId: number,
  fortuneDate: string,
): Promise<DailyFortune | null> {
  const client = await getDbClient();
  const row = await client.repositories.fortune.getByUserAndDate(userId, fortuneDate);
  return row ? toDailyFortune(row) : null;
}

/**
 * 作废当天已生成的每日运势报告（档案修改后重置当日报告，允许以新档案重新起卦）。
 * 仅删除「当天」报告及其官方会话与 AI 记录；过去日期的历史报告保持不可变（FR-105/FR-707）。
 * 删除顺序：先 AI 记录 → 再报告 → 最后会话，规避 RESTRICT 外键。
 */
export async function resetDailyFortune(
  userId: number,
  fortuneDate: string,
): Promise<boolean> {
  const client = await getDbClient();
  const fortune = await client.repositories.fortune.getByUserAndDate(userId, fortuneDate);
  if (!fortune) return false;

  await client.transaction(async () => {
    await client.repositories.ai.deleteByReport("DAILY", fortune.id);
    await client.repositories.fortune.deleteById(fortune.id);
    await client.repositories.session.deleteSession(fortune.session_id);
  });
  return true;
}

/**
 * L2 创建起卦会话（FR-202/FR-301）
 * 已存在当天正式报告时拒绝创建 DAILY（FR-204）；
 * 存在未完成 DAILY 草稿时复用而非新建（FR-208）。
 */
export async function startSession(
  input: StartSessionInput,
): Promise<DailySession> {
  if (input.sessionType === "DIVINATION" && !input.divinationTopic?.trim()) {
    throw new Error("专项占卜需填写事项");
  }

  const client = await getDbClient();
  // 确保本地用户记录存在，避免外键约束失败（子表引用 user_profiles.id）
  await client.repositories.user.ensureUser(input.userId);

  // 生成运势前必须完善个人档案（必填项：出生日期 + 出生时间 + 出生地 + 性别）
  const profile = await client.repositories.user.getProfile(input.userId);
  if (!isProfileComplete(profile)) {
    throw new Error("请先完善个人档案（出生日期、出生时间、出生地、性别）后再起卦");
  }

  const sessionRepo = client.repositories.session;

  if (input.sessionType === "DAILY") {
    // 已存在当天正式报告 → 拒绝重新起卦（FR-204）
    const existing = await client.repositories.fortune.getByUserAndDate(input.userId, input.fortuneDate);
    if (existing) {
      throw new Error("当天已生成每日运势报告，无法重新起卦");
    }
    // 未完成草稿 → 复用（FR-208）
    const draft = await sessionRepo.findDraftDaily(input.userId, input.fortuneDate);
    if (draft) return toDailySession(draft);
  }

  const sessionId = await sessionRepo.createSession({
    user_id: input.userId,
    fortune_date: input.fortuneDate,
    session_type: input.sessionType,
    divination_topic: input.divinationTopic ?? null,
    coin_mode: input.coinMode,
    flip_results: "[]",
    status: "DRAFT",
    is_official: 0,
  });

  const row = await sessionRepo.getById(sessionId);
  if (!row) throw new Error("会话创建失败");
  return toDailySession(row);
}

/**
 * L3 记录一次投币结果（FR-203/FR-207/FR-208）
 * 同一次投币（相同 index）覆盖（FR-207 支持重新投币）；满六次时即时计算卦象供预览。
 */
export async function recordFlip(
  sessionId: number,
  flip: CoinFlip,
): Promise<DailySession> {
  if (flip.index < 1 || flip.index > 6) {
    throw new Error("投币序号须为 1~6（自下而上）");
  }

  const client = await getDbClient();
  const sessionRepo = client.repositories.session;
  const session = await sessionRepo.getById(sessionId);
  if (!session) throw new Error("会话不存在");
  if (session.status !== "DRAFT") throw new Error("会话已确认锁定，无法继续投币");

  const flips = deserializeFlips(session.flip_results);
  const existingIndex = flips.findIndex((f) => f.index === flip.index);
  if (existingIndex >= 0) flips[existingIndex] = flip;
  else flips.push(flip);
  flips.sort((a, b) => a.index - b.index);
  if (flips.length > 6) throw new Error("投币次数不能超过六次");

  const patch: DailySessionPatch = {
    flip_results: JSON.stringify(flips),
  };
  if (flips.length === 6) {
    const liuyao = calcLiuyao(flips);
    patch.original_hexagram = liuyao.original;
    patch.changed_hexagram = liuyao.changing;
    patch.moving_lines = JSON.stringify(liuyao.movingLines);
  }

  const updated = await sessionRepo.updateSession(sessionId, patch);
  if (!updated) throw new Error("会话更新失败");
  return toDailySession(updated);
}

/**
 * L4 确认卦象并锁定（FR-203/FR-204）
 * DAILY 会话标记 is_official=1 并生成每日报告；
 * 「会话确认 → 报告生成 → AI 记录」同一事务，AI 调用在事务外异步降级（FR-605~FR-612）。
 */
export async function confirmHexagram(
  sessionId: number,
): Promise<DailyFortune> {
  const client = await getDbClient();
  const sessionRepo = client.repositories.session;
  const fortuneRepo = client.repositories.fortune;
  const aiRepo = client.repositories.ai;

  const session = await sessionRepo.getById(sessionId);
  if (!session) throw new Error("会话不存在");
  if (session.session_type !== "DAILY") {
    throw new Error("专项占卜会话请使用 generateDivinationReport");
  }

  const flips = deserializeFlips(session.flip_results);
  if (flips.length !== 6) throw new Error("需完成六次投币才能确认卦象");

  // 已存在当天报告 → 直接返回（FR-206 幂等）
  const already = await fortuneRepo.getByUserAndDate(session.user_id, session.fortune_date);
  if (already) return toDailyFortune(already);

  const profile = await client.repositories.user.getProfile(session.user_id);
  const reading = await computeReading({
    userId: session.user_id,
    fortuneDate: session.fortune_date,
    flips,
    profile,
  });
  const requestId = await deriveRequestId(reading.inputFingerprint, "DAILY");

  // 事务：确认会话 + 标记官方 + 生成报告（GENERATING）+ AI 记录（PENDING）
  let reportId = 0;
  try {
    reportId = await client.transaction(async () => {
      await sessionRepo.confirmSession(sessionId);
      await sessionRepo.updateSession(sessionId, { is_official: 1 });
      const id = await fortuneRepo.insertFortune({
        user_id: session.user_id,
        fortune_date: session.fortune_date,
        session_id: sessionId,
        profile_version: reading.profileVersion,
        calculation_snapshot: serializeCalculation(reading.calculationSnapshot),
        rule_result: serializeRuleResult(reading.ruleResult),
        evidence_snapshot: serializeEvidence(reading.evidence),
        ai_explanation: null,
        ai_model: null,
        prompt_version: null,
        input_fingerprint: reading.inputFingerprint,
        report_status: "GENERATING",
        is_degraded: 0,
      });
      await aiRepo.createRecord({
        request_id: requestId,
        input_fingerprint: reading.inputFingerprint,
        report_type: "DAILY",
        report_id: id,
        model_name: null,
        prompt_version: reading.versions.prompt,
      });
      return id;
    });
  } catch (err) {
    // 并发下唯一约束冲突（FR-609）：另一请求已生成报告 → 读取已有报告
    if (isUniqueViolation(err)) {
      const dup = await fortuneRepo.getByUserAndDate(session.user_id, session.fortune_date);
      if (dup) return toDailyFortune(dup);
    }
    throw err;
  }

  // AI 解读（含缓存/幂等/降级，FR-605~FR-612、FR-801~FR-803），事务外执行
  const aiExp = await explain(
    toExplainInput({
      userId: session.user_id,
      reportType: "DAILY",
      fortuneDate: session.fortune_date,
      flips,
      reading,
      requestId,
      reportId,
    }),
  );

  await fortuneRepo.updateFortune(reportId, {
    ai_explanation: JSON.stringify(aiExp),
    ai_model: aiExp.modelName ?? null,
    prompt_version: aiExp.promptVersion,
    report_status: aiExp.degraded ? "DEGRADED" : "SUCCESS",
    is_degraded: aiExp.degraded ? 1 : 0,
  });

  const row = await fortuneRepo.getByUserAndDate(session.user_id, session.fortune_date);
  if (!row) throw new Error("报告生成失败");
  return toDailyFortune(row);
}

/**
 * L5 读取当天每日运势报告（FR-204/FR-206）
 */
export async function getDailyFortune(
  userId: number,
  fortuneDate: string,
): Promise<DailyFortune | null> {
  const client = await getDbClient();
  const row = await client.repositories.fortune.getByUserAndDate(userId, fortuneDate);
  return row ? toDailyFortune(row) : null;
}

/**
 * 查询每日运势历史（历史记录页，FR-706/FR-707）
 * 返回不可变历史快照，按运势日期倒序。
 */
export async function listDailyFortunes(userId: number): Promise<DailyFortune[]> {
  const client = await getDbClient();
  const rows = await client.repositories.fortune.listByUser(userId);
  return rows.map(toDailyFortune);
}