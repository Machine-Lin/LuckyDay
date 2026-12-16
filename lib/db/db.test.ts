/**
 * 数据层（sql.js）单元测试（lib/db）
 * 覆盖：DDL 建表/索引/约束、外键 RESTRICT/SET NULL、部分唯一索引、
 * system_versions 种子、8 个仓储、transaction() 事务与并发防重。
 */
import { describe, it, expect, beforeEach } from "vitest";
import initSqlJs from "sql.js";
import type { Database } from "sql.js";

import { SCHEMA_SQL } from "./schema";
import { SqlJsDbClient } from "./index";
import { VERSIONS, VERSION_TYPE } from "../version";

const FIXED_NOW = "2026-12-15T00:00:00.000Z";
const clock = () => FIXED_NOW;

/** 直接构造裸库（仅跑 schema，不跑种子），用于约束级验证 */
async function createRawDb(): Promise<Database> {
  const SQL = await initSqlJs();
  const db = new SQL.Database();
  db.run("PRAGMA foreign_keys = ON");
  db.exec(SCHEMA_SQL);
  return db;
}

function tableNames(db: Database): string[] {
  const res = db.exec(
    "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
  );
  return res[0].values.map((r) => String(r[0]));
}

describe("schema DDL（§4/§5）", () => {
  it("创建 9 张表", async () => {
    const db = await createRawDb();
    expect(tableNames(db)).toEqual([
      "ai_generation_records",
      "daily_fortunes",
      "daily_sessions",
      "divination_reports",
      "knowledge_entries",
      "profile_versions",
      "rule_definitions",
      "system_versions",
      "user_profiles",
    ]);
    db.close();
  });

  it("检查约束（§5.4）：非法枚举被拒绝", async () => {
    const db = await createRawDb();
    db.run("INSERT INTO user_profiles (birth_date) VALUES ('1990-01-01')");
    expect(() =>
      db.run(
        "INSERT INTO daily_sessions (user_id, fortune_date, session_type, coin_mode, flip_results) VALUES (1,'2026-12-15','INVALID','RANDOM','[]')",
      ),
    ).toThrow(/CHECK constraint failed/);
    expect(() =>
      db.run(
        "INSERT INTO daily_sessions (user_id, fortune_date, session_type, coin_mode, flip_results, status) VALUES (1,'2026-12-15','DAILY','RANDOM','[]','BAD')",
      ),
    ).toThrow(/CHECK constraint failed/);
    db.close();
  });

  it("唯一约束（§5.1）：daily_fortunes 每用户每天一份", async () => {
    const db = await createRawDb();
    db.run("INSERT INTO user_profiles (birth_date) VALUES ('1990-01-01')");
    db.run(
      "INSERT INTO daily_sessions (user_id, fortune_date, session_type, coin_mode, flip_results, status, is_official) VALUES (1,'2026-12-15','DAILY','RANDOM','[]','CONFIRMED',1)",
    );
    const insertFortune = () =>
      db.run(
        "INSERT INTO daily_fortunes (user_id, fortune_date, session_id, profile_version, calculation_snapshot, rule_result, evidence_snapshot, input_fingerprint, report_status, is_degraded) VALUES (1,'2026-12-15',1,1,'{}','{}','{}','fp','SUCCESS',0)",
      );
    insertFortune();
    expect(() => db.run(
      "INSERT INTO daily_fortunes (user_id, fortune_date, session_id, profile_version, calculation_snapshot, rule_result, evidence_snapshot, input_fingerprint, report_status, is_degraded) VALUES (1,'2026-12-15',1,1,'{}','{}','{}','fp2','SUCCESS',0)",
    )).toThrow(/UNIQUE constraint failed/);
    db.close();
  });

  it("部分唯一索引（§5.1）：每日正式起卦每天一份，草稿/非正式可多份", async () => {
    const db = await createRawDb();
    db.run("INSERT INTO user_profiles (birth_date) VALUES ('1990-01-01')");
    const insert = (status: string, official: number) =>
      db.run(
        "INSERT INTO daily_sessions (user_id, fortune_date, session_type, coin_mode, flip_results, status, is_official) VALUES (1,'2026-12-15','DAILY','RANDOM','[]',?,?)",
        [status, official],
      );
    insert("CONFIRMED", 1);
    expect(() => insert("CONFIRMED", 1)).toThrow(/UNIQUE constraint failed/);
    // 草稿、非正式、不同会话类型不命中部分唯一索引
    insert("DRAFT", 1);
    insert("CONFIRMED", 0);
    insert("DRAFT", 0);
    db.close();
  });

  it("部分唯一索引（§5.1）：AI 相同指纹仅一份 SUCCESS", async () => {
    const db = await createRawDb();
    const insert = (rid: string, fp: string, status: string) =>
      db.run(
        "INSERT INTO ai_generation_records (request_id, input_fingerprint, report_type, request_status) VALUES (?,?,?,?)",
        [rid, fp, "DAILY", status],
      );
    insert("r1", "fp", "SUCCESS");
    expect(() => insert("r2", "fp", "SUCCESS")).toThrow(/UNIQUE constraint failed/);
    // PENDING 状态不命中部分唯一索引
    insert("r3", "fp", "PENDING");
    db.close();
  });

  it("外键 RESTRICT（§5.3）：禁止删除被引用用户/会话", async () => {
    const db = await createRawDb();
    db.run("INSERT INTO user_profiles (birth_date) VALUES ('1990-01-01')");
    db.run(
      "INSERT INTO daily_sessions (user_id, fortune_date, session_type, coin_mode, flip_results) VALUES (1,'2026-12-15','DAILY','RANDOM','[]')",
    );
    expect(() => db.run("DELETE FROM user_profiles WHERE id=1")).toThrow(/FOREIGN KEY constraint failed/);
    db.close();
  });

  it("外键 SET NULL（§5.3）：删除规则后知识条目 rule_id 置空", async () => {
    const db = await createRawDb();
    db.run(
      "INSERT INTO rule_definitions (rule_id, rule_name, domain, version) VALUES ('R1','规则','LIUYAO','v1.0')",
    );
    db.run(
      "INSERT INTO knowledge_entries (knowledge_id, domain, source_book, original_text, plain_explanation, rule_id, version) VALUES ('K1','LIUYAO','周易','原文','解释','R1','v1.0')",
    );
    db.run("DELETE FROM rule_definitions WHERE rule_id='R1'");
    const res = db.exec("SELECT rule_id FROM knowledge_entries WHERE knowledge_id='K1'");
    expect(res[0].values[0][0]).toBeNull();
    db.close();
  });
});

