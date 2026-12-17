/**
 * 输入指纹生成（lib/fingerprint.ts）
 * FR-605：由「用户 ID + 运势日期 + 投币数据 + 历法计算口径 + 出生档案版本 +
 * 各算法/规则/知识库版本」经稳定哈希（SHA-256）生成。
 * 用途：缓存键 + 幂等标识（FR-606、FR-607）。
 */
import type { CoinFlip } from "@/domain/liuyao";
import type { VersionSnapshot } from "./version";

/** 历法计算口径（FR-605、数据库设计文档 §1.6） */
export const CALENDAR_CALIBER = {
  /** 换日口径：北京时间 Asia/Shanghai，子正（00:00）换日 */
  dayBoundary: "Asia/Shanghai-midnight",
  /** 出生时间口径：输入当地法定（钟表）时间，排盘时按真太阳时校正（FR-102） */
  birthTime: "local-legal-time",
} as const;

/** 指纹输入要素（FR-605） */
export interface FingerprintInput {
  userId: number;
  fortuneDate: string; // 运势日期（北京时间 YYYY-MM-DD）
  flips: CoinFlip[]; // 投币数据（六次正反面/阴阳爻/起卦时间）
  caliber: typeof CALENDAR_CALIBER; // 历法计算口径
  profileVersion: number; // 出生档案版本（FR-105）
  versions: VersionSnapshot; // 算法/规则/知识库版本
  divinationTopic?: string; // 专项占卜所问事项（区分同一卦象的不同所问）
}

/**
 * 生成输入指纹（SHA-256 稳定哈希）
 * 相同输入 → 相同指纹；任一要素变化 → 指纹变化。
 */
export async function generateFingerprint(
  input: FingerprintInput
): Promise<string> {
  // 序列化时保持字段顺序稳定，确保确定性
  const canonical = JSON.stringify({
    userId: input.userId,
    fortuneDate: input.fortuneDate,
    flips: input.flips.map((f) => ({
      index: f.index,
      side: f.side,
      yinYang: f.yinYang,
      moving: f.moving,
      flipTime: f.flipTime,
    })),
    caliber: input.caliber,
    profileVersion: input.profileVersion,
    versions: input.versions,
    divinationTopic: input.divinationTopic ?? "",
  });

  const data = new TextEncoder().encode(canonical);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}