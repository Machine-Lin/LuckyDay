"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { getDailyFortune } from "@/services/fortune-service";
import { getDivinationReport } from "@/services/divination-service";
import type { DailyFortune, DivinationReport } from "@/services/types";
import { LOCAL_USER_ID } from "@/lib/client";
import ReportView, { type ReportKind } from "@/components/ReportView";

type ReportState =
  | { kind: ReportKind; data: DailyFortune | DivinationReport }
  | null;

function ReportBody() {
  const searchParams = useSearchParams();
  const type = searchParams.get("type");
  const date = searchParams.get("date");
  const id = searchParams.get("id");

  const [view, setView] = useState<ReportState>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        if (type === "divination" && id) {
          const report = await getDivinationReport(Number(id));
          if (active) setView(report ? { kind: "divination", data: report } : null);
        } else if (type === "daily" && date) {
          const report = await getDailyFortune(LOCAL_USER_ID, date);
          if (active) setView(report ? { kind: "daily", data: report } : null);
        } else {
          if (active) setView(null);
        }
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : "读取报告失败");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [type, date, id]);

  if (loading) {
    return (
      <main className="mx-auto w-full max-w-5xl px-5 py-12 sm:px-6 sm:py-20">
        <p className="text-sm text-ink-muted">正在读取报告…</p>
      </main>
    );
  }

  if (error) {
    return (
      <main className="mx-auto w-full max-w-5xl px-5 py-12 sm:px-6 sm:py-20">
        <p className="text-sm text-accent">{error}</p>
      </main>
    );
  }

  if (!view) {
    return (
      <main className="mx-auto w-full max-w-5xl px-5 py-12 sm:px-6 sm:py-20">
        <p className="text-sm text-ink-muted">未找到对应报告，可能已被清除或参数无效。</p>
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-5xl px-5 py-12 sm:px-6 sm:py-20">
      <ReportView kind={view.kind} data={view.data} />
    </main>
  );
}

export default function ReportPage() {
  return (
    <Suspense fallback={<p className="p-8 text-sm text-ink-muted">加载中…</p>}>
      <ReportBody />
    </Suspense>
  );
}