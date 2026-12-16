/**
 * 真太阳时计算（领域层，供八字排盘 calcBazi 与档案页复用）
 * 真太阳时 = 当地钟表时间 + (出生地经度 − 时区中央经线) × 4 分钟 + 均时差。
 * 纯函数化、确定性、无网络依赖（FR-604）。
 */

/** 常用时区中央经线（东经为正，单位：度）。未列出的时区回退到东八区 120°。 */
export const TIMEZONE_MERIDIANS: Record<string, number> = {
  "Asia/Shanghai": 120,
  "Asia/Hong_Kong": 120,
  "Asia/Macau": 120,
  "Asia/Taipei": 120,
  "Asia/Singapore": 120,
  "Asia/Kuala_Lumpur": 120,
  "Asia/Tokyo": 135,
  "Asia/Seoul": 135,
  "Asia/Bangkok": 105,
  "Asia/Jakarta": 105,
  "Asia/Dubai": 60,
  "Europe/London": 0,
  "Europe/Paris": 15,
  "Europe/Berlin": 15,
  "Europe/Madrid": 15,
  "America/New_York": -75,
  "America/Chicago": -90,
  "America/Denver": -105,
  "America/Los_Angeles": -120,
  "Australia/Sydney": 150,
  "Pacific/Auckland": 180,
};

/** 默认时区中央经线：中国标准时间（东八区） */
export const DEFAULT_TIMEZONE_MERIDIAN = 120;

export interface SolarTimeInput {
  birthDate: string; // 出生日期 YYYY-MM-DD
  birthTime: string; // 出生时间 HH:mm 或 HH:mm:ss（当地钟表时间）
  longitude: number; // 出生地经度（东经为正，西经为负）
  timezoneMeridian?: number; // 时区中央经线，缺省 120（东八区）
}

export interface SolarTimeResult {
  solarDate: string; // 校正后的日期 YYYY-MM-DD（跨日时自动进位/退位）
  solarTime: string; // 校正后的时间 HH:mm
  offsetMinutes: number; // 校正偏移量（分钟，可为负）
}

/** 年内第几天（1-365/366，UTC 口径，避免本地时区干扰） */
function dayOfYear(year: number, month: number, day: number): number {
  const date = new Date(Date.UTC(year, month - 1, day));
  const start = new Date(Date.UTC(year, 0, 0));
  return Math.round((date.getTime() - start.getTime()) / 86_400_000);
}

/** 均时差（equation of time，分钟）：平太阳时与真太阳时的差值，标准近似公式 */
function equationOfTime(year: number, month: number, day: number): number {
  const n = dayOfYear(year, month, day);
  const b = (2 * Math.PI * (n - 81)) / 364;
  return 9.87 * Math.sin(2 * b) - 7.53 * Math.cos(b) - 1.5 * Math.sin(b);
}

function formatUtcDate(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** 根据时区名取中央经线，未知时区回退东八区 */
export function getTimezoneMeridian(timezone?: string | null): number {
  if (timezone && TIMEZONE_MERIDIANS[timezone] !== undefined) {
    return TIMEZONE_MERIDIANS[timezone];
  }
  return DEFAULT_TIMEZONE_MERIDIAN;
}

/** 计算真太阳时（纯函数） */
export function computeSolarTime(input: SolarTimeInput): SolarTimeResult {
  const [y, m, d] = input.birthDate.split("-").map(Number);
  const timeParts = input.birthTime.split(":").map(Number);
  const hh = timeParts[0] ?? 0;
  const mm = timeParts[1] ?? 0;
  const ss = timeParts[2] ?? 0;
  const meridian = input.timezoneMeridian ?? DEFAULT_TIMEZONE_MERIDIAN;

  const eot = equationOfTime(y, m, d);
  const longitudeOffset = (input.longitude - meridian) * 4;
  const offsetMinutes = Math.round(longitudeOffset + eot);

  const totalMinutes = hh * 60 + mm + ss / 60 + offsetMinutes;
  const dayRoll = Math.floor(totalMinutes / 1440);
  const normalized = ((totalMinutes % 1440) + 1440) % 1440;
  const solarHour = Math.floor(normalized / 60);
  const solarMinute = Math.floor(normalized % 60);

  let solarDate = input.birthDate;
  if (dayRoll !== 0) {
    const base = new Date(Date.UTC(y, m - 1, d));
    base.setUTCDate(base.getUTCDate() + dayRoll);
    solarDate = formatUtcDate(base);
  }

  return {
    solarDate,
    solarTime: `${String(solarHour).padStart(2, "0")}:${String(solarMinute).padStart(2, "0")}`,
    offsetMinutes,
  };
}