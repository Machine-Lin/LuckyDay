/**
 * 专项占卜编排（应用层，L6~L8，对齐《接口设计文档》§4.2.2）
 * 专项占卜不限制次数，每次独立记录，不覆盖每日运势报告（FR-302~FR-304）。
 * 「会话确认 → 报告生成 → AI 记录」同一事务（数据库设计文档 §5.5-4）。
 */
import { getDbClient } from "@/lib/db";
import type { DivinationReportRow } from "@/lib/db";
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
import { startSession } from "./fortune-service";
import type { DivinationReport, DailySession, StartSessionInput } from "./types";

// 向后兼容：对外透传报告视图类型
export type { DivinationReport } from "./types";

/** 判断是否唯一约束冲突（并发下另一请求已生成报告，FR-609） */
function isUniqueViolation(err: unknown): boolean {
  return err instanceof Error && err.message.includes("UNIQUE constraint failed");
}

/** 数据层行 → 专项占卜报告视图 */
function toDivinationReport(row: DivinationReportRow): DivinationReport {
  return {
    id: row.id,
    userId: row.user_id,
    sessionId: row.session_id,
    divinationTopic: row.divination_topic,
    fortuneDate: row.fortune_date,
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
 * L6 创建专项占卜会话（FR-301/FR-302）
 * 复用 startSession，固定 session_type=DIVINATION；不限制次数。
 */
export async function createDivination(
  input: StartSessionInput,
): Promise<DailySession> {
  return startSession({ ...input, sessionType: "DIVINATION" });
}

/**
 * L7 独立计算并生成专项报告（FR-304/FR-305）
 * 调用 AI 解读，不覆盖当天每日运势报告（FR-303）；
 * 相同输入指纹已有报告时直接返回（FR-206 幂等）。
 */
export async function generateDivinationReport(
  sessionId: number,
): Promise<DivinationReport> {
  const client = await getDbClient();
  const sessionRepo = client.repositories.session;
  const divRepo = client.repositories.divination;
  const aiRepo = client.repositories.ai;

  const session = await sessionRepo.getById(sessionId);
  if (!session) throw new Error("会话不存在");
  if (session.session_type !== "DIVINATION") {
    throw new Error("每日运势会话请使用 confirmHexagram");
  }

  const flips = deserializeFlips(session.flip_results);
  if (flips.length !== 6) throw new Error("需完成六次投币才能生成报告");

  const profile = await client.repositories.user.getProfile(session.user_id);
  const reading = await computeReading({
    userId: session.user_id,
    fortuneDate: session.fortune_date,
    flips,
    profile,
    divinationTopic: session.divination_topic ?? undefined,
  });
  const requestId = await deriveRequestId(reading.inputFingerprint, "DIVINATION");

  // 相同指纹已存在报告 → 直接返回（FR-206/FR-302 同卦象同信息同一份报告）
  const existing = await divRepo.getByFingerprint(reading.inputFingerprint);
  if (existing) return toDivinationReport(existing);

  // 事务：确认会话 + 生成报告（GENERATING）+ AI 记录（PENDING）
  let reportId = 0;
  try {
    reportId = await client.transaction(async () => {
      await sessionRepo.confirmSession(sessionId);
      const id = await divRepo.insertReport({
        user_id: session.user_id,
        session_id: sessionId,
        divination_topic: session.divination_topic ?? "",
        fortune_date: session.fortune_date,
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
        report_type: "DIVINATION",
        report_id: id,
        model_name: null,
        prompt_version: reading.versions.prompt,
      });
      return id;
    });
  } catch (err) {
    // 并发下唯一约束冲突（FR-609）：另一请求已生成报告 → 读取已有报告
    if (isUniqueViolation(err)) {
      const dup = await divRepo.getByFingerprint(reading.inputFingerprint);
      if (dup) return toDivinationReport(dup);
    }
    throw err;
  }

  // AI 解读（含缓存/幂等/降级，FR-605~FR-612、FR-801~FR-803），事务外执行
  const aiExp = await explain(
    toExplainInput({
      userId: session.user_id,
      reportType: "DIVINATION",
      fortuneDate: session.fortune_date,
      flips,
      reading,
      requestId,
      reportId,
      divinationTopic: session.divination_topic ?? undefined,
    }),
  );

  await divRepo.updateReport(reportId, {
    ai_explanation: JSON.stringify(aiExp),
    ai_model: aiExp.modelName ?? null,
    prompt_version: aiExp.promptVersion,
    report_status: aiExp.degraded ? "DEGRADED" : "SUCCESS",
    is_degraded: aiExp.degraded ? 1 : 0,
  });

  const row = await divRepo.getByFingerprint(reading.inputFingerprint);
  if (!row) throw new Error("报告生成失败");
  return toDivinationReport(row);
}

/**
 * L8 查询专项占卜历史（FR-302）
 */
export async function listDivinationReports(
  userId: number,
): Promise<DivinationReport[]> {
  const client = await getDbClient();
  const rows = await client.repositories.divination.listByUser(userId);
  return rows.map(toDivinationReport);
}

/**
 * 读取单份专项占卜报告（报告页，FR-304）
 */
export async function getDivinationReport(
  reportId: number,
): Promise<DivinationReport | null> {
  const client = await getDbClient();
  const row = await client.repositories.divination.getById(reportId);
  return row ? toDivinationReport(row) : null;
}