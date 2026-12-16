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
    <main className="mx-auto w-full max-w-3xl px-5 py-10 sm:px-6 sm:py-14">
      <header className="border-b border-rule pb-8">
        <p className="text-xs font-semibold uppercase tracking-[0.22em] text-ink-muted">
          History
        </p>
        <h1 className="mt-3 font-display text-3xl font-semibold leading-tight tracking-tight text-ink sm:text-4xl">
          历史记录
        </h1>
        <p className="mt-3 text-sm text-ink-muted">历史报告不可变，保留生成时快照</p>
      </header>

      {error && <p className="mt-8 text-sm text-accent">{error}</p>}

      {loading ? (
        <p className="mt-8 text-sm text-ink-muted">正在读取历史…</p>
      ) : (
        <>
          <section className="mt-10">
            <h2 className="text-xs font-semibold uppercase tracking-[0.2em] text-ink-muted">
              每日运势
            </h2>
            {dailies.length === 0 ? (
              <p className="mt-4 border-t border-rule pt-4 text-sm text-ink-muted">
                暂无每日运势历史。
              </p>
            ) : (
              <ul className="mt-2 divide-y divide-rule border-y border-rule">
                {dailies.map((d) => (
                  <li key={d.id} className="flex items-center justify-between gap-4 py-4">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-ink">{d.fortuneDate}</p>
                      <p className="mt-1 truncate text-sm text-ink-muted">
                        {d.ruleResult.fortune.overall}
                      </p>
                    </div>
                    <Link
                      href={`/report?type=daily&date=${d.fortuneDate}`}
                      className="btn btn-outline shrink-0 px-3 py-1.5 text-xs"
                    >
                      查看
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="mt-10">
            <h2 className="text-xs font-semibold uppercase tracking-[0.2em] text-ink-muted">
              专项占卜
            </h2>
            {divinations.length === 0 ? (
              <p className="mt-4 border-t border-rule pt-4 text-sm text-ink-muted">
                暂无专项占卜记录。
              </p>
            ) : (
              <ul className="mt-2 divide-y divide-rule border-y border-rule">
                {divinations.map((d) => (
                  <li key={d.id} className="flex items-center justify-between gap-4 py-4">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-ink">{d.divinationTopic}</p>
                      <p className="mt-1 truncate text-sm text-ink-muted">
                        {d.fortuneDate} · {d.ruleResult.fortune.overall}
                      </p>
                    </div>
                    <Link
                      href={`/report?type=divination&id=${d.id}`}
                      className="btn btn-outline shrink-0 px-3 py-1.5 text-xs"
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