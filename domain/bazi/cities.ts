/**
 * 出生地城市经纬度数据集（领域层）
 * 供档案页选择出生地并自动计算真太阳时；经度东经为正、纬度北纬为正。
 * 覆盖国内主要城市及部分海外城市，纯静态、无网络依赖。
 */

export interface City {
  name: string; // 城市名（档案 birth_place 存此值）
  province?: string; // 省/区（展示用）
  longitude: number; // 经度（东经为正）
  latitude: number; // 纬度（北纬为正）
}

export const CITIES: City[] = [
  { name: "北京", province: "直辖市", longitude: 116.41, latitude: 39.9 },
  { name: "上海", province: "直辖市", longitude: 121.47, latitude: 31.23 },
  { name: "天津", province: "直辖市", longitude: 117.2, latitude: 39.08 },
  { name: "重庆", province: "直辖市", longitude: 106.55, latitude: 29.56 },
  { name: "广州", province: "广东", longitude: 113.26, latitude: 23.13 },
  { name: "深圳", province: "广东", longitude: 114.06, latitude: 22.55 },
  { name: "杭州", province: "浙江", longitude: 120.16, latitude: 30.29 },
  { name: "南京", province: "江苏", longitude: 118.78, latitude: 32.06 },
  { name: "武汉", province: "湖北", longitude: 114.31, latitude: 30.59 },
  { name: "成都", province: "四川", longitude: 104.07, latitude: 30.57 },
  { name: "西安", province: "陕西", longitude: 108.94, latitude: 34.34 },
  { name: "长沙", province: "湖南", longitude: 112.94, latitude: 28.23 },
  { name: "郑州", province: "河南", longitude: 113.63, latitude: 34.75 },
  { name: "济南", province: "山东", longitude: 117.12, latitude: 36.65 },
  { name: "青岛", province: "山东", longitude: 120.38, latitude: 36.07 },
  { name: "沈阳", province: "辽宁", longitude: 123.43, latitude: 41.8 },
  { name: "大连", province: "辽宁", longitude: 121.61, latitude: 38.91 },
  { name: "长春", province: "吉林", longitude: 125.32, latitude: 43.82 },
  { name: "哈尔滨", province: "黑龙江", longitude: 126.53, latitude: 45.8 },
  { name: "石家庄", province: "河北", longitude: 114.51, latitude: 38.04 },
  { name: "太原", province: "山西", longitude: 112.55, latitude: 37.87 },
  { name: "呼和浩特", province: "内蒙古", longitude: 111.75, latitude: 40.84 },
  { name: "合肥", province: "安徽", longitude: 117.23, latitude: 31.82 },
  { name: "福州", province: "福建", longitude: 119.3, latitude: 26.08 },
  { name: "厦门", province: "福建", longitude: 118.09, latitude: 24.48 },
  { name: "南昌", province: "江西", longitude: 115.86, latitude: 28.68 },
  { name: "南宁", province: "广西", longitude: 108.37, latitude: 22.82 },
  { name: "海口", province: "海南", longitude: 110.2, latitude: 20.04 },
  { name: "昆明", province: "云南", longitude: 102.83, latitude: 24.88 },
  { name: "贵阳", province: "贵州", longitude: 106.63, latitude: 26.65 },
  { name: "兰州", province: "甘肃", longitude: 103.83, latitude: 36.06 },
  { name: "西宁", province: "青海", longitude: 101.78, latitude: 36.62 },
  { name: "银川", province: "宁夏", longitude: 106.23, latitude: 38.49 },
  { name: "乌鲁木齐", province: "新疆", longitude: 87.62, latitude: 43.83 },
  { name: "拉萨", province: "西藏", longitude: 91.11, latitude: 29.66 },
  { name: "香港", province: "特别行政区", longitude: 114.17, latitude: 22.32 },
  { name: "澳门", province: "特别行政区", longitude: 113.55, latitude: 22.2 },
  { name: "台北", province: "台湾", longitude: 121.56, latitude: 25.03 },
  { name: "东京", province: "日本", longitude: 139.69, latitude: 35.69 },
  { name: "首尔", province: "韩国", longitude: 126.98, latitude: 37.57 },
  { name: "新加坡", province: "新加坡", longitude: 103.82, latitude: 1.35 },
  { name: "曼谷", province: "泰国", longitude: 100.5, latitude: 13.76 },
  { name: "伦敦", province: "英国", longitude: -0.13, latitude: 51.51 },
  { name: "巴黎", province: "法国", longitude: 2.35, latitude: 48.86 },
  { name: "纽约", province: "美国", longitude: -74.01, latitude: 40.71 },
  { name: "洛杉矶", province: "美国", longitude: -118.24, latitude: 34.05 },
  { name: "悉尼", province: "澳大利亚", longitude: 151.21, latitude: -33.87 },
  { name: "奥克兰", province: "新西兰", longitude: 174.76, latitude: -36.85 },
];

/** 按城市名查找（精确匹配） */
export function findCity(name: string): City | undefined {
  return CITIES.find((c) => c.name === name);
}