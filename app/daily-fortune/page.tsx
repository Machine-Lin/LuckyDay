"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  checkTodayFortune,
  startSession,
  recordFlip,
  confirmHexagram,
} from "@/services/fortune-service";
import type { DailyFortune, DailySession } from "@/services/types";
import type { CoinFlip } from "@/domain/liuyao";
import { getDbClient, isProfileComplete } from "@/lib/db";
import { LOCAL_USER_ID, getBeijingToday } from "@/lib/client";
import HexagramCasting from "@/components/HexagramCasting";
import ReportView from "@/components/ReportView";
import TaijiLoader from "@/components/TaijiLoader";
import AiUnavailableToast from "@/components/AiUnavailableToast";

type CoinMode = "MANUAL" | "RANDOM";

function toSlots(flips: CoinFlip[]): (CoinFlip | null)[] {
  const slots: (CoinFlip | null)[] = [null, null, null, null, null, null];
  for (const f of flips) {
    if (f.index >= 1 && f.index <= 6) slots[f.index - 1] = f;
  }
  return slots;
}

/**
 * 每日运势起卦页（《需求规格说明书》§2.4.1）
 * 状态机：未起卦 → 投币六次 → 确认卦象 → 同页展示报告。
 */
export default function DailyFortunePage() {
  const today = getBeijingToday();
  const router = useRouter();

  const [phase, setPhase] = useState<
    "loading" | "exists" | "ready" | "casting" | "confirming" | "report"
  >("loading");
  const [mode, setMode] = useState<CoinMode>("RANDOM");
  const [draftProgress, setDraftProgress] = useState(0);
  const [session, setSession] = useState<DailySession | null>(null);
  const [report, setReport] = useState<DailyFortune | null>(null);
  const [flips, setFlips] = useState<(CoinFlip | null)[]>(toSlots([]));
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toastTrigger, setToastTrigger] = useState(0);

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
        const existing = await checkTodayFortune(LOCAL_USER_ID, today);
        if (existing) {
          if (active) {
            setReport(existing);
            setPhase("exists");
          }
          return;
        }
        const draft = await client.repositories.session.findDraftDaily(LOCAL_USER_ID, today);
        if (active) {
          setDraftProgress(draft ? JSON.parse(draft.flip_results || "[]").length : 0);
          setPhase("ready");
        }
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : "加载失败");
        if (active) setPhase("ready");
      }
    })();
    return () => {
      active = false;
    };
  }, [today, router]);

  const begin = async () => {
    setError(null);
    try {
      const s = await startSession({
        userId: LOCAL_USER_ID,
        fortuneDate: today,
        sessionType: "DAILY",
        coinMode: mode,
      });
      setSession(s);
      setFlips(toSlots(s.flipResults));
      setPhase("casting");
    } catch (e) {
      setError(e instanceof Error ? e.message : "发起起卦失败");
    }
  };

  const onFlip = async (flip: CoinFlip) => {
    if (!session) return;
    setError(null);
    try {
      const updated = await recordFlip(session.id, flip);
      setSession(updated);
      setFlips(toSlots(updated.flipResults));
    } catch (e) {
      setError(e instanceof Error ? e.message : "投币记录失败");
    }
  };

  const onRetry = (index: number) => {
    setFlips((prev) => {
      const next = [...prev];
      next[index - 1] = null;
      return next;
    });
  };

  const complete = flips.every(Boolean);
  const doneCount = flips.filter(Boolean).length;

  const confirm = async () => {
    if (!session) return;
    setError(null);
    setConfirmOpen(false);
    setPhase("confirming");
    try {
      const generated = await confirmHexagram(session.id);
      setReport(generated);
      setPhase("report");
      if (generated.isDegraded) setToastTrigger((t) => t + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : "生成报告失败");
      setPhase("casting");
    }
  };

  if (phase === "report" && report) {
    return (
      <main className="mx-auto w-full max-w-5xl px-5 py-12 sm:px-6 sm:py-20">
        <ReportView kind="daily" data={report} />
        <AiUnavailableToast trigger={toastTrigger} />
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-5xl px-5 py-12 sm:px-6 sm:py-20">
      <header className="border-b border-rule pb-12 text-center">
        <p className="text-left text-xs font-bold uppercase tracking-[0.25em] text-ink-muted">
          Daily Fortune · 每日运势起卦
        </p>
        <h1 className="mt-4 font-display text-4xl font-black leading-[0.95] tracking-tight text-ink sm:text-[65px]">
          每日运势起卦
        </h1>
        <p className="mx-auto mt-6 max-w-xl text-base leading-relaxed text-ink-muted">
          六次投币 → 确认卦象 → 当天第一卦锁定为今日运势
        </p>
      </header>

      {phase === "loading" ? (
        <p className="mt-12 text-sm text-ink-muted">正在读取起卦状态…</p>
      ) : phase === "exists" ? (
        <section className="mt-12 border-b border-rule pb-12 text-center">
          <h2 className="text-xs font-bold uppercase tracking-[0.2em] text-ink-muted">
            今日运势已生成并锁定
          </h2>
          <p className="mx-auto mt-6 max-w-xl text-sm leading-relaxed text-ink-muted">
            当天第一卦已锁定，之后的起卦不改变该报告。
          </p>
          <button type="button" onClick={() => setPhase("report")} className="btn btn-primary mt-8">
            查看今日报告
          </button>
        </section>
      ) : phase === "ready" ? (
        <section className="mt-12 border-b border-rule pb-12 text-center">
          <h2 className="text-xs font-bold uppercase tracking-[0.2em] text-ink-muted">
            开始每日运势起卦
          </h2>
          <p className="mx-auto mt-6 max-w-xl text-sm leading-relaxed text-ink-muted">
            六次投币自下而上成卦，确认后当天第一卦即锁定为今日运势报告。
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-sm">
            <label className="flex items-center gap-2 text-ink">
              <input
                type="radio"
                checked={mode === "RANDOM"}
                onChange={() => setMode("RANDOM")}
              />
              随机投币
            </label>
            <label className="flex items-center gap-2 text-ink">
              <input
                type="radio"
                checked={mode === "MANUAL"}
                onChange={() => setMode("MANUAL")}
              />
              手动投币
              <span className="text-xs text-ink-muted">（手动投币更准确）</span>
            </label>
          </div>
          <button type="button" onClick={begin} className="btn btn-primary mt-8">
            {draftProgress > 0 ? `继续上次起卦（已投 ${draftProgress}/6）` : "开始每日运势起卦"}
          </button>
        </section>
      ) : (
        <section className="mt-12">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-rule pb-4">
            <h2 className="min-w-0 text-xs font-bold uppercase tracking-[0.2em] text-ink">起卦中</h2>
            <span className="shrink-0 text-sm text-ink-muted">
              已投 {doneCount}/6 {mode === "MANUAL" ? "（手动）" : "（随机）"}
            </span>
          </div>

          <HexagramCasting
            flips={flips}
            mode={mode}
            disabled={phase === "confirming"}
            onFlip={onFlip}
            onRetry={onRetry}
          />

          {complete && (
            <button
              type="button"
              onClick={() => setConfirmOpen(true)}
              disabled={phase === "confirming"}
              className="btn btn-primary mt-6 w-full"
            >
              {phase === "confirming" ? "生成中…" : "确认卦象"}
            </button>
          )}
        </section>
      )}

      {error && <p className="mt-6 text-sm text-accent">{error}</p>}

      {confirmOpen && session && (
        <div className="modal-enter fixed inset-0 z-10 flex items-center justify-center bg-night/40 px-4">
          <div className="modal-panel-enter w-full max-w-md border border-rule bg-canvas p-6">
            <h3 className="font-display text-base font-black text-ink">卦象确认</h3>
            <dl className="mt-5 divide-y divide-rule text-sm">
              <div className="flex justify-between py-2.5">
                <dt className="text-ink-muted">本卦</dt>
                <dd className="font-medium text-ink">{session.originalHexagram ?? "—"}</dd>
              </div>
              <div className="flex justify-between py-2.5">
                <dt className="text-ink-muted">变卦</dt>
                <dd className="font-medium text-ink">{session.changedHexagram ?? "—"}</dd>
              </div>
              <div className="flex justify-between py-2.5">
                <dt className="text-ink-muted">动爻</dt>
                <dd className="font-medium text-ink">
                  {session.movingLines && session.movingLines.length > 0
                    ? session.movingLines.map((n) => `第${n}爻`).join("、")
                    : "无"}
                </dd>
              </div>
            </dl>
            <p className="mt-4 text-xs leading-relaxed text-ink-muted">
              确认后当天第一卦即锁定为今日运势报告，且不可替换。
            </p>
            <p className="mt-2 text-xs leading-relaxed text-ink-muted">
              隐私说明：生成白话解读时，脱敏后的结构化内容会发送至云端 AI，离开设备后仅用于本次解读。
            </p>
            <div className="mt-6 flex flex-col gap-3 sm:flex-row">
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                disabled={phase === "confirming"}
                className="btn btn-outline flex-1"
              >
                返回
              </button>
              <button
                type="button"
                onClick={confirm}
                disabled={phase === "confirming"}
                className="btn btn-primary flex-1"
              >
                {phase === "confirming" ? "生成中…" : "确认并生成报告"}
              </button>
            </div>
          </div>
        </div>
      )}

      {phase === "confirming" && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink-muted/40">
          <TaijiLoader />
        </div>
      )}

      <AiUnavailableToast trigger={toastTrigger} />
    </main>
  );
}