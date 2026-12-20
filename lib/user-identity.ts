/**
 * 匿名用户身份（lib/user-identity.ts）
 * 本应用无登录体系，为每个浏览器分配一个持久化匿名 ID（HttpOnly Cookie，string），
 * 用于按用户隔离 AI 运行时配置（方案 B：每个用户各自配置密钥，互不覆盖）。
 *
 * 仅服务端 Route Handler 引用；ID 不暴露给客户端脚本，仅作为服务端密钥归属的键。
 *
 * 身份边界：此 string 型匿名 ID 仅用于服务端 AI 配置与任务隔离，
 * 与浏览器本地数据层（sql.js + IndexedDB）的 number 型 userId（lib/client.ts 的 LOCAL_USER_ID）
 * 相互独立、互不转换——本地业务数据天然按浏览器隔离，服务端只需隔离 AI 密钥。
 */
import { randomUUID } from "node:crypto";

/** Cookie 名称（HTTPOnly，浏览器脚本不可读） */
export const USER_COOKIE_NAME = "luckyday_uid";

/** Cookie 有效期：1 年（秒） */
const USER_COOKIE_MAX_AGE_SEC = 60 * 60 * 24 * 365;

/** 从 Cookie 头解析匿名用户 ID（无则返回 null） */
export function readUserId(cookieHeader: string | null): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === USER_COOKIE_NAME && rest.length > 0) {
      const value = rest.join("=");
      if (value) {
        try {
          return decodeURIComponent(value);
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

/** 生成新的匿名用户 ID */
export function generateUserId(): string {
  return randomUUID();
}

/** 生成 Set-Cookie 头（HttpOnly + SameSite=Lax，防脚本读取/篡改） */
export function serializeUserIdCookie(userId: string): string {
  return (
    `${USER_COOKIE_NAME}=${encodeURIComponent(userId)}` +
    `; Path=/; HttpOnly; SameSite=Lax; Max-Age=${USER_COOKIE_MAX_AGE_SEC}`
  );
}

/**
 * 解析请求中的用户 ID；不存在则生成新 ID，并返回待下发的 Set-Cookie。
 * 调用方在响应中写入 setCookie（非 null 时）即可完成身份落盘。
 */
export function resolveUserId(req: Request): { userId: string; setCookie: string | null } {
  const existing = readUserId(req.headers.get("cookie"));
  if (existing) return { userId: existing, setCookie: null };
  const userId = generateUserId();
  return { userId, setCookie: serializeUserIdCookie(userId) };
}