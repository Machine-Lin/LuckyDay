"use client";

import type { ReactNode } from "react";
import type { DailyFortune, DivinationReport } from "@/services/types";
import type { CoinFlip } from "@/domain/liuyao";
import EvidencePanel from "./EvidencePanel";

export type ReportKind = "daily" | "divination";

const DIMENSIONS = [
  { key: "career", label: "事业" },
  { key: "study", label: "学习" },
  { key: "finance", label: "财务" },
  { key: "relationships", label: "人际" },
  { key: "travel", label: "出行" },
] as const;

/** 分区标签：小号字距拉开，统一所有区块的标题层级 */
function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <h2 className="text-xs font-semibold uppercase tracking-[0.2em] text-ink-muted">
      {children}
    </h2>
  );
}

/** 卦象图示：自上而下绘制六爻，动爻以深红标出 */
function HexagramFigure({
  flips,
  variant,
}: {
  flips: CoinFlip[];
  variant: "original" | "changing";
}) {
  const sorted = [...flips].sort((a, b) => b.index - a.index);
  return (
    <div className="flex flex-col gap-1.5">
      {sorted.map((f) => {
        const baseYang = f.yinYang === "YANG";
        const yang = variant === "changing" && f.moving ? !baseYang : baseYang;
        const tone = f.moving ? "bg-accent" : "bg-night";
        return yang ? (
          <div key={f.index} className={`h-2 w-16 ${tone}`} />
        ) : (
          <div key={f.index} className="flex w-16 gap-1.5">
            <div className={`h-2 flex-1 ${tone}`} />
            <div className={`h-2 flex-1 ${tone}`} />
          </div>
        );
      })}
    </div>
  );
}

/**
 * 报告渲染视图（报告页 / 起卦页内联复用）
 * 不包含 <main> 外壳，由调用方决定布局容器。
 */
