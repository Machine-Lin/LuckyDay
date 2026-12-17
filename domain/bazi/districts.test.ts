/**
 * 区县级行政区划数据集单元测试（domain/bazi/districts）
 * 覆盖：数据完整性、三级联动查询、旧版出生地归一化（省级/城市/区县 → 区县级路径）。
 */
import { describe, it, expect } from "vitest";
import {
  REGIONS,
  findRegion,
  findCity,
  findDistrict,
  findRegionDistrict,
  isDirectRegion,
  districtPath,
  locateByPath,
  locateDistrict,
  normalizeToDistrict,
} from "./districts";

describe("REGIONS 区县级数据集", () => {
  it("非空且每个省级至少含 1 个区县（有地级市则每市至少 1 区县，港澳无地级市区县直接挂载于省级），经纬度取值合法", () => {
    expect(REGIONS.length).toBeGreaterThan(0);
    for (const region of REGIONS) {
      if (isDirectRegion(region)) {
        expect(region.districts!.length).toBeGreaterThan(0);
        for (const d of region.districts!) {
          expect(d.longitude).toBeGreaterThanOrEqual(-180);
          expect(d.longitude).toBeLessThanOrEqual(180);
          expect(d.latitude).toBeGreaterThanOrEqual(-90);
          expect(d.latitude).toBeLessThanOrEqual(90);
        }
      } else {
        expect(region.cities.length).toBeGreaterThan(0);
        for (const city of region.cities) {
          expect(city.districts.length).toBeGreaterThan(0);
          for (const d of city.districts) {
            expect(d.longitude).toBeGreaterThanOrEqual(-180);
            expect(d.longitude).toBeLessThanOrEqual(180);
            expect(d.latitude).toBeGreaterThanOrEqual(-90);
            expect(d.latitude).toBeLessThanOrEqual(90);
          }
        }
      }
    }
  });

  it("4 个直辖市提供完整区县（不再以「市辖区」兜底）", () => {
    for (const name of ["北京", "上海", "天津", "重庆"]) {
      const region = findRegion(name);
      expect(region).toBeDefined();
      const city = region!.cities[0];
      expect(city.districts.length).toBeGreaterThan(1);
      expect(city.districts.some((d) => d.name === "市辖区")).toBe(false);
    }
  });

  it("香港/澳门为特别行政区：无地级市，区县直接挂载于省级（香港 18 区 / 澳门 8 个分区，无占位区县）", () => {
    const hk = findRegion("香港");
    expect(hk).toBeDefined();
    expect(isDirectRegion(hk)).toBe(true);
    expect(hk!.cities).toHaveLength(0);
    expect(hk!.districts).toHaveLength(18);
    expect(hk!.districts!.some((d) => d.name === "香港特别行政区")).toBe(false);

    const mo = findRegion("澳门");
    expect(mo).toBeDefined();
    expect(isDirectRegion(mo)).toBe(true);
    expect(mo!.cities).toHaveLength(0);
    expect(mo!.districts).toHaveLength(8);
    expect(mo!.districts!.some((d) => d.name === "澳门特别行政区")).toBe(false);
  });

  it("港澳区县直接挂载于省级：findRegionDistrict 可反查，districtPath 无市段", () => {
    const hk = findRegion("香港");
    expect(findRegionDistrict(hk, "油尖旺区")).toBeDefined();
    expect(districtPath(hk!, undefined, findRegionDistrict(hk, "油尖旺区")!)).toBe("香港/油尖旺区");
    expect(locateByPath("香港/油尖旺区")).toBeDefined();
    expect(locateDistrict("油尖旺区")!.region.name).toBe("香港");
  });

  it("findRegion / findCity / findDistrict / districtPath 三级联动查询正常", () => {
    const region = findRegion("河北");
    expect(region).toBeDefined();
    const city = findCity(region, "石家庄市");
    expect(city).toBeDefined();
    const district = findDistrict(city, "长安区");
    expect(district).toBeDefined();
    expect(districtPath(region!, city!, district!)).toBe("河北/石家庄市/长安区");
  });

  it("locateByPath 可反查完整路径，并与 locateDistrict 一致", () => {
    const located = locateByPath("北京/北京市/朝阳区");
    expect(located).toBeDefined();
    expect(located!.district.longitude).toBeCloseTo(116.44, 2);

    const byName = locateDistrict("朝阳区");
    expect(byName).toBeDefined();
    expect(byName!.region.name).toBe("北京");
  });
});

describe("normalizeToDistrict（旧版出生地归一化）", () => {
  it("空值 → 空串", () => {
    expect(normalizeToDistrict("")).toBe("");
  });

  it("已是完整「省/市/区县」路径 → 原样返回", () => {
    expect(normalizeToDistrict("北京/北京市/东城区")).toBe("北京/北京市/东城区");
  });

  it("省级名 → 省会首个区县", () => {
    expect(normalizeToDistrict("北京")).toBe("北京/北京市/东城区");
    expect(normalizeToDistrict("河北")).toBe("河北/石家庄市/长安区");
  });

  it("旧版城市名（无「市」后缀）→ 对应该市首个区县", () => {
    expect(normalizeToDistrict("石家庄")).toBe("河北/石家庄市/长安区");
    expect(normalizeToDistrict("广州")).toBe("广东/广州市/荔湾区");
  });

  it("区县名 → 反查完整路径（跨省重名取首个）", () => {
    expect(normalizeToDistrict("朝阳区")).toBe("北京/北京市/朝阳区");
  });

  it("港澳省级名 / 区县名 → 归一为「省/区县」两级路径", () => {
    expect(normalizeToDistrict("香港")).toBe("香港/中西区");
    expect(normalizeToDistrict("油尖旺区")).toBe("香港/油尖旺区");
    expect(normalizeToDistrict("澳门")).toBe("澳门/花地玛堂区");
  });

  it("无法识别的出生地 → 空串，交由用户重新选择", () => {
    expect(normalizeToDistrict("不存在的城市")).toBe("");
  });
});