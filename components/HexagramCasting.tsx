"use client";

import CoinFlipButton from "./CoinFlipButton";
import type { CoinFlip } from "@/domain/liuyao";

/**
 * 六次投币步骤引导（《需求规格说明书》§2.4.1 起卦页）
 * 自下而上第 1~6 爻；已记录的爻可「重投」（FR-207 支持重新投币）。
 */
export default function HexagramCasting({
  flips,
  mode,
  disabled,
  onFlip,
  onRetry,
}: {
  flips: (CoinFlip | null)[];
  mode: "MANUAL" | "RANDOM";
  disabled?: boolean;
  onFlip: (flip: CoinFlip) => void;
  onRetry: (index: number) => void;
}) {
  return (
    <ol className="space-y-2">
      {flips.map((flip, i) => {
        const index = i + 1;
        return (
          <li
            key={index}
            className="flex min-h-12 items-center justify-between gap-3 rounded-md border border-ink/10 bg-white px-3 py-2"
          >
            <span className="text-sm text-ink">
              第 {index} 爻
              <span className="muted ml-1 text-xs">自下而上</span>
            </span>
            {flip ? (
              <div className="flex items-center gap-3">
                <span className="text-sm text-ink">
                  {flip.yinYang === "YANG" ? "阳爻（—）" : "阴爻（--）"}
                  {flip.moving ? (
                    <span className="ml-1 text-cinnabar">动爻</span>
                  ) : null}
                  <span className="muted ml-1 text-xs">
                    {flip.side === "HEADS" ? "多数正" : "多数反"}
                  </span>
                </span>
                {!disabled && (
                  <button
                    type="button"
                    onClick={() => onRetry(index)}
                    className="rounded-md border border-ink/20 px-2 py-1 text-xs hover:bg-ink/5"
                  >
                    重投
                  </button>
                )}
              </div>
            ) : (
              <CoinFlipButton index={index} mode={mode} disabled={disabled} onFlip={onFlip} />
            )}
          </li>
        );
      })}
    </ol>
  );
}