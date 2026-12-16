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
    <ol className="divide-y divide-rule border-y border-rule">
      {flips.map((flip, i) => {
        const index = i + 1;
        return (
          <li key={index} className="flex min-h-12 items-center justify-between gap-3 py-3">
            <span className="text-sm text-ink">
              第 {index} 爻
              <span className="ml-1 text-xs text-ink-muted">自下而上</span>
            </span>
            {flip ? (
              <div className="flex items-center gap-3">
                <span className="text-sm text-ink">
                  {flip.yinYang === "YANG" ? "阳爻（—）" : "阴爻（--）"}
                  {flip.moving ? <span className="ml-1 text-accent">动爻</span> : null}
                  <span className="ml-1 text-xs text-ink-muted">
                    {flip.side === "HEADS" ? "多数正" : "多数反"}
                  </span>
                </span>
                {!disabled && (
                  <button
                    type="button"
                    onClick={() => onRetry(index)}
                    className="btn btn-outline px-2.5 py-1 text-xs"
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