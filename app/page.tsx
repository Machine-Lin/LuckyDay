"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { checkTodayFortune } from "@/services/fortune-service";
import type { DailyFortune } from "@/services/types";
import { getDbClient, isProfileComplete } from "@/lib/db";
import { LOCAL_USER_ID, getBeijingToday } from "@/lib/client";

/**
 * 首页 / 今日运势（《需求规格说明书》§2.4.1）
 * 顶部状态区 + 今日运势入口 / 已生成报告摘要。
 * 当天第一卦生成并锁定（FR-201/FR-204）。
 */
export default function HomePage() {
  const today = getBeijingToday();
  const router = useRouter();
  const [report, setReport] = useState<DailyFortune | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        // 未完善个人档案 → 引导至档案页填写必填项后再生成运势
        const client = await getDbClient();
        const profile = await client.repositories.user.getProfile(LOCAL_USER_ID);
        if (!isProfileComplete(profile)) {
          router.replace("/profile");
          return;
        }
        const r = await checkTodayFortune(LOCAL_USER_ID, today);
        if (active) setReport(r ?? null);
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : "加载失败");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [today, router]);

  const overall =
    report?.aiExplanation?.overall ??
    (report?.ruleResult
      ? { state: report.ruleResult.fortune.overall, conclusion: "", caution: "", action_suggestion: "" }
      : null);

  return (
    <main className="mx-auto w-full max-w-3xl px-5 py-10 sm:px-6 sm:py-14">
      <header className="border-b border-rule pb-8">
        <p className="text-xs font-semibold uppercase tracking-[0.22em] text-ink-muted">
          Daily Fortune
        </p>
        <h1 className="mt-3 font-display text-3xl font-semibold leading-tight tracking-tight text-ink sm:text-4xl">
          今日运势
        </h1>
        <p className="mt-3 text-sm text-ink-muted">
          以当天第一卦生成并锁定每日运势报告
        </p>
      </header>

      {loading ? (
        <p className="mt-8 text-sm text-ink-muted">正在读取今日运势…</p>
      ) : error ? (
        <p className="mt-8 text-sm text-accent">{error}</p>
      ) : report ? (
        <section className="mt-10 border-b border-rule pb-10">
          <div className="flex items-start justify-between gap-6">
            <h2 className="font-display text-base font-semibold text-ink">今日运势已生成</h2>
            <span className="shrink-0 border border-rule px-2.5 py-1 text-xs font-medium text-ink-muted">
              {report.fortuneDate}
            </span>
          </div>
          {overall && (
            <div className="mt-6">
              <p className="font-display text-2xl font-semibold tracking-tight text-ink">
                {overall.state}
              </p>
              {overall.action_suggestion ? (
                <p className="mt-3">
                  <span className="inline-block border border-rule bg-canvas-soft px-2.5 py-0.5 text-sm font-medium text-ink">
                    建议：{overall.action_suggestion}
                  </span>
                </p>
              ) : null}
              {report.isDegraded ? (
                <p className="mt-4 flex items-center gap-2 text-xs font-medium text-accent">
                  <span className="h-1.5 w-1.5 bg-accent" aria-hidden />
                  已使用本地模板解读（AI 不可用降级）
                </p>
              ) : null}
            </div>
          )}
          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              href={`/report?type=daily&date=${report.fortuneDate}`}
              className="btn btn-primary"
            >
              查看完整报告
            </Link>
            <Link href="/divination" className="btn btn-outline">
              发起专项占卜
            </Link>
          </div>
        </section>
      ) : (
        <section className="mt-10 border-b border-rule pb-10">
          <h2 className="font-display text-base font-semibold text-ink">今天还没有每日运势</h2>
          <p className="mt-3 max-w-xl text-sm leading-relaxed text-ink-muted">
            完成六次投币起卦，生成并锁定今天的每日运势报告。
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/daily-fortune" className="btn btn-primary">
              开始每日运势起卦
            </Link>
            <Link href="/divination" className="btn btn-outline">
              发起专项占卜
            </Link>
          </div>
        </section>
      )}

      <p className="mt-8 max-w-xl text-xs leading-relaxed text-ink-muted">
        隐私说明：个人档案、起卦记录与历史报告默认保存在本地设备；仅当生成白话解读时，脱敏后的结构化内容（卦象、规则结论、典籍依据）会发送至云端 AI，离开设备后仅用于本次解读。
      </p>
    </main>
  );
}