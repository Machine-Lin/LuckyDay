/**
 * 专项占卜编排单元测试（services/divination-service）
 * 覆盖 FR-301~FR-305、FR-206 幂等、FR-609 并发唯一约束：
 *  - createDivination（L6）：事项必填 + 档案前置校验
 *  - generateDivinationReport（L7）：会话/类型/投币校验 + 同指纹幂等
 *  - listDivinationReports/getDivinationReport（L8）
 */
import { describe, it, expect } from "vitest";
import { getDbClient } from "@/lib/db";
import { buildCoinFlip } from "@/domain/liuyao";
import type { CoinFlip } from "@/domain/liuyao";
import {
  createDivination,
  generateDivinationReport,
  listDivinationReports,
  getDivinationReport,
} from "./divination-service";
import {
  computeReading,
  serializeCalculation,
  serializeRuleResult,
  serializeEvidence,
} from "./calculation";

const COMPLETE_PROFILE = {
  birth_date: "1990-01-01",
  birth_time: "08:30",
  birth_place: "北京",
  timezone: "Asia/Shanghai",
  gender: "MALE" as const,
};

/** 构造六次投币记录 */
function flips(): CoinFlip[] {
  const sides: ("HEADS" | "TAILS")[][] = [
    ["HEADS", "HEADS", "TAILS"],
    ["HEADS", "TAILS", "TAILS"],
    ["HEADS", "HEADS", "HEADS"],
    ["TAILS", "TAILS", "TAILS"],
    ["HEADS", "HEADS", "TAILS"],
    ["HEADS", "TAILS", "TAILS"],
  ];
  return sides.map((s, i) => buildCoinFlip(i + 1, s, `2025-01-01T00:00:0${i}+08:00`));
}

/** 准备用户与档案 */
async function seedUser(userId: number): Promise<void> {
  const client = await getDbClient();
  await client.repositories.user.ensureUser(userId);
  await client.repositories.user.upsertProfile(COMPLETE_PROFILE, userId);
}

/** 直接经仓储构造一份「已生成」的专项占卜报告，规避 AI 网络调用 */
async function seedDivination(userId: number, date: string, topic: string) {
  const client = await getDbClient();
  await seedUser(userId);
  const sessionId = await client.repositories.session.createSession({
    user_id: userId,
    fortune_date: date,
    session_type: "DIVINATION",
    divination_topic: topic,
    coin_mode: "RANDOM",
    flip_results: JSON.stringify(flips()),
    status: "DRAFT",
    is_official: 0,
  });
  const profile = await client.repositories.user.getProfile(userId);
  const reading = await computeReading({
    userId,
    fortuneDate: date,
    flips: flips(),
    profile,
    divinationTopic: topic,
  });
  const reportId = await client.repositories.divination.insertReport({
    user_id: userId,
    session_id: sessionId,
    divination_topic: topic,
    fortune_date: date,
    profile_version: reading.profileVersion,
    calculation_snapshot: serializeCalculation(reading.calculationSnapshot),
    rule_result: serializeRuleResult(reading.ruleResult),
    evidence_snapshot: serializeEvidence(reading.evidence),
    ai_explanation: null,
    ai_model: null,
    prompt_version: null,
    input_fingerprint: reading.inputFingerprint,
    report_status: "SUCCESS",
    is_degraded: 0,
  });
  return { sessionId, reportId, fingerprint: reading.inputFingerprint };
}

describe("createDivination（L6，FR-301/FR-302）", () => {
  it("缺少所问事项 → 拒绝（FR-301）", async () => {
    await expect(
      createDivination({ userId: 7201, fortuneDate: "2025-01-01", sessionType: "DIVINATION", coinMode: "RANDOM" }),
    ).rejects.toThrow(/专项占卜需填写事项/);
  });

  it("档案未完善 → 拒绝起卦", async () => {
    await expect(
      createDivination({ userId: 7202, fortuneDate: "2025-01-01", sessionType: "DIVINATION", coinMode: "RANDOM", divinationTopic: "事业" }),
    ).rejects.toThrow(/请先完善个人档案/);
  });

  it("档案完善 + 事项齐全 → 创建 DIVINATION 草稿会话", async () => {
    await seedUser(7203);
    const session = await createDivination({
      userId: 7203,
      fortuneDate: "2025-01-01",
      sessionType: "DIVINATION",
      coinMode: "RANDOM",
      divinationTopic: "事业",
    });
    expect(session.sessionType).toBe("DIVINATION");
    expect(session.status).toBe("DRAFT");
  });
});

describe("generateDivinationReport（L7，FR-304/FR-305）", () => {
  it("会话不存在 → 报错", async () => {
    await expect(generateDivinationReport(999999)).rejects.toThrow(/会话不存在/);
  });

  it("DAILY 会话 → 拒绝并提示走 confirmHexagram", async () => {
    const client = await getDbClient();
    await client.repositories.user.ensureUser(7204);
    const sessionId = await client.repositories.session.createSession({
      user_id: 7204,
      fortune_date: "2025-01-01",
      session_type: "DAILY",
      divination_topic: null,
      coin_mode: "RANDOM",
      flip_results: "[]",
      status: "DRAFT",
      is_official: 0,
    });
    await expect(generateDivinationReport(sessionId)).rejects.toThrow(/每日运势会话请使用 confirmHexagram/);
  });

  it("未完成六次投币 → 拒绝生成报告", async () => {
    const client = await getDbClient();
    await client.repositories.user.ensureUser(7205);
    const sessionId = await client.repositories.session.createSession({
      user_id: 7205,
      fortune_date: "2025-01-01",
      session_type: "DIVINATION",
      divination_topic: "事业",
      coin_mode: "RANDOM",
      flip_results: "[]",
      status: "DRAFT",
      is_official: 0,
    });
    await expect(generateDivinationReport(sessionId)).rejects.toThrow(/需完成六次投币/);
  });

  it("同输入指纹已有报告 → 直接返回（FR-206 幂等），不重复生成", async () => {
    const seeded = await seedDivination(7206, "2025-01-01", "事业");
    const report = await generateDivinationReport(seeded.sessionId);
    expect(report.id).toBe(seeded.reportId);
    expect(report.divinationTopic).toBe("事业");
    expect(report.inputFingerprint).toBe(seeded.fingerprint);
  });
});

describe("listDivinationReports / getDivinationReport（L8，FR-302）", () => {
  it("列出用户历史报告，并可按 ID 读取单份报告", async () => {
    const userId = 7207;
    const seeded = await seedDivination(userId, "2025-01-01", "感情");

    const list = await listDivinationReports(userId);
    expect(list.some((r) => r.id === seeded.reportId)).toBe(true);

    const single = await getDivinationReport(seeded.reportId);
    expect(single?.divinationTopic).toBe("感情");
    expect(single?.inputFingerprint).toBe(seeded.fingerprint);
  });

  it("读取不存在的报告 → null", async () => {
    expect(await getDivinationReport(999999)).toBeNull();
  });
});