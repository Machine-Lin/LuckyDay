/**
 * 六爻引擎单元测试（domain/liuyao）
 * 覆盖：三枚硬币法四象、动爻识别、变卦生成、输入校验。
 */
import { describe, it, expect } from "vitest";
import { calcLiuyao, buildCoinFlip } from "./index";
import type { CoinFlip } from "../types";

/** 由三枚硬币正反构造 CoinFlip */
function flip(
  index: number,
  sides: ("HEADS" | "TAILS")[],
  flipTime = "2025-01-01T00:00:00+08:00"
): CoinFlip {
  return buildCoinFlip(index, sides, flipTime);
}

describe("buildCoinFlip（三枚硬币法四象）", () => {
  it("3 正 = 老阳（YANG + 动爻）", () => {
    const f = buildCoinFlip(1, ["HEADS", "HEADS", "HEADS"], "t");
    expect(f.yinYang).toBe("YANG");
    expect(f.moving).toBe(true);
    expect(f.side).toBe("HEADS");
  });

  it("2 正 1 反 = 少阳（YANG + 静爻）", () => {
    const f = buildCoinFlip(1, ["HEADS", "HEADS", "TAILS"], "t");
    expect(f.yinYang).toBe("YANG");
    expect(f.moving).toBe(false);
    expect(f.side).toBe("HEADS");
  });

  it("1 正 2 反 = 少阴（YIN + 静爻）", () => {
    const f = buildCoinFlip(1, ["HEADS", "TAILS", "TAILS"], "t");
    expect(f.yinYang).toBe("YIN");
    expect(f.moving).toBe(false);
    expect(f.side).toBe("TAILS");
  });

  it("3 反 = 老阴（YIN + 动爻）", () => {
    const f = buildCoinFlip(1, ["TAILS", "TAILS", "TAILS"], "t");
    expect(f.yinYang).toBe("YIN");
    expect(f.moving).toBe(true);
    expect(f.side).toBe("TAILS");
  });
});

describe("calcLiuyao（六爻成卦）", () => {
  it("全部少阳（六阳爻）→ 乾卦，无动爻，变卦=本卦", () => {
    const flips = [
      flip(1, ["HEADS", "HEADS", "TAILS"]),
      flip(2, ["HEADS", "HEADS", "TAILS"]),
      flip(3, ["HEADS", "HEADS", "TAILS"]),
      flip(4, ["HEADS", "HEADS", "TAILS"]),
      flip(5, ["HEADS", "HEADS", "TAILS"]),
      flip(6, ["HEADS", "HEADS", "TAILS"]),
    ];
    const r = calcLiuyao(flips);
    expect(r.original).toBe("乾");
    expect(r.changing).toBe("乾");
    expect(r.movingLines).toEqual([]);
  });

  it("全部少阴（六阴爻）→ 坤卦", () => {
    const flips = [
      flip(1, ["HEADS", "TAILS", "TAILS"]),
      flip(2, ["HEADS", "TAILS", "TAILS"]),
      flip(3, ["HEADS", "TAILS", "TAILS"]),
      flip(4, ["HEADS", "TAILS", "TAILS"]),
      flip(5, ["HEADS", "TAILS", "TAILS"]),
      flip(6, ["HEADS", "TAILS", "TAILS"]),
    ];
    const r = calcLiuyao(flips);
    expect(r.original).toBe("坤");
    expect(r.changing).toBe("坤");
    expect(r.movingLines).toEqual([]);
  });

  it("下三阳上三阴 → 泰卦（上坤下乾）", () => {
    // 下卦三阳 = 乾，上卦三阴 = 坤 → 地天泰（上坤下乾）
    const flips = [
      flip(1, ["HEADS", "HEADS", "TAILS"]),
      flip(2, ["HEADS", "HEADS", "TAILS"]),
      flip(3, ["HEADS", "HEADS", "TAILS"]),
      flip(4, ["HEADS", "TAILS", "TAILS"]),
      flip(5, ["HEADS", "TAILS", "TAILS"]),
      flip(6, ["HEADS", "TAILS", "TAILS"]),
    ];
    const r = calcLiuyao(flips);
    expect(r.original).toBe("泰"); // 上坤下乾 = 地天泰
    expect(r.movingLines).toEqual([]);
  });

  it("初爻老阳（动）→ 乾变姤（姤：天风，初爻变阴）", () => {
    const flips = [
      flip(1, ["HEADS", "HEADS", "HEADS"]), // 老阳 动
      flip(2, ["HEADS", "HEADS", "TAILS"]),
      flip(3, ["HEADS", "HEADS", "TAILS"]),
      flip(4, ["HEADS", "HEADS", "TAILS"]),
      flip(5, ["HEADS", "HEADS", "TAILS"]),
      flip(6, ["HEADS", "HEADS", "TAILS"]),
    ];
    const r = calcLiuyao(flips);
    expect(r.original).toBe("乾");
    expect(r.movingLines).toEqual([1]);
    expect(r.changing).toBe("姤"); // 乾初爻变阴 → 天风姤（巽下乾上）
  });

  it("动爻多于一爻 → 变卦正确", () => {
    const flips = [
      flip(1, ["HEADS", "HEADS", "HEADS"]), // 老阳 动 → 变阴
      flip(2, ["HEADS", "TAILS", "TAILS"]), // 少阴 静
      flip(3, ["TAILS", "TAILS", "TAILS"]), // 老阴 动 → 变阳
      flip(4, ["HEADS", "HEADS", "TAILS"]), // 少阳 静
      flip(5, ["HEADS", "HEADS", "TAILS"]), // 少阳 静
      flip(6, ["HEADS", "HEADS", "TAILS"]), // 少阳 静
    ];
    const r = calcLiuyao(flips);
    expect(r.movingLines).toEqual([1, 3]);
    // 下卦：初爻阳变阴、二爻阴、三爻阴变阳 → 阴阴阳 = 艮
    // 上卦：阳阳阳 = 乾 → 上乾下艮 = 遁（天山遁）
    expect(r.changing).toBe("遁");
  });

  it("投币数据不足 6 次 → 抛错", () => {
    expect(() => calcLiuyao([flip(1, ["HEADS", "HEADS", "TAILS"])])).toThrow();
  });

  it("index 不连续 → 抛错", () => {
    const flips = [
      flip(1, ["HEADS", "HEADS", "TAILS"]),
      flip(2, ["HEADS", "HEADS", "TAILS"]),
      flip(3, ["HEADS", "HEADS", "TAILS"]),
      flip(4, ["HEADS", "HEADS", "TAILS"]),
      flip(6, ["HEADS", "HEADS", "TAILS"]),
      flip(7, ["HEADS", "HEADS", "TAILS"]),
    ];
    expect(() => calcLiuyao(flips)).toThrow();
  });

  it("确定性：同一投币数据两次计算结果一致", () => {
    const flips = [
      flip(1, ["HEADS", "HEADS", "HEADS"]),
      flip(2, ["HEADS", "TAILS", "TAILS"]),
      flip(3, ["TAILS", "TAILS", "TAILS"]),
      flip(4, ["HEADS", "HEADS", "TAILS"]),
      flip(5, ["HEADS", "HEADS", "TAILS"]),
      flip(6, ["HEADS", "HEADS", "TAILS"]),
    ];
    const r1 = calcLiuyao(flips);
    const r2 = calcLiuyao(flips);
    expect(r1).toEqual(r2);
  });
});