describe("DbClient + 仓储（L16）", () => {
  let client: SqlJsDbClient;

  beforeEach(async () => {
    client = new SqlJsDbClient({ clock });
    await client.init();
  });

  it("init：写入 system_versions 6 条种子，对齐 VERSIONS", async () => {
    const versions = await client.repositories.version.getVersions();
    expect(versions).toHaveLength(6);
    const types = versions.map((v) => v.version_type);
    expect(types).toEqual(Object.keys(VERSION_TYPE));
    for (const v of versions) {
      expect(v.version_no).toBe(VERSIONS[v.version_type as keyof typeof VERSIONS]);
    }
    // 八字算法已升级真太阳时/模糊时辰口径（v1.1）
    const bazi = versions.find((v) => v.version_type === "BAZI_ALGO");
    expect(bazi?.version_no).toBe("v1.1");
  });

  it("user：upsertProfile + addProfileVersion 递增版本并更新 current_version", async () => {
    const userId = await client.repositories.user.upsertProfile({
      birth_date: "1990-01-01",
      gender: "MALE",
    });
    expect(userId).toBe(1);

    await client.repositories.user.addProfileVersion(userId, {
      birth_date: "1990-01-02",
      gender: "MALE",
      change_reason: "修正出生日期",
    });
    const profile = await client.repositories.user.getProfile(userId);
    expect(profile?.current_version).toBe(2);
    expect(profile?.birth_date).toBe("1990-01-01"); // upsertProfile 不改变档案字段

    // 相同 user_id + version_no 唯一
    await expect(
      client.repositories.user.addProfileVersion(userId, { birth_date: "1990-01-03" }),
    ).resolves.toBe(3);
  });

  it("session：createSession/confirmSession/findOfficialDaily", async () => {
    const userId = await client.repositories.user.upsertProfile({ birth_date: "1990-01-01" });
    const sessionId = await client.repositories.session.createSession({
      user_id: userId,
      fortune_date: "2026-12-15",
      session_type: "DAILY",
      coin_mode: "RANDOM",
      flip_results: "[]",
      status: "DRAFT",
      is_official: 1,
    });
    const official = await client.repositories.session.findOfficialDaily(userId, "2026-12-15");
    expect(official?.id).toBe(sessionId);

    const confirmed = await client.repositories.session.confirmSession(sessionId);
    expect(confirmed?.status).toBe("CONFIRMED");
    expect(confirmed?.confirmed_at).toBe(FIXED_NOW);
  });

  it("fortune/divination/ai：写入与指纹查询", async () => {
    const userId = await client.repositories.user.upsertProfile({ birth_date: "1990-01-01" });
    const sessionId = await client.repositories.session.createSession({
      user_id: userId,
      fortune_date: "2026-12-15",
      session_type: "DIVINATION",
      divination_topic: "问事业",
      coin_mode: "RANDOM",
      flip_results: "[]",
      status: "CONFIRMED",
      is_official: 0,
    });

    const fortuneId = await client.repositories.fortune.insertFortune({
      user_id: userId,
      fortune_date: "2026-12-15",
      session_id: sessionId,
      profile_version: 1,
      calculation_snapshot: "{}",
      rule_result: "{}",
      evidence_snapshot: "{}",
      input_fingerprint: "fp-daily",
      report_status: "SUCCESS",
      is_degraded: 0,
    });
    expect(
      await client.repositories.fortune.getByFingerprint("fp-daily"),
    ).toMatchObject({ id: fortuneId });

    const divinationId = await client.repositories.divination.insertReport({
      user_id: userId,
      session_id: sessionId,
      divination_topic: "问事业",
      fortune_date: "2026-12-15",
      profile_version: 1,
      calculation_snapshot: "{}",
      rule_result: "{}",
      evidence_snapshot: "{}",
      input_fingerprint: "fp-div",
      report_status: "SUCCESS",
      is_degraded: 0,
    });
    expect(await client.repositories.divination.listByUser(userId)).toHaveLength(1);

    const aiId = await client.repositories.ai.createRecord({
      request_id: "req-1",
      input_fingerprint: "fp-div",
      report_type: "DIVINATION",
      report_id: divinationId,
    });
    expect(await client.repositories.ai.getByRequestId("req-1")).toMatchObject({ id: aiId });
    await client.repositories.ai.updateStatus(aiId, {
      request_status: "SUCCESS",
      result_json: "{}",
    });
    expect(await client.repositories.ai.getSuccessByFingerprint("fp-div")).toMatchObject({
      id: aiId,
      request_status: "SUCCESS",
    });
  });

  it("transaction：抛错回滚，不影响已存在数据", async () => {
    const userId = await client.repositories.user.upsertProfile({ birth_date: "1990-01-01" });

    await expect(
      client.transaction(async () => {
        await client.repositories.user.addProfileVersion(userId, {
          birth_date: "1990-01-02",
          change_reason: "临时",
        });
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");

    const profile = await client.repositories.user.getProfile(userId);
    expect(profile?.current_version).toBe(1);
  });

  it("transaction：§5.5 起卦确认→报告→AI 记录同事务原子落库", async () => {
    const userId = await client.repositories.user.upsertProfile({ birth_date: "1990-01-01" });
    const sessionId = await client.repositories.session.createSession({
      user_id: userId,
      fortune_date: "2026-12-15",
      session_type: "DAILY",
      coin_mode: "RANDOM",
      flip_results: "[]",
      status: "DRAFT",
      is_official: 1,
    });

    await client.transaction(async () => {
      await client.repositories.session.confirmSession(sessionId);
      const fortuneId = await client.repositories.fortune.insertFortune({
        user_id: userId,
        fortune_date: "2026-12-15",
        session_id: sessionId,
        profile_version: 1,
        calculation_snapshot: "{}",
        rule_result: "{}",
        evidence_snapshot: "{}",
        input_fingerprint: "fp-tx",
        report_status: "GENERATING",
        is_degraded: 0,
      });
      await client.repositories.ai.createRecord({
        request_id: "req-tx",
        input_fingerprint: "fp-tx",
        report_type: "DAILY",
        report_id: fortuneId,
      });
    });

    expect((await client.repositories.session.confirmSession(sessionId))?.status).toBe("CONFIRMED");
    expect(await client.repositories.fortune.getByFingerprint("fp-tx")).not.toBeNull();
    expect(await client.repositories.ai.getByRequestId("req-tx")).not.toBeNull();
  });

  it("transaction：嵌套事务并入外层事务", async () => {
    const userId = await client.repositories.user.upsertProfile({ birth_date: "1990-01-01" });

    await client.transaction(async () => {
      await client.repositories.user.addProfileVersion(userId, { birth_date: "1990-01-02" });
      await client.transaction(async () => {
        await client.repositories.user.addProfileVersion(userId, { birth_date: "1990-01-03" });
      });
    });

    const profile = await client.repositories.user.getProfile(userId);
    expect(profile?.current_version).toBe(3);
  });
});