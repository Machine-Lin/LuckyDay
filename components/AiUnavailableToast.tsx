"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

const AUTO_DISMISS_MS = 5000;

/**
 * AI 不可用提示条（左下角）
 * 生成报告时检测到 AI 降级（未配置密钥等）后触发；可点击右上角叉号关闭，
 * 底部深红进度条走完后自动消失（时长与自动关闭一致）。
 * 通过 Portal 挂载到 document.body，避免被页面切换模板的 transform 包含块影响 fixed 定位。
 */
export default function AiUnavailableToast({
  trigger,
  message = "未配置 AI 密钥，本次无 AI 建议；如已配置，请到「AI 设置」检查。",
  duration = AUTO_DISMISS_MS,
}: {
  /** 每次 +1 触发一次显示 */
  trigger: number;
  message?: string;
  duration?: number;
}) {
  const [mounted, setMounted] = useState(false);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (trigger <= 0) return;
    setVisible(true);
    const timer = setTimeout(() => setVisible(false), duration);
    return () => clearTimeout(timer);
  }, [trigger, duration]);

  if (!mounted || !visible) return null;

  return createPortal(
    <div
      role="status"
      aria-live="polite"
      className="toast-enter fixed bottom-6 left-6 z-50 w-[min(22rem,calc(100vw-3rem))] border border-rule bg-canvas shadow-[0_12px_32px_rgba(5,5,5,0.16)]"
    >
      <div className="flex items-start gap-3 p-4">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-ink-muted">
            AI 提示
          </p>
          <p className="mt-2 text-sm leading-relaxed text-ink">{message}</p>
        </div>
        <button
          type="button"
          onClick={() => setVisible(false)}
          aria-label="关闭提示"
          className="shrink-0 text-ink-muted transition-colors hover:text-ink"
        >
          <svg
            viewBox="0 0 24 24"
            width="16"
            height="16"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="square"
            strokeLinejoin="miter"
            aria-hidden="true"
          >
            <path d="M6 6l12 12" />
            <path d="M18 6L6 18" />
          </svg>
        </button>
      </div>
      <div className="h-0.5 w-full overflow-hidden bg-canvas-soft">
        <div
          className="toast-progress h-full bg-accent"
          style={{ animationDuration: `${duration}ms` }}
        />
      </div>
    </div>,
    document.body,
  );
}