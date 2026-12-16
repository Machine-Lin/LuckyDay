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

/** 分区标签：金色竖条 + 小号字距拉开，统一所有卡片的标题层级 */
function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <span className="flex items-center gap-2">
      <span className="h-3.5 w-1 rounded-full bg-gold" aria-hidden />
      <span className="text-xs font-semibold tracking-[0.18em] text-ink/70">{children}</span>
    </span>
  );
}

/** 卦象图示：自上而下绘制六爻，动爻以朱砂/金区分 */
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
        const tone = f.moving
          ? variant === "changing"
            ? "bg-gold"
            : "bg-cinnabar"
          : "bg-ink/80";
        return yang ? (
          <div key={f.index} className={`h-2.5 w-16 rounded-sm ${tone}`} />
        ) : (
          <div key={f.index} className="flex w-16 gap-1.5">
            <div className={`h-2.5 flex-1 rounded-sm ${tone}`} />
            <div className={`h-2.5 flex-1 rounded-sm ${tone}`} />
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
    <article className="space-y-5">
      {/* 报告头：层级最高的标题 + 日期元信息 */}
      <header>
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="flex items-center gap-2">
              <span className="h-3.5 w-1 rounded-full bg-cinnabar" aria-hidden />
              <span className="text-xs font-semibold tracking-[0.18em] text-cinnabar">
                {kind === "daily" ? "每日运势报告" : "专项占卜报告"}
              </span>
            </p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight text-ink">
              {kind === "daily" ? "今日运势" : (divinationTopic ?? "专项占卜")}
            </h1>
          </div>
          {data.isDegraded && (
            <span className="shrink-0 rounded-full border border-gold/40 bg-gold/10 px-3 py-1 text-xs text-ink/80">
              本地解读（AI 降级）
            </span>
          )}
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink/55">
          <span>{huangli.solarDate}</span>
          <span aria-hidden className="text-ink/30">·</span>
          <span>农历 {huangli.lunarDate}</span>
          <span aria-hidden className="text-ink/30">·</span>
          <span>
            {huangli.ganzhi.year}年 {huangli.ganzhi.month}月 {huangli.ganzhi.day}日
          </span>
        </div>
      </header>

      {/* 总体运势：视觉重心，金色侧边条突出 */}
      <section className="card relative overflow-hidden p-6 sm:p-8">
        <div className="absolute inset-y-0 left-0 w-1 bg-gold" aria-hidden />
        <SectionLabel>总体运势</SectionLabel>
        <p className="mt-3 text-2xl font-bold tracking-tight text-ink">{rule.fortune.overall}</p>
        {ai?.overall && (
          <div className="mt-4 space-y-3 text-sm leading-relaxed text-ink/85">
            {ai.overall.conclusion ? <p>{ai.overall.conclusion}</p> : null}
            {ai.overall.caution ? (
              <div className="flex items-start gap-2 rounded-md bg-cinnabar/5 px-3 py-2">
                <span className="shrink-0 font-medium text-cinnabar">注意</span>
                <p className="text-ink/85">{ai.overall.caution}</p>
              </div>
            ) : null}
            {ai.overall.action_suggestion ? (
              <p className="text-ink/60">建议：{ai.overall.action_suggestion}</p>
            ) : null}
          </div>
        )}
      </section>

      {/* 卦象 + 黄历：并排双栏，平衡视觉 */}
      <div className="grid gap-5 md:grid-cols-2">
        <section className="card p-6">
          <SectionLabel>卦象</SectionLabel>
          <div className="mt-5 grid grid-cols-2">
            <div className="flex flex-col items-center">
              <HexagramFigure flips={flips} variant="original" />
              <p className="mt-3 text-base font-semibold text-ink">{liuyao.original}</p>
              <p className="mt-0.5 text-xs text-ink/45">本卦</p>
            </div>
            <div className="flex flex-col items-center border-l border-ink/10">
              <HexagramFigure flips={flips} variant="changing" />
              <p className="mt-3 text-base font-semibold text-ink">{liuyao.changing}</p>
              <p className="mt-0.5 text-xs text-ink/45">变卦</p>
            </div>
          </div>
          <div className="mt-5 flex items-center gap-2 border-t border-ink/10 pt-3 text-sm">
            <span className="text-ink/55">动爻</span>
            <span className="text-ink">
              {liuyao.movingLines.length > 0
                ? liuyao.movingLines.map((n) => `第${n}爻`).join("、")
                : "无"}
            </span>
            {liuyao.movingLines.length > 0 && (
              <span className="ml-auto text-xs text-ink/45">朱砂为动爻，金为变爻</span>
            )}
          </div>
        </section>

        <section className="card p-6">
          <SectionLabel>黄历</SectionLabel>
          <div className="mt-4 flex flex-wrap gap-2">
            {huangli.jianChu ? (
              <span className="rounded-md border border-ink/10 bg-ink/5 px-2 py-0.5 text-xs text-ink/80">
                建除 · {huangli.jianChu}
              </span>
            ) : null}
            {huangli.zhiShen ? (
              <span className="rounded-md border border-ink/10 bg-ink/5 px-2 py-0.5 text-xs text-ink/80">
                值神 · {huangli.zhiShen}
              </span>
            ) : null}
            {huangli.solarTerms ? (
              <span className="rounded-md border border-ink/10 bg-ink/5 px-2 py-0.5 text-xs text-ink/80">
                节气 · {huangli.solarTerms}
              </span>
            ) : null}
          </div>
          <div className="mt-4 space-y-3">
            <div>
              <p className="text-xs font-semibold text-gold">宜</p>
              <p className="mt-1 text-sm leading-relaxed text-ink/85">{huangli.yi.join("、")}</p>
            </div>
            <div>
              <p className="text-xs font-semibold text-cinnabar">忌</p>
              <p className="mt-1 text-sm leading-relaxed text-ink/85">{huangli.ji.join("、")}</p>
            </div>
            {huangli.chongSha ? (
              <p className="text-sm">
                <span className="text-ink/55">冲煞</span>
                <span className="ml-2 text-ink/85">{huangli.chongSha}</span>
              </p>
            ) : null}
          </div>
        </section>
      </div>

      {/* 分维度解读：结构化行，结论以统一徽标呈现 */}
      <section className="card p-6">
        <SectionLabel>分维度解读</SectionLabel>
        <div className="mt-2 divide-y divide-ink/10">
          {DIMENSIONS.map(({ key, label }) => {
            const dim = ai?.dimensions[key];
            return (
              <div key={key} className="py-4 first:pt-2 last:pb-0">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-sm font-semibold text-ink">{label}</h3>
                  <span className="shrink-0 rounded-full border border-ink/15 bg-ink/5 px-2.5 py-0.5 text-xs font-medium text-ink">
                    {rule.fortune[key]}
                  </span>
                </div>
                {dim && (
                  <div className="mt-2 space-y-1.5 text-sm leading-relaxed text-ink/85">
                    {dim.explanation ? <p>{dim.explanation}</p> : null}
                    {dim.action_suggestion ? (
                      <p className="text-ink/60">建议：{dim.action_suggestion}</p>
                    ) : null}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* 依据：折叠面板 + 命中规则 + 口径说明 */}
      <section className="card p-6">
        <SectionLabel>推算依据</SectionLabel>

        <div className="mt-4">
          <EvidencePanel title="查看依据（卦象 · 规则 · 古籍原文 · 出处 · 白话）" defaultOpen={false}>
            {data.evidence.length > 0 ? (
              <ul className="space-y-3">
                {data.evidence.map((ev, i) => (
                  <li
                    key={`${ev.passageId}-${i}`}
                    className="rounded-md border border-ink/10 bg-white p-3"
                  >
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="rounded bg-gold/15 px-1.5 py-0.5 font-medium text-ink">
                        {ev.source}
                      </span>
                      <span className="text-ink/45">{ev.ruleId}</span>
                      {ev.edition ? <span className="text-ink/45">版本：{ev.edition}</span> : null}
                    </div>
                    <p className="mt-2 border-l-2 border-gold/40 pl-3 text-sm leading-relaxed text-ink/90">
                      {ev.text}
                    </p>
                    {ev.plainExplanation ? (
                      <p className="mt-2 text-sm leading-relaxed text-ink/60">
                        {ev.plainExplanation}
                      </p>
                    ) : null}
                    <div className="mt-2 space-y-0.5 text-xs text-ink/45">
                      {ev.chapter ? <p>篇章：{ev.chapter}</p> : null}
                      {ev.sourceDesc ? <p>来源：{ev.sourceDesc}</p> : null}
                      {ev.conclusionRef ? <p>关联结论：{ev.conclusionRef}</p> : null}
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-ink/55">暂无足够依据</p>
            )}
          </EvidencePanel>
        </div>

        {rule.hitRules && rule.hitRules.length > 0 && (
          <div className="mt-5">
            <h3 className="text-sm font-semibold text-ink">命中规则</h3>
            <ul className="mt-2 space-y-1.5 text-sm">
              {rule.hitRules.map((r) => (
                <li key={r.ruleId} className="text-ink/70">
                  <span className="font-medium text-ink">{r.ruleId}</span> {r.ruleName}：
                  {r.conclusion}
                </li>
              ))}
            </ul>
          </div>
        )}

        {rule.caliberNotes && rule.caliberNotes.length > 0 && (
          <div className="mt-5">
            <h3 className="text-sm font-semibold text-ink">口径说明</h3>
            <ul className="mt-2 list-inside list-disc space-y-1 text-sm text-ink/70">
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