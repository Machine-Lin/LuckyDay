/**
 * 八字引擎单元测试（domain/bazi）
 * 覆盖：四柱排盘、缺失信息处理（FR-104、FR-506）、性别/时辰缺失（FR-103）。
 */
import { describe, it, expect } from "vitest";
import { calcBazi } from "./index";
import type { BirthProfile } from "./types";
import { computeSolarTime, getTimezoneMeridian } from "./solar-time";
import { getHourStem } from "../calendar/ganzhi";

describe("calcBazi（八字排盘）", () => {
  it("完整出生信息 → 四柱齐全", () => {
    const profile: BirthProfile = {
      birthDate: "1990-05-20",
      birthTime: "10:30:00",
      gender: "MALE",
      birthPlace: "北京",
      timezone: "Asia/Shanghai",
    };
    const r = calcBazi(profile);
    expect(r.pillars.year).toBeDefined();
    expect(r.pillars.month).toBeDefined();
    expect(r.pillars.day).toBeDefined();
    expect(r.pillars.hour).toBeDefined();
    expect(r.dayMaster).toBeTruthy();
    expect(r.missingItems).toEqual([]);
    expect(r.tenGods?.length).toBeGreaterThanOrEqual(3);
    expect(r.fiveElements).toBeDefined();
  });

  it("缺少出生日期 → 不排盘，missingItems 标注（FR-104）", () => {
    const r = calcBazi({ birthTime: "10:30:00" });
    expect(r.pillars.day).toBeUndefined();
    expect(r.dayMaster).toBe("");
    expect(r.missingItems.some((m) => m.includes("出生日期"))).toBe(true);
  });

  it("缺少出生时辰 → 时柱不排，不补造（FR-104/FR-506）", () => {
    const r = calcBazi({ birthDate: "1990-05-20", gender: "MALE" });
    expect(r.pillars.year).toBeDefined();
    expect(r.pillars.month).toBeDefined();
    expect(r.pillars.day).toBeDefined();
    expect(r.pillars.hour).toBeUndefined();
    expect(r.missingItems.some((m) => m.includes("出生时辰"))).toBe(true);
  });

  it("缺少性别 → 不计算大运（FR-103）", () => {
    const r = calcBazi({ birthDate: "1990-05-20", birthTime: "10:30:00" });
    expect(r.fortuneCycle).toBeUndefined();
    expect(r.missingItems.some((m) => m.includes("性别"))).toBe(true);
  });

  it("性别+时辰齐全 → 计算大运", () => {
    const r = calcBazi({
      birthDate: "1990-05-20",
      birthTime: "10:30:00",
      gender: "MALE",
    });
    expect(r.fortuneCycle).toBeDefined();
    expect(r.fortuneCycle).toContain("起运");
  });

  it("确定性：同一档案两次结果一致", () => {
    const profile: BirthProfile = {
      birthDate: "1990-05-20",
      birthTime: "10:30:00",
      gender: "FEMALE",
    };
    expect(calcBazi(profile)).toEqual(calcBazi(profile));
  });

  it("日主与五行分布正确（日柱为基准）", () => {
    const r = calcBazi({
      birthDate: "1990-05-20",
      birthTime: "10:30:00",
      gender: "MALE",
    });
    // 日柱天干 = 日主
    expect(r.dayMaster).toBe(r.pillars.day?.stem);
    // 五行统计包含日主五行
    const dayElement = stemToElement(r.pillars.day!.stem);
    expect((r.fiveElements ?? {})[dayElement]).toBeGreaterThanOrEqual(1);
  });
});

describe("模糊时辰（FUZZY）排盘", () => {
  it("模糊时辰由五鼠遁推算时柱，不补造精确分钟", () => {
    const r = calcBazi({
      birthDate: "1990-05-20",
      birthTimeMode: "FUZZY",
      birthHourBranch: "午",
      gender: "MALE",
    });
    expect(r.pillars.hour).toBeDefined();
    expect(r.pillars.hour?.branch).toBe("午");
    // 时干由日干 + 午时（五鼠遁）推算
    expect(r.pillars.hour?.stem).toBe(getHourStem(r.pillars.day!.stem as Parameters<typeof getHourStem>[0], "午"));
    // 模糊区间无精确分钟，不计算大运（FR-103）
    expect(r.fortuneCycle).toBeUndefined();
    expect(r.missingItems.some((m) => m.includes("精确分钟"))).toBe(true);
  });

  it("模糊时辰缺少时辰地支 → 时柱不排", () => {
    const r = calcBazi({
      birthDate: "1990-05-20",
      birthTimeMode: "FUZZY",
      gender: "MALE",
    });
    expect(r.pillars.hour).toBeUndefined();
    expect(r.missingItems.some((m) => m.includes("出生时辰"))).toBe(true);
  });
});

describe("真太阳时计算（computeSolarTime）", () => {
  it("时区中央经线：已知时区精确匹配，未知时区回退东八区", () => {
    expect(getTimezoneMeridian("Asia/Shanghai")).toBe(120);
    expect(getTimezoneMeridian("Asia/Tokyo")).toBe(135);
    expect(getTimezoneMeridian("Asia/Hong_Kong")).toBe(120);
    expect(getTimezoneMeridian(undefined)).toBe(120);
    expect(getTimezoneMeridian("Mars/Olympus")).toBe(120);
  });

  it("均时差近似为零的日期（2024-04-15），经度等于中央经线时校正量为 0", () => {
    const r = computeSolarTime({
      birthDate: "2024-04-15",
      birthTime: "12:00",
      longitude: 120,
      timezoneMeridian: 120,
    });
    expect(r.solarDate).toBe("2024-04-15");
    expect(r.solarTime).toBe("12:00");
    expect(r.offsetMinutes).toBe(0);
  });

  it("成都（104.07°）按东八区中央经线校正，约提前 64 分钟", () => {
    const r = computeSolarTime({
      birthDate: "2024-04-15",
      birthTime: "12:00",
      longitude: 104.07,
      timezoneMeridian: 120,
    });
    expect(r.solarTime).toBe("10:56");
    expect(r.offsetMinutes).toBe(-64);
  });

  it("午夜附近校正为负时日期自动退位（乌鲁木齐 87.62°）", () => {
    const r = computeSolarTime({
      birthDate: "2024-04-15",
      birthTime: "00:30",
      longitude: 87.62,
      timezoneMeridian: 120,
    });
    expect(r.solarDate).toBe("2024-04-14");
    expect(r.offsetMinutes).toBeLessThan(0);
  });
});

/** 天干→五行（测试辅助） */
function stemToElement(stem: string): string {
  const map: Record<string, string> = {
    甲乙: "木",
    丙丁: "火",
    戊己: "土",
    庚辛: "金",
    壬癸: "水",
  };
  for (const [stems, el] of Object.entries(map)) {
    if (stems.includes(stem)) return el;
  }
  return "未知";
}