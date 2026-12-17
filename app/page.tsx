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
    <main className="mx-auto w-full max-w-5xl px-5 py-12 sm:px-6 sm:py-20">
      <header className="border-b border-rule pb-12 text-center">
        <p className="text-left text-xs font-bold uppercase tracking-[0.25em] text-ink-muted">
          Daily Fortune · 每日运势
        </p>
        <h1 className="mt-4 font-display text-4xl font-black leading-[0.95] tracking-tight text-ink sm:text-[65px]">
          今日运势
        </h1>
        <p className="mx-auto mt-6 max-w-xl text-base leading-relaxed text-ink-muted">
          以当天第一卦生成并锁定每日运势报告
        </p>
      </header>

      {loading ? (
        <p className="mt-12 text-sm text-ink-muted">正在读取今日运势…</p>
      ) : error ? (
        <p className="mt-12 text-sm text-accent">{error}</p>
      ) : report ? (
        <section className="mt-12 border-b border-rule pb-12 text-center">
          <div className="mt-6 flex items-center justify-start gap-6">
            <h2 className="text-xs font-bold uppercase tracking-[0.2em] text-ink-muted">
              今日运势已生成
            </h2>
            <span className="border border-rule px-2.5 py-1 text-xs font-medium text-ink-muted">
              {report.fortuneDate}
            </span>
          </div>
          {overall && (
            <div className="mt-8">
              <p className="font-display text-[38px] font-black leading-none tracking-tight text-ink sm:text-[50px]">
                {overall.state}
              </p>
              {overall.action_suggestion ? (
                <p className="mx-auto mt-6 max-w-xl text-sm leading-relaxed text-ink">
                  <span className="mr-2 inline-block border border-rule bg-canvas-soft px-2 py-0.5 text-xs font-medium text-ink">
                    建议
                  </span>
                  {overall.action_suggestion}
                </p>
              ) : null}
              {report.isDegraded ? (
                <p className="mt-4 flex items-center justify-center gap-2 text-xs font-medium text-accent">
                  <span className="h-1.5 w-1.5 bg-accent" aria-hidden />
                  已使用本地模板解读（AI 不可用降级）
                </p>
              ) : null}
            </div>
          )}
          <div className="mt-10 flex flex-wrap justify-center gap-3">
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
        <section className="mt-12 border-b border-rule pb-12 text-center">
          <h2 className="text-xs font-bold uppercase tracking-[0.2em] text-ink-muted">
            今天还没有每日运势
          </h2>
          <p className="mx-auto mt-6 max-w-xl text-sm leading-relaxed text-ink-muted">
            完成六次投币起卦，生成并锁定今天的每日运势报告。
          </p>
          <div className="mt-10 flex flex-wrap justify-center gap-3">
            <Link href="/daily-fortune" className="btn btn-primary">
              开始每日运势起卦
            </Link>
            <Link href="/divination" className="btn btn-outline">
              发起专项占卜
            </Link>
          </div>
        </section>
      )}

      <p className="mx-auto mt-12 max-w-xl text-center text-xs leading-relaxed text-ink-muted">
        隐私说明：个人档案、起卦记录与历史报告默认保存在本地设备；仅当生成白话解读时，脱敏后的结构化内容（卦象、规则结论、典籍依据）会发送至云端 AI，离开设备后仅用于本次解读。
      </p>
    </main>
  );
}