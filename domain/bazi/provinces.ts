/**
 * 出生地省份经纬度数据集（领域层）
 * 供档案页选择出生省份并自动计算真太阳时；经度东经为正、纬度北纬为正。
 * 出生地默认为中国，按省级行政区（省/自治区/直辖市/特别行政区）选择，
 * 坐标取各省会（首府）代表值，纯静态、无网络依赖。
 */
import { CITIES, findCity } from "./cities";

export interface Province {
  name: string; // 省份名（档案 birth_place 存此值）
  longitude: number; // 省会经度（东经为正）
  latitude: number; // 省会纬度（北纬为正）
}

export const PROVINCES: Province[] = [
  { name: "北京", longitude: 116.41, latitude: 39.9 },
  { name: "上海", longitude: 121.47, latitude: 31.23 },
  { name: "天津", longitude: 117.2, latitude: 39.08 },
  { name: "重庆", longitude: 106.55, latitude: 29.56 },
  { name: "河北", longitude: 114.51, latitude: 38.04 },
  { name: "山西", longitude: 112.55, latitude: 37.87 },
  { name: "内蒙古", longitude: 111.75, latitude: 40.84 },
  { name: "辽宁", longitude: 123.43, latitude: 41.8 },
  { name: "吉林", longitude: 125.32, latitude: 43.82 },
  { name: "黑龙江", longitude: 126.53, latitude: 45.8 },
  { name: "江苏", longitude: 118.78, latitude: 32.06 },
  { name: "浙江", longitude: 120.16, latitude: 30.29 },
  { name: "安徽", longitude: 117.23, latitude: 31.82 },
  { name: "福建", longitude: 119.3, latitude: 26.08 },
  { name: "江西", longitude: 115.86, latitude: 28.68 },
  { name: "山东", longitude: 117.12, latitude: 36.65 },
  { name: "河南", longitude: 113.63, latitude: 34.75 },
  { name: "湖北", longitude: 114.31, latitude: 30.59 },
  { name: "湖南", longitude: 112.94, latitude: 28.23 },
  { name: "广东", longitude: 113.26, latitude: 23.13 },
  { name: "广西", longitude: 108.37, latitude: 22.82 },
  { name: "海南", longitude: 110.2, latitude: 20.04 },
  { name: "四川", longitude: 104.07, latitude: 30.57 },
  { name: "贵州", longitude: 106.63, latitude: 26.65 },
  { name: "云南", longitude: 102.83, latitude: 24.88 },
  { name: "西藏", longitude: 91.11, latitude: 29.66 },
  { name: "陕西", longitude: 108.94, latitude: 34.34 },
  { name: "甘肃", longitude: 103.83, latitude: 36.06 },
  { name: "青海", longitude: 101.78, latitude: 36.62 },
  { name: "宁夏", longitude: 106.23, latitude: 38.49 },
  { name: "新疆", longitude: 87.62, latitude: 43.83 },
  { name: "台湾", longitude: 121.56, latitude: 25.03 },
  { name: "香港", longitude: 114.17, latitude: 22.32 },
  { name: "澳门", longitude: 113.55, latitude: 22.2 },
];

/** 按省份名查找（精确匹配） */
export function findProvince(name: string): Province | undefined {
  return PROVINCES.find((p) => p.name === name);
}

/** 直辖市/特别行政区本身即省级，直接沿用城市名 */
const PROVINCE_LEVEL_CITIES = new Set(["北京", "上海", "天津", "重庆", "香港", "澳门"]);

/**
 * 将旧版「城市名」出生地归一为省份名（兼容既有档案）。
 * 海外城市 / 自定义文本无法映射到国内省份时返回空串，交由用户重新选择。
 */
export function normalizeToProvince(value: string): string {
  if (!value) return "";
  if (findProvince(value)) return value;
  const city = findCity(value);
  if (!city) return "";
  const mapped = PROVINCE_LEVEL_CITIES.has(city.name) ? city.name : city.province ?? city.name;
  return findProvince(mapped) ? mapped : "";
}