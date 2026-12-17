/**
 * 服务层共享计算编排（services/calculation.ts）
 * 领域层确定性计算（黄历/八字/六爻/规则/知识库）的串联入口，供 fortune/divination 服务复用。
 * - computeReading：计算快照 + 规则结论 + 依据 + 输入指纹 + 版本快照
 * - 序列化/反序列化：报告 calculation_snapshot / rule_result / evidence_snapshot 字段映射
 */
import { calcHuangLi } from "@/domain/calendar";
import { calcBazi, type BirthProfile } from "@/domain/bazi";
import { calcLiuyao, type CoinFlip } from "@/domain/liuyao";
import { matchRules } from "@/domain/rules";
import { queryEvidence } from "@/domain/knowledge";
import type { Hexagram } from "@/domain/types";
import { generateFingerprint, CALENDAR_CALIBER } from "@/lib/fingerprint";
import { getCurrentVersions } from "@/lib/version";
import type { UserProfileRow } from "@/lib/db/types";
import type { CalculationSnapshot, ExplainInput, ReadingContext } from "./types";

/** 出生档案行 → 领域层 BirthProfile（对齐 FR-101~FR-104，缺失项不补造） */
export function toBirthProfile(row: UserProfileRow): BirthProfile {
  return {
    birthDate: row.birth_date ?? undefined,
    birthTime: row.birth_time ?? undefined,
    birthTimeMode: row.birth_time_mode ?? undefined,
    birthHourBranch: row.birth_hour_branch ?? undefined,
    birthPlace: row.birth_place ?? undefined,
    birthLongitude: row.birth_longitude ?? undefined,
    birthLatitude: row.birth_latitude ?? undefined,
    solarTime: row.solar_time ?? undefined,
    timezone: row.timezone ?? undefined,
    gender: row.gender ?? undefined,
  };
}

/** 卦象视图（去 flips，对齐 §4.3 Hexagram） */
export function toHexagram(liuyao: { original: string; changing: string; movingLines: number[] }): Hexagram {
  return {
    original: liuyao.original,
    changing: liuyao.changing,
    movingLines: liuyao.movingLines,
  };
}

/**
 * 确定性计算编排（L11~L15）
 * 黄历 → 八字（出生档案缺失时跳过）→ 六爻 → 规则匹配 → 知识库依据 → 输入指纹（FR-605）
 */
export async function computeReading(params: {
  userId: number;
  fortuneDate: string;
  flips: ReturnType<typeof calcLiuyao>["flips"];
  profile: UserProfileRow | null;
  divinationTopic?: string;
}): Promise<ReadingContext> {
  const { userId, fortuneDate, flips, profile, divinationTopic } = params;
  const profileVersion = profile ? profile.current_version : getCurrentVersions().profileVersion;
  // 版本快照携带实际出生档案版本（FR-707），保证指纹与快照一致
  const versions = { ...getCurrentVersions(), profileVersion };

  const huangli = calcHuangLi(fortuneDate, versions.calendarAlgo);
  const liuyao = calcLiuyao(flips);
  const hexagram = toHexagram(liuyao);

  // 出生档案缺失 → 不进行八字计算（FR-104），规则引擎按缺失处理
  let bazi;
  if (profile) {
    const birth = toBirthProfile(profile);
    const baziResult = calcBazi(birth);
    bazi = baziResult.missingItems.includes("出生日期缺失，无法排盘") ||
      baziResult.missingItems.includes("出生日期/时间无效，无法排盘")
      ? undefined
      : baziResult;
  }

  const ruleResult = matchRules({
    date: fortuneDate,
    huangli,
    bazi,
    liuyao,
  });

  const evidence = queryEvidence(ruleResult.hitRules.map((r) => r.ruleId));

  const inputFingerprint = await generateFingerprint({
    userId,
    fortuneDate,
    flips,
    caliber: CALENDAR_CALIBER,
    profileVersion,
    versions,
    divinationTopic,
  });

  const calculationSnapshot: CalculationSnapshot = { huangli, liuyao };
  if (bazi) calculationSnapshot.bazi = bazi;

  return {
    hexagram,
    fortuneResult: ruleResult.fortune,
    ruleResult,
    evidence,
    calculationSnapshot,
    inputFingerprint,
    profileVersion,
    versions,
  };
}

/** 由输入指纹 + 报告类型派生幂等 request_id（客户端与服务端一致） */
export async function deriveRequestId(fingerprint: string, reportType: "DAILY" | "DIVINATION"): Promise<string> {
  const data = new TextEncoder().encode(`${fingerprint}:${reportType}`);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/** 由确定性计算结果组装 AI 解读输入（fortune/divination 服务复用） */
export function toExplainInput(params: {
  userId: number;
  reportType: "DAILY" | "DIVINATION";
  fortuneDate: string;
  flips: CoinFlip[];
  reading: ReadingContext;
  requestId?: string;
  reportId?: number;
  divinationTopic?: string;
}): ExplainInput {
  return {
    userId: params.userId,
    reportType: params.reportType,
    fortuneDate: params.fortuneDate,
    flips: params.flips,
    hexagram: params.reading.hexagram,
    fortuneResult: params.reading.fortuneResult,
    evidence: params.reading.evidence,
    promptVersion: params.reading.versions.prompt,
    versions: params.reading.versions,
    requestId: params.requestId,
    reportId: params.reportId,
    divinationTopic: params.divinationTopic,
    bazi: params.reading.calculationSnapshot.bazi,
  };
}

/** 反序列化投币数据（容错：损坏时返回空数组） */
export function deserializeFlips(json: string): CoinFlip[] {
  try {
    const parsed = JSON.parse(json) as CoinFlip[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/** 序列化计算快照 */
export function serializeCalculation(snapshot: CalculationSnapshot): string {
  return JSON.stringify(snapshot);
}

/** 反序列化计算快照（容错：损坏时返回空快照，保证展示层不崩溃） */
export function deserializeCalculation(json: string): CalculationSnapshot {
  try {
    const parsed = JSON.parse(json) as CalculationSnapshot;
    return {
      huangli: parsed.huangli ?? { solarDate: "", lunarDate: "", ganzhi: { year: "", month: "", day: "" }, yi: [], ji: [] },
      bazi: parsed.bazi,
      liuyao: parsed.liuyao ?? { original: "", changing: "", movingLines: [], flips: [] },
    };
  } catch {
    return {
      huangli: { solarDate: "", lunarDate: "", ganzhi: { year: "", month: "", day: "" }, yi: [], ji: [] },
      liuyao: { original: "", changing: "", movingLines: [], flips: [] },
    };
  }
}

/** 序列化规则结论 */
export function serializeRuleResult(ruleResult: ReadingContext["ruleResult"]): string {
  return JSON.stringify(ruleResult);
}

/** 反序列化规则结论（容错） */
export function deserializeRuleResult(json: string): ReadingContext["ruleResult"] {
  try {
    return JSON.parse(json) as ReadingContext["ruleResult"];
  } catch {
    return {
      fortune: { overall: "", career: "", study: "", finance: "", relationships: "", travel: "" },
      hitRules: [],
    };
  }
}

/** 序列化依据快照 */
export function serializeEvidence(evidence: ReadingContext["evidence"]): string {
  return JSON.stringify(evidence);
}

/** 反序列化依据快照（容错） */
export function deserializeEvidence(json: string): ReadingContext["evidence"] {
  try {
    return JSON.parse(json) as ReadingContext["evidence"];
  } catch {
    return [];
  }
}