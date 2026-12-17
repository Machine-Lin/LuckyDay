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
    <div>
      {mode === "MANUAL" && (
        <div className="mb-4 border border-rule bg-canvas-soft p-4 text-sm leading-relaxed text-ink-soft">
          <p className="font-medium text-ink">手动投币规则</p>
          <ol className="mt-2 list-inside list-decimal space-y-1">
            <li>准备 3 枚硬币，约定「正」（字面）与「反」（花面）。</li>
            <li>每爻实际抛掷三枚硬币后，按真实正反结果点击下方三枚硬币切换为「正」或「反」，再点「落定」记录。</li>
            <li>按正反数量记爻：3 正为老阳（阳爻·动爻）、2 正 1 反为少阳（阳爻）、1 正 2 反为少阴（阴爻）、3 反为老阴（阴爻·动爻）。</li>
            <li>六爻自下而上依次记录：第 1 爻在最下，第 6 爻在最上。</li>
          </ol>
        </div>
      )}
      <ol className="divide-y divide-rule border-y border-rule">
      {flips.map((flip, i) => {
        const index = i + 1;
        return (
          <li key={index} className="flex min-h-12 flex-wrap items-center justify-between gap-x-3 gap-y-2 py-3">
            <span className="text-sm text-ink">
              第 {index} 爻
              <span className="ml-1 text-xs text-ink-muted">自下而上</span>
            </span>
            {flip ? (
              <div className="flex flex-wrap items-center gap-3">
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
    </div>
  );
}