export default function ReportView({
  kind,
  data,
}: {
  kind: ReportKind;
  data: DailyFortune | DivinationReport;
}) {
  const snapshot = data.calculationSnapshot;
  const rule = data.ruleResult;
  const ai = data.aiExplanation;
  const huangli = snapshot.huangli;
  const liuyao = snapshot.liuyao;
  const flips = liuyao.flips;
  const divinationTopic =
    kind === "divination" ? (data as DivinationReport).divinationTopic : undefined;

  return (
    <article>
      {/* 报告头：层级最高的标题 + 日期元信息 */}
      <header>
        <div className="flex items-start justify-between gap-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-ink-muted">
              {kind === "daily" ? "Daily Report" : "Divination Report"}
            </p>
            <h1 className="mt-3 font-display text-3xl font-semibold leading-tight tracking-tight text-ink sm:text-4xl">
              {kind === "daily" ? "今日运势" : (divinationTopic ?? "专项占卜")}
            </h1>
          </div>
          {data.isDegraded && (
            <span className="inline-flex shrink-0 items-center gap-2 border border-accent/40 px-2.5 py-1 text-xs font-medium text-accent">
              <span className="h-1.5 w-1.5 bg-accent" aria-hidden />
              本地解读（AI 降级）
            </span>
          )}
        </div>
        <div className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-muted">
          <span>{huangli.solarDate}</span>
          <span aria-hidden className="text-rule">/</span>
          <span>农历 {huangli.lunarDate}</span>
          <span aria-hidden className="text-rule">/</span>
          <span>
            {huangli.ganzhi.year}年 {huangli.ganzhi.month}月 {huangli.ganzhi.day}日
          </span>
        </div>
      </header>

      {/* 总体运势：视觉重心，以更粗的上边框锚定 */}
      <section className="mt-10 border-t-2 border-ink pt-8">
        <SectionLabel>总体运势</SectionLabel>
        <p className="mt-4 font-display text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
          {rule.fortune.overall}
        </p>
        {ai?.overall && (
          <div className="mt-5 space-y-4 font-serif text-base leading-relaxed text-ink-soft">
            {ai.overall.action_suggestion ? (
              <p>
                <span className="inline-block border border-rule bg-canvas-soft px-2.5 py-0.5 text-sm font-medium text-ink">
                  建议：{ai.overall.action_suggestion}
                </span>
              </p>
            ) : null}
            {ai.overall.caution ? (
              <div className="flex items-start gap-3 border-l-2 border-accent pl-4">
                <span className="shrink-0 font-sans text-sm font-medium text-accent">注意</span>
                <p>{ai.overall.caution}</p>
              </div>
            ) : null}
          </div>
        )}
      </section>

      {/* 分维度解读：每个维度左右排列，标签如书签，整体竖向堆叠 */}
      <section className="mt-10 border-t border-rule pt-8">
        <SectionLabel>分维度解读</SectionLabel>
        <div className="mt-5 space-y-3">
          {DIMENSIONS.map(({ key, label }) => {
            const dim = ai?.dimensions[key];
            return (
              <div key={key} className="flex items-stretch gap-4 border border-rule bg-canvas p-4">
                <div className="flex w-16 shrink-0 items-center justify-center border-r border-rule pr-4">
                  <h3 className="font-display text-sm font-semibold tracking-widest text-ink">{label}</h3>
                </div>
                <div className="min-w-0 flex-1">
                  <span className="inline-block border border-rule bg-canvas-soft px-2.5 py-0.5 text-xs font-medium text-ink">
                    {rule.fortune[key]}
                  </span>
                  {dim && (
                    <div className="mt-2 space-y-1.5 font-serif text-sm leading-relaxed text-ink-soft">
                      {dim.explanation ? <p>{dim.explanation}</p> : null}
                      {dim.action_suggestion ? (
                        <p className="font-bold">建议：{dim.action_suggestion}</p>
                      ) : null}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 卦象 + 黄历：并排双栏，中间以竖线分隔 */}
      <div className="mt-10 grid gap-8 border-t border-rule pt-8 sm:grid-cols-2 sm:gap-0">
        <section className="sm:border-r sm:border-rule sm:pr-8">
          <SectionLabel>卦象</SectionLabel>
          <div className="mt-6 grid grid-cols-2">
            <div className="flex flex-col items-center">
              <HexagramFigure flips={flips} variant="original" />
              <p className="mt-3 font-display text-base font-semibold text-ink">{liuyao.original}</p>
              <p className="mt-0.5 text-xs text-ink-muted">本卦</p>
            </div>
            <div className="flex flex-col items-center border-l border-rule">
              <HexagramFigure flips={flips} variant="changing" />
              <p className="mt-3 font-display text-base font-semibold text-ink">{liuyao.changing}</p>
              <p className="mt-0.5 text-xs text-ink-muted">变卦</p>
            </div>
          </div>
          <div className="mt-6 flex items-center gap-2 border-t border-rule pt-4 text-sm">
            <span className="text-ink-muted">动爻</span>
            <span className="text-ink">
              {liuyao.movingLines.length > 0
                ? liuyao.movingLines.map((n) => `第${n}爻`).join("、")
                : "无"}
            </span>
            {liuyao.movingLines.length > 0 && (
              <span className="ml-auto text-xs text-ink-muted">深红为动爻</span>
            )}
          </div>
        </section>

        <section className="sm:pl-8">
          <SectionLabel>黄历</SectionLabel>
          <div className="mt-5 flex flex-wrap gap-2">
            {huangli.jianChu ? (
              <span className="border border-rule px-2 py-0.5 text-xs text-ink-soft">建除 · {huangli.jianChu}</span>
            ) : null}
            {huangli.zhiShen ? (
              <span className="border border-rule px-2 py-0.5 text-xs text-ink-soft">值神 · {huangli.zhiShen}</span>
            ) : null}
            {huangli.solarTerms ? (
              <span className="border border-rule px-2 py-0.5 text-xs text-ink-soft">节气 · {huangli.solarTerms}</span>
            ) : null}
          </div>
          <div className="mt-6 space-y-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-ink-muted">宜</p>
              <p className="mt-1.5 font-serif text-sm leading-relaxed text-ink-soft">{huangli.yi.join("、")}</p>
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-ink-muted">忌</p>
              <p className="mt-1.5 font-serif text-sm leading-relaxed text-ink-soft">{huangli.ji.join("、")}</p>
            </div>
            {huangli.chongSha ? (
              <p className="text-sm">
                <span className="text-ink-muted">冲煞</span>
                <span className="ml-2 text-ink-soft">{huangli.chongSha}</span>
              </p>
            ) : null}
          </div>
        </section>
      </div>

      {/* 依据：折叠面板 + 命中规则 + 口径说明 */}
      <section className="mt-10 border-t border-rule pt-8">
        <SectionLabel>推算依据</SectionLabel>

        <div className="mt-5">
          <EvidencePanel title="查看依据（卦象 · 规则 · 古籍原文 · 出处 · 白话）" defaultOpen={false}>
            {data.evidence.length > 0 ? (
              <ul className="space-y-4">
                {data.evidence.map((ev, i) => (
                  <li key={`${ev.passageId}-${i}`} className="border border-rule p-4">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="border border-rule bg-canvas-soft px-1.5 py-0.5 font-medium text-ink">
                        {ev.source}
                      </span>
                      <span className="text-ink-muted">{ev.ruleId}</span>
                      {ev.edition ? <span className="text-ink-muted">版本：{ev.edition}</span> : null}
                    </div>
                    <p className="mt-3 border-l-2 border-rule pl-3 font-serif text-sm leading-relaxed text-ink">
                      {ev.text}
                    </p>
                    {ev.plainExplanation ? (
                      <p className="mt-2 font-serif text-sm leading-relaxed text-ink-muted">
                        {ev.plainExplanation}
                      </p>
                    ) : null}
                    <div className="mt-2 space-y-0.5 text-xs text-ink-muted">
                      {ev.chapter ? <p>篇章：{ev.chapter}</p> : null}
                      {ev.sourceDesc ? <p>来源：{ev.sourceDesc}</p> : null}
                      {ev.conclusionRef ? <p>关联结论：{ev.conclusionRef}</p> : null}
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-ink-muted">暂无足够依据</p>
            )}
          </EvidencePanel>
        </div>

        {rule.hitRules && rule.hitRules.length > 0 && (
          <div className="mt-8">
            <h3 className="text-xs font-semibold uppercase tracking-[0.18em] text-ink-muted">命中规则</h3>
            <ul className="mt-3 space-y-1.5 text-sm">
              {rule.hitRules.map((r) => (
                <li key={r.ruleId} className="text-ink-soft">
                  <span className="font-medium text-ink">{r.ruleId}</span> {r.ruleName}：
                  {r.conclusion}
                </li>
              ))}
            </ul>
          </div>
        )}

        {rule.caliberNotes && rule.caliberNotes.length > 0 && (
          <div className="mt-8">
            <h3 className="text-xs font-semibold uppercase tracking-[0.18em] text-ink-muted">口径说明</h3>
            <ul className="mt-3 list-inside list-disc space-y-1 text-sm text-ink-soft">
              {rule.caliberNotes.map((n, i) => (
                <li key={i}>{n}</li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </article>
  );
}