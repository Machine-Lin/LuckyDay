/**
 * 六爻引擎（领域层，L13）
 * calcLiuyao：六爻计算（FR-503）—— 本卦/变卦/动爻
 * 确定性：同一份投币数据在相同算法版本下产生相同结果（FR-604）。
 *
 * 投币语义（传统三枚硬币法，已确认）：
 * 每爻掷三枚硬币，三枚正反面决定四象：
 * - 3 正 = 老阳（阳爻，动爻）
 * - 2 正 1 反 = 少阳（阳爻，静爻）
 * - 1 正 2 反 = 少阴（阴爻，静爻）
 * - 3 反 = 老阴（阴爻，动爻）
 * 共六次投币得六爻（自下而上：初爻→上爻）。
 * 动爻所在爻位阴阳反转（老阳→阴，老阴→阳）得变卦。
 */

import { HEXAGRAMS, findHexagramByTrigrams, TRIGRAM_BITS } from "./hexagrams";
import type { CoinFlip } from "../types";
import { VERSIONS, VERSION_TYPE } from "@/lib/version";

// re-export 领域共享类型（供 services/lib 使用，如 `import type { CoinFlip } from "@/domain/liuyao"`）
export type { CoinFlip } from "../types";

/** 六爻计算结果（对齐 FR-503 依据展示字段） */
export interface LiuyaoResult {
  original: string; // 本卦
  changing: string; // 变卦
  movingLines: number[]; // 动爻（爻位从下往上 1~6）
  flips: CoinFlip[]; // 六次投币记录（固定原始输入 FR-603）
}

/** 六爻算法版本（对齐 system_versions LIUYAO_ALGO） */
export const LIUYAO_ALGO_VERSION = VERSIONS[VERSION_TYPE.LIUYAO_ALGO];

/** 卦名别名表：将常见异名（如「山火贲」）映射到标准卦名 */
const HEXAGRAM_ALIAS: Record<string, string> = {
  山火贲: "贲",
  火雷噬嗑: "噬嗑",
  泽雷随: "随",
  山风蛊: "蛊",
  地泽临: "临",
  风地观: "观",
  火雷筮盍: "噬嗑",
};

/** 获取卦名规范形式（含别名归一） */
function normalizeHexagramName(name: string): string {
  return HEXAGRAM_ALIAS[name] ?? name;
}

/**
 * 六爻计算（L13）
 * @param flips 六次投币数据（三枚硬币法，index 1~6 自下而上）
 * @returns 本卦/变卦/动爻
 */
export function calcLiuyao(flips: CoinFlip[]): LiuyaoResult {
  if (!flips || flips.length !== 6) {
    throw new Error("calcLiuyao: 需要恰好六次投币数据（六爻）");
  }
  // 按 index 排序（1~6 自下而上）
  const sorted = [...flips].sort((a, b) => a.index - b.index);
  // 校验 index 连续 1~6
  for (let i = 0; i < 6; i++) {
    if (sorted[i].index !== i + 1) {
      throw new Error("calcLiuyao: 投币 index 必须为 1~6 且不重复");
    }
  }

  // 本卦六爻（自下而上）：1=阳爻（—），0=阴爻（--）
  const lines: (1 | 0)[] = sorted.map((f) =>
    f.yinYang === "YANG" ? 1 : 0
  );
  // 动爻（老阳/老阴）
  const movingLines: number[] = sorted
    .filter((f) => f.moving)
    .map((f) => f.index);

  // 下卦 = 初爻、二爻、三爻（自下而上）；上卦 = 四爻、五爻、上爻
  const lower = [lines[0], lines[1], lines[2]] as [number, number, number];
  const upper = [lines[3], lines[4], lines[5]] as [number, number, number];

  // 由三爻位找八卦名
  const lowerName = findTrigramName(lower);
  const upperName = findTrigramName(upper);
  const originalDef = findHexagramByTrigrams(upperName, lowerName);
  if (!originalDef) {
    throw new Error("calcLiuyao: 无法定位本卦");
  }
  const original = originalDef.name;

  // 变卦：动爻阴阳反转
  const changedLines = lines.map((v, i) =>
    movingLines.includes(i + 1) ? (v === 1 ? 0 : 1) : v
  ) as (1 | 0)[];
  const changedLower = [changedLines[0], changedLines[1], changedLines[2]] as [
    number,
    number,
    number,
  ];
  const changedUpper = [changedLines[3], changedLines[4], changedLines[5]] as [
    number,
    number,
    number,
  ];
  const changedLowerName = findTrigramName(changedLower);
  const changedUpperName = findTrigramName(changedUpper);
  const changedDef = findHexagramByTrigrams(changedUpperName, changedLowerName);
  const changing = changedDef ? changedDef.name : original;

  return {
    original: normalizeHexagramName(original),
    changing: normalizeHexagramName(changing),
    movingLines,
    flips: sorted,
  };
}

/** 由三爻位（自下而上，1=阳，0=阴）查找八卦名 */
function findTrigramName(
  lines: [number, number, number]
): keyof typeof TRIGRAM_BITS {
  const found = (Object.keys(TRIGRAM_BITS) as (keyof typeof TRIGRAM_BITS)[]).find(
    (k) => {
      const bits = TRIGRAM_BITS[k];
      return bits[0] === lines[0] && bits[1] === lines[1] && bits[2] === lines[2];
    }
  );
  if (!found) {
    throw new Error("calcLiuyao: 无法定位三爻卦");
  }
  return found;
}

/** 由投币记录生成 CoinFlip（三枚硬币法，供前端/随机投币使用） */
export function buildCoinFlip(
  index: number,
  threeSides: ("HEADS" | "TAILS")[],
  flipTime: string
): CoinFlip {
  const heads = threeSides.filter((s) => s === "HEADS").length;
  // 3 正 = 老阳（动）；2 正 = 少阳；1 正 = 少阴；0 正 = 老阴（动）
  const yinYang: "YIN" | "YANG" = heads >= 2 ? "YANG" : "YIN";
  const moving = heads === 3 || heads === 0;
  const side: "HEADS" | "TAILS" = heads >= 2 ? "HEADS" : "TAILS";
  return { index, side, yinYang, moving, flipTime };
}