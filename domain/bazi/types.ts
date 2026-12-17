/**
 * 八字领域类型（对齐 user_profiles 表结构 & FR-101~FR-104）
 */

/** 出生时间输入模式：精确时分 / 模糊时辰区间 */
export type BirthTimeMode = "PRECISE" | "FUZZY";

/** 出生档案（对齐 user_profiles，FR-101~FR-104） */
export interface BirthProfile {
  birthDate?: string; // 出生日期 YYYY-MM-DD
  birthTime?: string; // 精确模式：出生地当地钟表时间 HH:mm[:ss]
  birthTimeMode?: BirthTimeMode; // 出生时间输入模式，缺省 PRECISE
  birthHourBranch?: string; // 模糊模式：时辰地支（子~亥）
  birthPlace?: string; // 出生地（「省/市/区县」完整路径，用户最新口径）
  birthLongitude?: number; // 出生地经度（东经为正，用于真太阳时校正）
  birthLatitude?: number; // 出生地纬度（北纬为正）
  solarTime?: string; // 已计算的真太阳时 HH:mm（精确模式且出生地已知时）
  timezone?: string; // 出生地时区（如 Asia/Shanghai）
  gender?: "MALE" | "FEMALE" | "UNKNOWN"; // 必填；缺失不计算顺逆大运（FR-103）
}

/** 单柱 */
export interface Pillar {
  stem: string; // 天干
  branch: string; // 地支
  hiddenStems?: string[]; // 地支藏干
}

/** 八字计算结果（对齐 FR-502 依据展示字段） */
export interface BaziResult {
  pillars: {
    year?: Pillar; // 年柱
    month?: Pillar; // 月柱
    day?: Pillar; // 日柱
    hour?: Pillar; // 时柱（birth_time 缺失时无法计算，FR-104）
  };
  tenGods?: string[]; // 十神（天干十神）
  hiddenTenGods?: string[]; // 地支藏干十神（单独暴露，FR-502）
  fiveElements?: Record<string, number>; // 五行分布
  relations?: string[]; // 冲合刑害
  dayMaster: string; // 日主
  missingItems: string[]; // 无法计算的项目标注（FR-506）
  fortuneCycle?: string; // 大运流年（gender 缺失时不计算顺逆，FR-103）
}