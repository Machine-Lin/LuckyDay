/**
 * 服务层共享计算编排单元测试（services/calculation）
 * 覆盖：
 *  - toBirthProfile/toHexagram 字段映射（FR-101~FR-104、§4.3）
 *  - deriveRequestId 幂等派生（FR-607）
 *  - 序列化/反序列化容错（投币/快照/规则结论/依据）
 *  - computeReading 确定性计算编排（L11~L15，FR-605）
 */
import { describe, it, expect } from "vitest";
import {
  computeReading,
  toBirthProfile,
  toHexagram,
  deriveRequestId,
  toExplainInput,
  deserializeFlips,
  serializeCalculation,
  deserializeCalculation,
  serializeRuleResult,
  deserializeRuleResult,
  serializeEvidence,
  deserializeEvidence,
} from "./calculation";
import { buildCoinFlip } from "@/domain/liuyao";
import type { CoinFlip } from "@/domain/liuyao";
import type { UserProfileRow } from "@/lib/db";
import type { CalculationSnapshot } from "./types";

/** 构造六次投币记录（固定原始输入，FR-603） */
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

/** 构造一条「四项必填齐全」的完整档案行 */
function profileRow(overrides: Partial<UserProfileRow> = {}): UserProfileRow {
  return {
    id: 1,
    birth_date: "1990-01-01",
    birth_time: "08:30:00",
    birth_time_mode: "PRECISE",
    birth_hour_branch: null,
    birth_place: "北京",
    birth_longitude: 116.41,
    birth_latitude: 39.9,
    solar_time: null,
    timezone: "Asia/Shanghai",
    gender: "MALE",
    current_version: 1,
    created_at: "2026-12-15T00:00:00.000Z",
    updated_at: "2026-12-15T00:00:00.000Z",
    ...overrides,
  };
}

describe("toBirthProfile（FR-101~FR-104 字段映射）", () => {
  it("snake_case → camelCase，可空字段缺失时转为 undefined（不补造）", () => {
    const bp = toBirthProfile(profileRow());
    expect(bp.birthDate).toBe("1990-01-01");
    expect(bp.birthTime).toBe("08:30:00");
    expect(bp.birthTimeMode).toBe("PRECISE");
    expect(bp.birthPlace).toBe("北京");
    expect(bp.birthLongitude).toBe(116.41);
    expect(bp.gender).toBe("MALE");
    expect(bp.birthHourBranch).toBeUndefined();
    expect(bp.solarTime).toBeUndefined();
  });
});

describe("toHexagram（§4.3 去 flips）", () => {
  it("仅保留 original/changing/movingLines，不暴露投币明细", () => {
    const h = toHexagram({ original: "乾", changing: "乾", movingLines: [] });
    expect(h).toEqual({ original: "乾", changing: "乾", movingLines: [] });
    expect("flips" in h).toBe(false);
  });
});

describe("deriveRequestId（FR-607 幂等派生）", () => {
  it("相同指纹 + 报告类型 → 相同 request_id（64 位十六进制）", async () => {
    const a = await deriveRequestId("fp-1", "DAILY");
    const b = await deriveRequestId("fp-1", "DAILY");
    expect(a).toBe(b);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
  });

  it("不同报告类型 → 不同 request_id", async () => {
    const a = await deriveRequestId("fp-1", "DAILY");
    const b = await deriveRequestId("fp-1", "DIVINATION");
    expect(a).not.toBe(b);
  });

  it("不同指纹 → 不同 request_id", async () => {
    const a = await deriveRequestId("fp-1", "DAILY");
    const b = await deriveRequestId("fp-2", "DAILY");
    expect(a).not.toBe(b);
  });
});

describe("deserializeFlips（投币数据容错）", () => {
  it("合法 JSON 数组 → 反序列化", () => {
    const parsed = deserializeFlips(JSON.stringify(flips()));
    expect(parsed).toHaveLength(6);
    expect(parsed[0].index).toBe(1);
    expect(parsed[0].yinYang).toBe("YANG");
  });

  it("损坏 JSON → 空数组", () => {
    expect(deserializeFlips("{bad json")).toEqual([]);
  });

  it("非数组 JSON → 空数组", () => {
    expect(deserializeFlips('{"a":1}')).toEqual([]);
  });
});

