/**
 * 表现层共享常量与工具（lib/client.ts）
 * 供各页面/组件（client component）使用，仅浏览器侧运行。
 */

/**
 * 本地档案 ID（无登录体系）。
 * 业务数据（档案/运势/占卜/历史）存储于浏览器本地 IndexedDB（sql.js），
 * 每个浏览器即一个独立用户，本地库固定使用 id=1 作为唯一档案键。
 * 此 ID 仅用于本地数据层，与服务端 AI 配置的匿名用户 ID（HttpOnly Cookie，string，见 lib/user-identity.ts）相互独立。
 */
export const LOCAL_USER_ID = 1;

/**
 * 当前北京时间（Asia/Shanghai）日期，格式 YYYY-MM-DD。
 * 对齐《数据库设计文档》§5：运势日期统一为北京时间，00:00 换日。
 */
export function getBeijingToday(): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** 当前时间 ISO 8601（投币时间 flipTime，参与输入指纹） */
export function nowIso(): string {
  return new Date().toISOString();
}