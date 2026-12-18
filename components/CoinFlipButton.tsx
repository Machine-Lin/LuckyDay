"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { buildCoinFlip, type CoinFlip } from "@/domain/liuyao";
import { nowIso } from "@/lib/client";

type CoinSide = "HEADS" | "TAILS";
type CoinStatus = "idle" | "shaking" | "settled";

/** 单枚硬币摇动时长（ms），比原 420ms 更长，以突出正反摇动过程 */
export const COIN_SHAKE_MS = 800;
/** 相邻硬币依次开始摇动的间隔（ms），实现结果从左往右逐个出现 */
export const COIN_STAGGER_MS = 350;
/** 最后一枚落定后到提交结果的缓冲（ms） */
export const COIN_SETTLE_MS = 150;

const ALL_IDLE: CoinStatus[] = ["idle", "idle", "idle"];

/**
 * 单次投币组件（《需求规格说明书》§2.4.2「投币」按钮）
 * 一次投币 = 三枚硬币同抛，自下而上记第 index 爻。
 * - MANUAL：手动切换三枚硬币正反后「落定」
 * - RANDOM：点击「投第 N 爻」随机抛掷（FR-207）
 * 动效：三枚硬币从左往右依次「正反摇动」后落定（§4.1）。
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
  const [statuses, setStatuses] = useState<CoinStatus[]>(ALL_IDLE);
  const [tossing, setTossing] = useState(false);
  const timers = useRef<number[]>([]);

  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach((id) => window.clearTimeout(id));
  }, []);

  const commit = (three: CoinSide[]) => onFlip(buildCoinFlip(index, three, nowIso()));

  const toss = () => {
    if (tossing || disabled) return;
    setTossing(true);
    timers.current = [];
    const three: CoinSide[] = Array.from({ length: 3 }, () =>
      Math.random() < 0.5 ? "HEADS" : "TAILS",
    );

    three.forEach((side, i) => {
      // 从左往右依次开始摇动：开始摇动时即确定最终正反，摇动结束自然落在该面
      timers.current.push(
        window.setTimeout(() => {
          setSides((prev) => prev.map((v, j) => (j === i ? side : v)));
          setStatuses((prev) => prev.map((v, j) => (j === i ? "shaking" : v)));
        }, i * COIN_STAGGER_MS),
      );
      // 摇动结束 → 落定（移除摇动类，静态朝向即为最终正反）
      timers.current.push(
        window.setTimeout(() => {
          setStatuses((prev) => prev.map((v, j) => (j === i ? "settled" : v)));
        }, i * COIN_STAGGER_MS + COIN_SHAKE_MS),
      );
    });

    // 全部落定后提交结果
    timers.current.push(
      window.setTimeout(() => {
        setTossing(false);
        commit(three);
      }, (three.length - 1) * COIN_STAGGER_MS + COIN_SHAKE_MS + COIN_SETTLE_MS),
    );
  };

  const toggle = (i: number) => {
    if (mode !== "MANUAL" || disabled || tossing) return;
    setSides((prev) =>
      prev.map((v, j) => (j === i ? (v === "HEADS" ? "TAILS" : "HEADS") : v)),
    );
  };

  return (
    <div className="flex flex-wrap items-center gap-3">
      <div className="flex gap-1.5">
        {sides.map((s, i) => (
          <button
            key={i}
            type="button"
            onClick={() => toggle(i)}
            disabled={mode === "RANDOM" || disabled}
            aria-label={s === "HEADS" ? "正面" : "反面"}
            className={`coin h-9 w-9 border text-sm transition-colors
              ${s === "HEADS" ? "border-night bg-night text-night-text" : "border-rule bg-transparent text-ink"}
              ${statuses[i] === "shaking" ? "is-shaking" : ""}
              ${mode === "RANDOM" || disabled ? "cursor-default" : "cursor-pointer"}`}
          >
            <span
              className="coin-inner"
              style={
                {
                  "--final-rot": s === "HEADS" ? "0deg" : "180deg",
                  "--shake-duration": `${COIN_SHAKE_MS}ms`,
                } as CSSProperties
              }
            >
              <span className="coin-face coin-face-front">正</span>
              <span className="coin-face coin-face-back">反</span>
            </span>
          </button>
        ))}
      </div>
      {mode === "RANDOM" ? (
        <button
          type="button"
          onClick={toss}
          disabled={disabled || tossing}
          className="btn btn-primary px-3 py-1.5 text-sm"
        >
          投第 {index} 爻
        </button>
      ) : (
        <button
          type="button"
          onClick={() => commit(sides)}
          disabled={disabled}
          className="btn btn-primary px-3 py-1.5 text-sm"
        >
          落定
        </button>
      )}
    </div>
  );
}