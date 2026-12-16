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
    <main className="mx-auto max-w-3xl px-4 py-8">
      <header className="mb-8">
        <h1 className="text-2xl font-semibold tracking-wide text-ink">今日运势</h1>
        <p className="muted mt-1 text-sm">以当天第一卦生成并锁定每日运势报告</p>
      </header>

      {loading ? (
        <section className="card p-6">
          <p className="muted text-sm">正在读取今日运势…</p>
        </section>
      ) : error ? (
        <section className="card p-6">
          <p className="text-sm text-cinnabar">{error}</p>
        </section>
      ) : report ? (
        <>
          <section className="card p-6">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-medium text-ink">今日运势已生成</h2>
              <span className="rounded-full border border-ink/10 px-2 py-0.5 text-xs muted">
                {report.fortuneDate}
              </span>
            </div>
            {overall && (
              <div className="mt-4">
                <p className="text-base font-medium text-ink">{overall.state}</p>
                {overall.conclusion ? <p className="muted mt-2 text-sm">{overall.conclusion}</p> : null}
                {report.isDegraded ? (
                  <p className="mt-3 text-xs text-cinnabar">已使用本地模板解读（AI 不可用降级）</p>
                ) : null}
              </div>
            )}
            <div className="mt-4 flex flex-wrap gap-3">
              <Link
                href={`/report?type=daily&date=${report.fortuneDate}`}
                className="rounded-md bg-ink px-4 py-2 text-sm text-white hover:opacity-90"
              >
                查看完整报告
              </Link>
              <Link
                href="/divination"
                className="rounded-md border border-ink/20 px-4 py-2 text-sm hover:bg-ink/5"
              >
                发起专项占卜
              </Link>
            </div>
          </section>
        </>
      ) : (
        <section className="card p-6">
          <h2 className="text-lg font-medium text-ink">今天还没有每日运势</h2>
          <p className="muted mt-2 text-sm">
            完成六次投币起卦，生成并锁定今天的每日运势报告。
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <Link
              href="/daily-fortune"
              className="rounded-md bg-ink px-4 py-2 text-sm text-white hover:opacity-90"
            >
              开始每日运势起卦
            </Link>
            <Link
              href="/divination"
              className="rounded-md border border-ink/20 px-4 py-2 text-sm hover:bg-ink/5"
            >
              发起专项占卜
            </Link>
          </div>
        </section>
      )}

      <p className="muted mt-6 px-1 text-xs leading-relaxed">
        隐私说明：个人档案、起卦记录与历史报告默认保存在本地设备；仅当生成白话解读时，脱敏后的结构化内容（卦象、规则结论、典籍依据）会发送至云端 AI，离开设备后仅用于本次解读。
      </p>
    </main>
  );
}