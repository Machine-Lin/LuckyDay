/**
 * 黄历引擎单元测试（domain/calendar）
 * 使用已知公历日期验证 lunar-javascript 的确定性输出。
 */
import { describe, it, expect } from "vitest";
import { calcHuangLi } from "./index";

describe("calcHuangLi（确定性黄历）", () => {
  it("2024-02-10（甲辰年春节）", () => {
    const r = calcHuangLi("2024-02-10", "v1.0");
    expect(r.solarDate).toBe("2024-02-10");
    expect(r.lunarDate).toContain("正月初一");
    expect(r.ganzhi.year).toContain("甲辰");
    expect(r.yi.length).toBeGreaterThan(0);
    expect(r.ji.length).toBeGreaterThan(0);
    expect(r.ruleSource).toBe("钦定协纪辨方书");
  });

  it("2023-01-22（癸卯年春节）", () => {
    const r = calcHuangLi("2023-01-22", "v1.0");
    expect(r.ganzhi.year).toContain("癸卯");
    expect(r.lunarDate).toContain("正月初一");
  });

  it("2024-02-04（立春节气日）", () => {
    const r = calcHuangLi("2024-02-04", "v1.0");
    expect(r.solarTerms).toBe("立春");
  });

  it("确定性：同一日期两次计算结果一致", () => {
    const r1 = calcHuangLi("2024-05-20", "v1.0");
    const r2 = calcHuangLi("2024-05-20", "v1.0");
    expect(r1).toEqual(r2);
  });

  it("不同日期结果不同", () => {
    const r1 = calcHuangLi("2024-05-20", "v1.0");
    const r2 = calcHuangLi("2024-05-21", "v1.0");
    expect(r1.ganzhi.day).not.toBe(r2.ganzhi.day);
  });
});
