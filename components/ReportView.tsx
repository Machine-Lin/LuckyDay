"use client";

import type { ReactNode } from "react";
import type { DailyFortune, DimensionExplanation, DivinationReport } from "@/services/types";
import type { CoinFlip } from "@/domain/liuyao";
import EvidencePanel from "./EvidencePanel";
import ScrollToTop from "./ScrollToTop";

export type ReportKind = "daily" | "divination";

const DIMENSIONS = [
  { key: "career", label: "事业" },
  { key: "study", label: "学习" },
  { key: "finance", label: "财务" },
  { key: "relationships", label: "人际" },
  { key: "travel", label: "出行" },
] as const;

/** 专项占卜分维度：围绕所问事项，而非每日运势的生活五维度 */
const DIVINATION_DIMENSIONS = [
  { key: "situation", label: "现状" },
  { key: "trend", label: "趋势" },
  { key: "risk", label: "风险" },
  { key: "outcome", label: "结果" },
] as const;

/** 分区标签：小号字距拉开，统一所有区块的标题层级 */
function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <h2 className="text-xs font-bold uppercase tracking-[0.2em] text-ink-muted">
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
  const isDivination = kind === "divination";
  const divinationTopic =
    isDivination ? (data as DivinationReport).divinationTopic : undefined;
  const dimensionList = isDivination ? DIVINATION_DIMENSIONS : DIMENSIONS;
  const dims = ai?.dimensions as Record<string, DimensionExplanation> | undefined;

  return (
    <article>
      {/* 报告头：层级最高的标题 + 日期元信息 */}
      <header className="border-b border-rule pb-12 text-center">
        <p className="text-left text-xs font-bold uppercase tracking-[0.25em] text-ink-muted">
          {kind === "daily" ? "Daily Report" : "Divination Report"} ·{" "}
          {kind === "daily" ? "每日报告" : "占卜报告"}
        </p>
        <h1 className="mt-4 font-display text-4xl font-black leading-[0.95] tracking-tight text-ink sm:text-6xl">
          {kind === "daily" ? "今日运势" : (divinationTopic ?? "专项占卜")}
        </h1>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-sm text-ink-muted">
          <span>{huangli.solarDate}</span>
          <span aria-hidden className="text-rule">/</span>
          <span>农历 {huangli.lunarDate}</span>
          <span aria-hidden className="text-rule">/</span>
          <span>
            {huangli.ganzhi.year}年 {huangli.ganzhi.month}月 {huangli.ganzhi.day}日
          </span>
        </div>
        {data.isDegraded && (
          <p className="mt-5 inline-flex items-center gap-2 border border-accent/40 px-2.5 py-1 text-xs font-medium text-accent">
            <span className="h-1.5 w-1.5 bg-accent" aria-hidden />
            本地解读（AI 降级）
          </p>
        )}
      </header>

      {/* 总体运势：视觉重心 */}
      <section className="mt-12 pt-8">
        <SectionLabel>总体运势</SectionLabel>
        <p className="mt-4 font-display text-3xl font-black tracking-tight text-ink sm:text-5xl">
          {rule.fortune.overall}
        </p>
        {ai?.overall && (
          <div className="mt-6 space-y-4 text-base leading-relaxed text-ink-soft">
            {ai.overall.action_suggestion ? (
              <p>
                <span className="mr-2 inline-block border border-rule bg-canvas-soft px-2 py-0.5 text-sm font-medium text-ink">
                  建议
                </span>
                {ai.overall.action_suggestion}
              </p>
            ) : null}
            {ai.overall.caution ? (
              <div className="flex items-start gap-3 border-l-2 border-accent pl-4">
                <span className="shrink-0 text-sm font-bold text-accent">注意</span>
                <p>{ai.overall.caution}</p>
              </div>
            ) : null}
          </div>
        )}
      </section>

      {/* 分维度解读：扁平双栏卡片网格，标签与结论以细线分隔 */}
      <section className="mt-12 border-t border-rule pt-8">
        <SectionLabel>{isDivination ? "分维度解读" : "分维度解读"}</SectionLabel>
        {isDivination && divinationTopic ? (
          <p className="mt-2 text-sm text-ink-muted">
            围绕所问事项「{divinationTopic}」展开解读
          </p>
        ) : null}
        <div className="mt-6 grid gap-6 sm:grid-cols-2">
          {dimensionList.map(({ key, label }) => {
            const dim = dims?.[key];
            const conclusion = isDivination
              ? (dim?.conclusion ?? rule.fortune.overall)
              : (rule.fortune as unknown as Record<string, string>)[key];
            return (
              <div key={key} className="border border-rule p-5">
                <div className="flex items-center justify-between gap-3 border-b border-rule pb-3">
                  <h3 className="font-display text-sm font-bold tracking-widest text-ink">
                    {label}
                  </h3>
                  <span className="border border-rule bg-canvas-soft px-2 py-0.5 text-xs font-medium text-ink">
                    {conclusion}
                  </span>
                </div>
                {dim && (
                  <div className="mt-3 space-y-1.5 text-sm leading-relaxed text-ink-soft">
                    {dim.explanation ? <p>{dim.explanation}</p> : null}
                    {dim.action_suggestion ? (
                      <p className="font-bold">建议：{dim.action_suggestion}</p>
                    ) : null}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* 卦象 + 黄历：并排双栏，中间以竖线分隔 */}
      <div className="mt-12 grid gap-8 border-t border-rule pt-8 sm:grid-cols-2 sm:gap-0">
        <section className="sm:border-r sm:border-rule sm:pr-8">
          <SectionLabel>卦象</SectionLabel>
          <div className="mt-6 grid grid-cols-2">
            <div className="flex flex-col items-center">
              <HexagramFigure flips={flips} variant="original" />
              <p className="mt-3 font-display text-base font-bold text-ink">{liuyao.original}</p>
              <p className="mt-0.5 text-xs text-ink-muted">本卦</p>
            </div>
            <div className="flex flex-col items-center border-l border-rule">
              <HexagramFigure flips={flips} variant="changing" />
              <p className="mt-3 font-display text-base font-bold text-ink">{liuyao.changing}</p>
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
              <span className="border border-rule px-2 py-0.5 text-xs text-ink-soft">
                建除 · {huangli.jianChu}
              </span>
            ) : null}
            {huangli.zhiShen ? (
              <span className="border border-rule px-2 py-0.5 text-xs text-ink-soft">
                值神 · {huangli.zhiShen}
              </span>
            ) : null}
            {huangli.solarTerms ? (
              <span className="border border-rule px-2 py-0.5 text-xs text-ink-soft">
                节气 · {huangli.solarTerms}
              </span>
            ) : null}
          </div>
          <div className="mt-6 space-y-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-ink-muted">宜</p>
              <p className="mt-1.5 text-sm leading-relaxed text-ink-soft">{huangli.yi.join("、")}</p>
            </div>
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-ink-muted">忌</p>
              <p className="mt-1.5 text-sm leading-relaxed text-ink-soft">{huangli.ji.join("、")}</p>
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
      <section className="mt-12 border-t border-rule pt-8">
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
                    </div>
                    <p className="mt-3 border-l-2 border-rule pl-3 text-sm leading-relaxed text-ink">
                      {ev.text}
                    </p>
                    {ev.plainExplanation ? (
                      <p className="mt-2 text-sm leading-relaxed text-ink-muted">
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
            <h3 className="text-xs font-bold uppercase tracking-[0.18em] text-ink-muted">命中规则</h3>
            <ul className="mt-3 space-y-1.5 text-sm">
              {rule.hitRules.map((r) => (
                <li key={r.ruleId} className="text-ink-soft">
                  {r.ruleName}：{r.conclusion}
                </li>
              ))}
            </ul>
          </div>
        )}

        {rule.caliberNotes && rule.caliberNotes.length > 0 && (
          <div className="mt-8">
            <h3 className="text-xs font-bold uppercase tracking-[0.18em] text-ink-muted">口径说明</h3>
            <ul className="mt-3 list-inside list-disc space-y-1 text-sm text-ink-soft">
              {rule.caliberNotes.map((n, i) => (
                <li key={i}>{n.replace(/（FR-\d+）/g, "")}</li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <ScrollToTop />
    </article>
  );
}