"use client";

import { useState } from "react";
import { buildCoinFlip, type CoinFlip } from "@/domain/liuyao";
import { nowIso } from "@/lib/client";

type CoinSide = "HEADS" | "TAILS";

/**
 * 单次投币组件（《需求规格说明书》§2.4.2「投币」按钮）
 * 一次投币 = 三枚硬币同抛，自下而上记第 index 爻。
 * - MANUAL：手动切换三枚硬币正反后「落定」
 * - RANDOM：点击「投第 N 爻」随机抛掷（FR-207）
 * 动效：硬币翻转/落定（§4.1）
 */
export default function CoinFlipButton({
  index,
  mode,
  disabled,
  onFlip,
}: {
  index: number;
  mode: "MANUAL" | "RANDOM";
  disabled?: boolean;
  onFlip: (flip: CoinFlip) => void;
}) {
  const [sides, setSides] = useState<CoinSide[]>(["HEADS", "HEADS", "HEADS"]);
  const [tossing, setTossing] = useState(false);

  const commit = (three: CoinSide[]) => onFlip(buildCoinFlip(index, three, nowIso()));

  const toss = () => {
    if (tossing || disabled) return;
    setTossing(true);
    const three: CoinSide[] = Array.from({ length: 3 }, () =>
      Math.random() < 0.5 ? "HEADS" : "TAILS",
    );
    setSides(three);
    window.setTimeout(() => {
      setTossing(false);
      commit(three);
    }, 420);
  };

  const toggle = (i: number) => {
    if (mode !== "MANUAL" || disabled || tossing) return;
    setSides((prev) => prev.map((v, j) => (j === i ? (v === "HEADS" ? "TAILS" : "HEADS") : v)));
  };

  return (
    <div className="flex items-center gap-3">
      <div className="flex gap-1.5">
        {sides.map((s, i) => (
          <button
            key={i}
            type="button"
            onClick={() => toggle(i)}
            disabled={mode === "RANDOM" || disabled}
            className={`coin h-9 w-9 rounded-full border text-sm font-medium transition-colors
              ${s === "HEADS" ? "border-gold bg-[#f7efdf] text-ink" : "border-ink/20 bg-white text-ink"}
              ${tossing ? "coin-toss" : ""}
              ${mode === "RANDOM" || disabled ? "cursor-default" : "cursor-pointer"}`}
            aria-label={s === "HEADS" ? "正面" : "反面"}
          >
            {s === "HEADS" ? "正" : "反"}
          </button>
        ))}
      </div>
      {mode === "RANDOM" ? (
        <button
          type="button"
          onClick={toss}
          disabled={disabled || tossing}
          className="rounded-md bg-ink px-3 py-1.5 text-sm text-white hover:opacity-90 disabled:opacity-50"
        >
          投第 {index} 爻
        </button>
      ) : (
        <button
          type="button"
          onClick={() => commit(sides)}
          disabled={disabled}
          className="rounded-md bg-ink px-3 py-1.5 text-sm text-white hover:opacity-90 disabled:opacity-50"
        >
          落定
        </button>
      )}
    </div>
  );
}