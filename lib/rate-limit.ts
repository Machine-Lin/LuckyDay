/**
 * 服务端内存限流器（lib/rate-limit.ts）
 * 仅服务端 Route Handler 使用：对 AI 中转接口（H1）做按客户端限流，
 * 防止部署上线后被无鉴权的公开接口白嫖 AI 额度。
 *
 * 采用「固定窗口」算法，内存 Map 存储；进程内单例。无登录体系时以客户端来源
 * （x-forwarded-for / x-real-ip，取首个 IP）作为限流维度；本机/无法识别时归入 "local"。
 *
 * 阈值可用环境变量覆盖：AI_RATE_LIMIT_MAX（窗口内最大次数）、
 * AI_RATE_LIMIT_WINDOW_MS（窗口毫秒数），默认 1 分钟 20 次。
 */

const DEFAULT_MAX = 20;
const DEFAULT_WINDOW_MS = 60_000;

interface WindowBucket {
  count: number;
  windowStart: number;
}

const buckets = new Map<string, WindowBucket>();

function getLimits(): { max: number; windowMs: number } {
  const max = Number(process.env.AI_RATE_LIMIT_MAX);
  const windowMs = Number(process.env.AI_RATE_LIMIT_WINDOW_MS);
  return {
    max: Number.isFinite(max) && max > 0 ? Math.floor(max) : DEFAULT_MAX,
    windowMs: Number.isFinite(windowMs) && windowMs > 0 ? Math.floor(windowMs) : DEFAULT_WINDOW_MS,
  };
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSec: number;
}

/** 检查某个客户端是否被限流；超出窗口阈值返回 allowed=false 与建议重试秒数 */
export function checkRateLimit(key: string, now = Date.now()): RateLimitResult {
  const { max, windowMs } = getLimits();
  const entry = buckets.get(key);

  if (!entry || now - entry.windowStart >= windowMs) {
    buckets.set(key, { count: 1, windowStart: now });
    return { allowed: true, remaining: max - 1, retryAfterSec: 0 };
  }

  if (entry.count >= max) {
    const retryAfterSec = Math.max(1, Math.ceil((entry.windowStart + windowMs - now) / 1000));
    return { allowed: false, remaining: 0, retryAfterSec };
  }

  entry.count += 1;
  return { allowed: true, remaining: max - entry.count, retryAfterSec: 0 };
}

/** 清理已过期窗口，避免内存无限增长（可在每个请求前轻量调用） */
export function pruneRateLimits(now = Date.now()): void {
  const { windowMs } = getLimits();
  for (const [key, entry] of buckets) {
    if (now - entry.windowStart >= windowMs) {
      buckets.delete(key);
    }
  }
}

/** 由请求头提取客户端来源标识（限流维度）；无法识别时回退 "local" */
export function getClientKey(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = req.headers.get("x-real-ip");
  if (realIp && realIp.trim()) return realIp.trim();
  return "local";
}