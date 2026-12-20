"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  createDivination,
  generateDivinationReport,
} from "@/services/divination-service";
import { recordFlip } from "@/services/fortune-service";
import type { DailySession, DivinationReport } from "@/services/types";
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
 * 专项占卜页（《需求规格说明书》§2.4.1）
 * 事项输入 → 独立起卦 → 六次投币 → 确认 → 同页展示报告。
 */
export default function DivinationPage() {
  const today = getBeijingToday();
  const router = useRouter();

  const [topic, setTopic] = useState("");
  const [mode, setMode] = useState<CoinMode>("RANDOM");
  const [phase, setPhase] = useState<"idle" | "casting" | "confirming" | "report">("idle");
  const [session, setSession] = useState<DailySession | null>(null);
  const [report, setReport] = useState<DivinationReport | null>(null);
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
        if (!isProfileComplete(profile) && active) {
          router.replace("/profile");
        }
      } catch {
        // 读取档案失败时交由起卦流程内的服务层校验兜底
      }
    })();
    return () => {
      active = false;
    };
  }, [router]);

  const begin = async () => {
    setError(null);
    if (!topic.trim()) {
      setError("请填写占卜事项");
      return;
    }
    try {
      const s = await createDivination({
        userId: LOCAL_USER_ID,
        fortuneDate: today,
        sessionType: "DIVINATION",
        coinMode: mode,
        divinationTopic: topic.trim(),
      });
      setSession(s);
      setFlips(toSlots(s.flipResults));
      setPhase("casting");
    } catch (e) {
      setError(e instanceof Error ? e.message : "发起占卜失败");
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
      const generated = await generateDivinationReport(session.id);
      setReport(generated);
      setPhase("report");
      if (generated.isDegraded) setToastTrigger((t) => t + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : "生成报告失败");
      setPhase("casting");
    }
  };

  const reset = () => {
    setTopic("");
    setSession(null);
    setReport(null);
    setFlips(toSlots([]));
    setConfirmOpen(false);
    setError(null);
    setPhase("idle");
  };

  if (phase === "report" && report) {
    return (
      <main className="mx-auto w-full max-w-5xl px-5 py-12 sm:px-6 sm:py-20">
        <ReportView kind="divination" data={report} />
        <div className="mt-12 flex justify-center border-t border-rule pt-10">
          <button type="button" onClick={reset} className="btn btn-outline">
            再占一卦
          </button>
        </div>
        <AiUnavailableToast trigger={toastTrigger} />
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-5xl px-5 py-12 sm:px-6 sm:py-20">
      <header className="border-b border-rule pb-12 text-center">
        <p className="text-left text-xs font-bold uppercase tracking-[0.25em] text-ink-muted">
          Divination · 专项占卜
        </p>
        <h1 className="mt-4 font-display text-4xl font-black leading-[0.95] tracking-tight text-ink sm:text-[65px]">
          专项占卜
        </h1>
        <p className="mx-auto mt-6 max-w-xl text-base leading-relaxed text-ink-muted">
          针对具体事项（面试、合作、出行等）随时起卦，不限制次数
        </p>
      </header>

      {phase === "idle" ? (
        <section className="mt-12 border-b border-rule pb-12 text-center">
          <label className="block">
            <span className="text-xs font-bold uppercase tracking-[0.16em] text-ink">
              占卜事项
            </span>
            <input
              type="text"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="例如：这次面试的结果如何？"
              className="field mt-2 text-left"
            />
          </label>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-sm">
            <label className="flex items-center gap-2 text-ink">
              <input type="radio" checked={mode === "RANDOM"} onChange={() => setMode("RANDOM")} />
              随机投币
            </label>
            <label className="flex items-center gap-2 text-ink">
              <input type="radio" checked={mode === "MANUAL"} onChange={() => setMode("MANUAL")} />
              手动投币
              <span className="text-xs text-ink-muted">（手动投币更准确）</span>
            </label>
          </div>
          <p className="mt-3 text-xs text-ink-muted">专项占卜独立成卦，不覆盖当天每日运势报告。</p>
          <button type="button" onClick={begin} className="btn btn-primary mt-8">
            开始占卜
          </button>
        </section>
      ) : (
        <section className="mt-12">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-rule pb-4">
            <h2 className="min-w-0 text-xs font-bold uppercase tracking-[0.2em] text-ink">
              占卜：{session?.divinationTopic}
            </h2>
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