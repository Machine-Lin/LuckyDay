"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { listDailyFortunes } from "@/services/fortune-service";
import { listDivinationReports } from "@/services/divination-service";
import type { DailyFortune, DivinationReport } from "@/services/types";
import { LOCAL_USER_ID } from "@/lib/client";

/**
 * 历史记录页（《需求规格说明书》§2.4.1）
 * 每日运势历史 + 专项占卜记录；历史报告不可变（FR-707、NFR-10）。
 */
export default function HistoryPage() {
  const [dailies, setDailies] = useState<DailyFortune[]>([]);
  const [divinations, setDivinations] = useState<DivinationReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [d, dv] = await Promise.all([
          listDailyFortunes(LOCAL_USER_ID),
          listDivinationReports(LOCAL_USER_ID),
        ]);
        if (active) {
          setDailies(d);
          setDivinations(dv);
        }
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : "读取历史失败");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  return (
    <main className="mx-auto max-w-3xl px-4 py-8">
      <header className="mb-8">
        <h1 className="text-2xl font-semibold tracking-wide text-ink">历史记录</h1>
        <p className="muted mt-1 text-sm">
          历史报告不可变，保留生成时快照
        </p>
      </header>

      {error && <p className="mb-4 px-1 text-sm text-cinnabar">{error}</p>}

      {loading ? (
        <section className="card p-6">
          <p className="muted text-sm">正在读取历史…</p>
        </section>
      ) : (
        <>
          <section className="mb-6">
            <h2 className="mb-3 text-sm font-medium text-ink">每日运势</h2>
            {dailies.length === 0 ? (
              <div className="card p-6">
                <p className="muted text-sm">暂无每日运势历史。</p>
              </div>
            ) : (
              <ul className="space-y-2">
                {dailies.map((d) => (
                  <li key={d.id} className="card flex items-center justify-between p-4">
                    <div>
                      <p className="text-sm font-medium text-ink">{d.fortuneDate}</p>
                      <p className="muted mt-1 text-sm">{d.ruleResult.fortune.overall}</p>
                    </div>
                    <Link
                      href={`/report?type=daily&date=${d.fortuneDate}`}
                      className="rounded-md border border-ink/20 px-3 py-1.5 text-sm hover:bg-ink/5"
                    >
                      查看
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section>
            <h2 className="mb-3 text-sm font-medium text-ink">专项占卜</h2>
            {divinations.length === 0 ? (
              <div className="card p-6">
                <p className="muted text-sm">暂无专项占卜记录。</p>
              </div>
            ) : (
              <ul className="space-y-2">
                {divinations.map((d) => (
                  <li key={d.id} className="card flex items-center justify-between p-4">
                    <div>
                      <p className="text-sm font-medium text-ink">{d.divinationTopic}</p>
                      <p className="muted mt-1 text-sm">
                        {d.fortuneDate} · {d.ruleResult.fortune.overall}
                      </p>
                    </div>
                    <Link
                      href={`/report?type=divination&id=${d.id}`}
                      className="rounded-md border border-ink/20 px-3 py-1.5 text-sm hover:bg-ink/5"
                    >
                      查看
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </main>
  );
}