describe("计算快照序列化/反序列化", () => {
  it("往返一致", () => {
    const snapshot: CalculationSnapshot = {
      huangli: {
        solarDate: "2025-01-01",
        lunarDate: "腊月初二",
        ganzhi: { year: "甲辰", month: "丙子", day: "庚午" },
        yi: ["嫁娶"],
        ji: ["出行"],
      },
      liuyao: { original: "乾", changing: "乾", movingLines: [], flips: flips() },
    };
    expect(deserializeCalculation(serializeCalculation(snapshot))).toEqual(snapshot);
  });

  it("损坏 JSON → 空快照（展示层不崩溃）", () => {
    const fallback = deserializeCalculation("{bad");
    expect(fallback.huangli.solarDate).toBe("");
    expect(fallback.liuyao.original).toBe("");
    expect(fallback.bazi).toBeUndefined();
  });
});

describe("规则结论/依据序列化容错", () => {
  it("规则结论往返一致，损坏时回退空结论", () => {
    const ruleResult = {
      fortune: { overall: "宜守", career: "稳步", study: "专注", finance: "谨慎", relationships: "和睦", travel: "宜缓" },
      hitRules: [{ ruleId: "HEX_001", ruleName: "乾卦", domain: "LIUYAO" as const, conclusion: "宜守" }],
    };
    expect(deserializeRuleResult(serializeRuleResult(ruleResult))).toEqual(ruleResult);
    expect(deserializeRuleResult("{bad").fortune.overall).toBe("");
  });

  it("依据往返一致，损坏时回退空数组", () => {
    const evidence = [{ source: "周易", passageId: "P1", text: "元亨利贞", ruleId: "HEX_001", plainExplanation: "大吉" }];
    expect(deserializeEvidence(serializeEvidence(evidence))).toEqual(evidence);
    expect(deserializeEvidence("{bad")).toEqual([]);
  });
});

describe("computeReading（L11~L15 确定性编排）", () => {
  it("有档案 → 产出卦象/规则结论/依据/指纹，快照含八字与档案版本", async () => {
    const reading = await computeReading({
      userId: 1,
      fortuneDate: "2025-01-01",
      flips: flips(),
      profile: profileRow(),
    });

    expect(reading.hexagram.original).toBeTruthy();
    expect(reading.fortuneResult.overall).toBeTruthy();
    expect(Array.isArray(reading.evidence)).toBe(true);
    expect(reading.inputFingerprint).toMatch(/^[0-9a-f]{64}$/);
    expect(reading.profileVersion).toBe(1);
    expect(reading.versions.profileVersion).toBe(1);
    // 档案齐全 → 八字排盘成功，快照含 bazi
    expect(reading.calculationSnapshot.bazi).toBeDefined();
    expect(reading.calculationSnapshot.huangli.solarDate).toBe("2025-01-01");
  });

  it("无档案（FR-104）→ 跳过八字，profileVersion 取默认 1，快照不含 bazi", async () => {
    const reading = await computeReading({
      userId: 2,
      fortuneDate: "2025-01-01",
      flips: flips(),
      profile: null,
    });
    expect(reading.calculationSnapshot.bazi).toBeUndefined();
    expect(reading.profileVersion).toBe(1);
    expect(reading.versions.profileVersion).toBe(1);
    expect(reading.hexagram.original).toBeTruthy();
  });

  it("相同输入 → 相同指纹（FR-605 确定性）", async () => {
    const a = await computeReading({
      userId: 3,
      fortuneDate: "2025-01-01",
      flips: flips(),
      profile: null,
    });
    const b = await computeReading({
      userId: 3,
      fortuneDate: "2025-01-01",
      flips: flips(),
      profile: null,
    });
    expect(a.inputFingerprint).toBe(b.inputFingerprint);
  });
});

describe("toExplainInput（AI 解读输入组装）", () => {
  it("从 ReadingContext 组装 ExplainInput，透传幂等 ID 与档案八字", async () => {
    const reading = await computeReading({
      userId: 4,
      fortuneDate: "2025-01-01",
      flips: flips(),
      profile: profileRow(),
      divinationTopic: "事业",
    });
    const input = toExplainInput({
      userId: 4,
      reportType: "DIVINATION",
      fortuneDate: "2025-01-01",
      flips: flips(),
      reading,
      requestId: "req-abc",
      reportId: 9,
      divinationTopic: "事业",
    });
    expect(input.requestId).toBe("req-abc");
    expect(input.reportId).toBe(9);
    expect(input.divinationTopic).toBe("事业");
    expect(input.promptVersion).toBe(reading.versions.prompt);
    expect(input.bazi).toEqual(reading.calculationSnapshot.bazi);
    expect(input.hexagram).toEqual(reading.hexagram);
  });
});