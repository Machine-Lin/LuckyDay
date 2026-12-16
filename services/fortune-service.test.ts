/**
 * 运势生成编排单元测试（services/fortune-service）
 * 覆盖核心规则：
 *  1. 档案完整性校验（必填：出生日期 + 出生时间 + 性别 + 出生地，出生时间支持精确/模糊双模式）——未完善档案不得生成运势；
 *  2. 档案修改后重置当天报告——当天报告清空、可重新起卦，历史日期报告不受影响。
 */
import { describe, it, expect } from "vitest";
import { getDbClient, isProfileComplete } from "@/lib/db";
import type { UserProfileRow } from "@/lib/db";
import {
  startSession,
  resetDailyFortune,
  checkTodayFortune,
} from "./fortune-service";

const COMPLETE_PROFILE = {
  birth_date: "1990-01-01",
  birth_time: "08:30",
  birth_place: "北京",
  timezone: "Asia/Shanghai",
  gender: "MALE" as const,
};

/** 构造一条「四项必填齐全」的完整档案行，可通过 overrides 覆盖任一必填项 */
function row(overrides: Partial<UserProfileRow> = {}): UserProfileRow {
  return {
    id: 1,
    birth_date: "1990-01-01",
    birth_time: "08:30:00",
    birth_time_mode: "PRECISE",
    birth_hour_branch: null,
    birth_place: "北京",
    birth_longitude: 116.41,
    birth_latitude: 39.9,
    solar_time: "08:15",
    timezone: "Asia/Shanghai",
    gender: "MALE",
    current_version: 1,
    created_at: "2026-12-15T00:00:00.000Z",
    updated_at: "2026-12-15T00:00:00.000Z",
    ...overrides,
  };
}

/** 直接经仓储构造一份「当日已生成」的每日运势报告（含官方会话与 AI 记录），规避 AI 网络调用 */
async function seedFortune(userId: number, date: string, requestId: string) {
  const client = await getDbClient();
  await client.repositories.user.ensureUser(userId);
  await client.repositories.user.upsertProfile(COMPLETE_PROFILE, userId);
  const sessionId = await client.repositories.session.createSession({
    user_id: userId,
    fortune_date: date,
    session_type: "DAILY",
    coin_mode: "RANDOM",
    flip_results: "[]",
    status: "DRAFT",
    is_official: 0,
  });
  await client.repositories.session.confirmSession(sessionId);
  await client.repositories.session.updateSession(sessionId, { is_official: 1 });
  const fortuneId = await client.repositories.fortune.insertFortune({
    user_id: userId,
    fortune_date: date,
    session_id: sessionId,
    profile_version: 1,
    calculation_snapshot: "{}",
    rule_result: "{}",
    evidence_snapshot: "{}",
    input_fingerprint: `fp-${date}`,
    report_status: "SUCCESS",
    is_degraded: 0,
  });
  await client.repositories.ai.createRecord({
    request_id: requestId,
    input_fingerprint: `fp-${date}`,
    report_type: "DAILY",
    report_id: fortuneId,
  });
  return { sessionId, fortuneId };
}

describe("档案完整性校验（isProfileComplete）", () => {
  it("无档案或缺失任一必填项（日期/出生地/性别/时间）→ 不完整", () => {
    expect(isProfileComplete(null)).toBe(false);
    expect(isProfileComplete(row({ birth_date: null }))).toBe(false);
    expect(isProfileComplete(row({ birth_place: null }))).toBe(false);
    expect(isProfileComplete(row({ gender: null }))).toBe(false);
    expect(isProfileComplete(row({ birth_time: null }))).toBe(false);
  });

  it("精确模式：出生日期 + 出生时间 + 性别 + 出生地齐全 → 完整", () => {
    expect(isProfileComplete(row())).toBe(true);
  });

  it("模糊模式：出生时辰地支齐全（无需精确时间）→ 完整", () => {
    expect(
      isProfileComplete(
        row({ birth_time: null, birth_time_mode: "FUZZY", birth_hour_branch: "午" }),
      ),
    ).toBe(true);
  });

  it("模糊模式：缺出生时辰地支 → 不完整", () => {
    expect(
      isProfileComplete(
        row({ birth_time: null, birth_time_mode: "FUZZY", birth_hour_branch: null }),
      ),
    ).toBe(false);
  });
});

describe("起卦前置档案校验（startSession）", () => {
  it("档案未完善时拒绝起卦", async () => {
    await expect(
      startSession({
        userId: 9101,
        fortuneDate: "2026-12-15",
        sessionType: "DAILY",
        coinMode: "RANDOM",
      }),
    ).rejects.toThrow(/请先完善个人档案/);
  });

  it("档案完善后可正常起卦", async () => {
    const client = await getDbClient();
    await client.repositories.user.ensureUser(9102);
    await client.repositories.user.upsertProfile(COMPLETE_PROFILE, 9102);

    const session = await startSession({
      userId: 9102,
      fortuneDate: "2026-12-15",
      sessionType: "DAILY",
      coinMode: "RANDOM",
    });
    expect(session.status).toBe("DRAFT");
  });
});

describe("档案修改后重置当天报告（resetDailyFortune）", () => {
  it("当天无报告时返回 false（幂等）", async () => {
    const client = await getDbClient();
    await client.repositories.user.ensureUser(9103);
    await client.repositories.user.upsertProfile(COMPLETE_PROFILE, 9103);

    const reset = await resetDailyFortune(9103, "2026-12-15");
    expect(reset).toBe(false);
  });

  it("清空当天报告与官方会话、AI 记录，历史日期报告不受影响，并可重新起卦", async () => {
    const client = await getDbClient();
    const userId = 9104;
    const today = "2026-12-15";
    const historyDate = "2026-12-14";

    const todaySeed = await seedFortune(userId, today, `req-${today}`);
    await seedFortune(userId, historyDate, `req-${historyDate}`);

    // 报告存在时，当天不可重复起卦
    await expect(
      startSession({ userId, fortuneDate: today, sessionType: "DAILY", coinMode: "RANDOM" }),
    ).rejects.toThrow(/已生成每日运势报告/);

    // 档案修改 → 重置当天报告
    const reset = await resetDailyFortune(userId, today);
    expect(reset).toBe(true);

    // 当天报告、官方会话、AI 记录均被清空
    expect(await checkTodayFortune(userId, today)).toBeNull();
    expect(await client.repositories.session.getById(todaySeed.sessionId)).toBeNull();
    expect(await client.repositories.ai.getByRequestId(`req-${today}`)).toBeNull();

    // 历史日期报告保持不变（不可变历史快照，FR-105/FR-707）
    expect(await checkTodayFortune(userId, historyDate)).not.toBeNull();

    // 当天可重新起卦
    const session = await startSession({
      userId,
      fortuneDate: today,
      sessionType: "DAILY",
      coinMode: "RANDOM",
    });
    expect(session.status).toBe("DRAFT");
    expect(session.id).not.toBe(todaySeed.sessionId);
  });
});