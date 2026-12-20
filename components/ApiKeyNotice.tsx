"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

/** 「不再提醒」偏好持久化键（与 luckyday.db.v1 保持一致的命名约定） */
const STORAGE_KEY = "luckyday.ai-key-notice.dismissed.v1";

/**
 * 页面加载提示弹窗（全局）
 * 因部署环境受限，应用暂时无法内置 AI 密钥；提醒用户前往「AI 设置」填写自己的密钥。
 * 底部左侧提供「不再提醒」勾选框，勾选后点击「我已知悉」即写入 localStorage 持久化。
 */
export default function ApiKeyNotice() {
  const [mounted, setMounted] = useState(false);
  const [visible, setVisible] = useState(false);
  const [dontRemind, setDontRemind] = useState(false);

  useEffect(() => {
    let dismissed = false;
    try {
      dismissed = window.localStorage.getItem(STORAGE_KEY) === "1";
    } catch {
      // 隐私模式等场景读取失败：视为未设置，正常展示
    }
    setVisible(!dismissed);
    setMounted(true);
  }, []);

  const dismiss = () => {
    if (dontRemind) {
      try {
        window.localStorage.setItem(STORAGE_KEY, "1");
      } catch {
        // 写入失败则忽略，仅本次关闭
      }
    }
    setVisible(false);
  };

  if (!mounted || !visible) return null;

  return (
    <div className="modal-enter fixed inset-0 z-50 flex items-center justify-center bg-night/40 px-4">
      <div className="modal-panel-enter w-full max-w-md border border-rule bg-canvas p-6">
        <h3 className="text-center font-display text-base font-black text-ink">关于 AI 密钥</h3>

        <p className="mt-4 text-sm leading-relaxed text-ink">
          本应用暂时无法内置 AI 密钥。
        </p>
        <p className="mt-3 text-sm leading-relaxed text-ink-muted">
          受部署环境限制，应用暂未内置 AI 密钥，报告中的 AI 解读将无法调用。为确保每日运势与占卜报告能正常生成 AI
          解读，请填写您自己的密钥。
        </p>

        <Link
          href="/ai-settings"
          onClick={dismiss}
          className="btn btn-primary mt-6 w-full"
        >
          前往 AI 设置
        </Link>

        <div className="mt-4 grid grid-cols-3 items-center gap-3">
          <label className="flex cursor-pointer items-center gap-2 text-xs text-ink-muted">
            <input
              type="checkbox"
              checked={dontRemind}
              onChange={(e) => setDontRemind(e.target.checked)}
              className="h-4 w-4 accent-ink"
            />
            不再提醒
          </label>
          <div className="flex justify-center">
            <button type="button" onClick={dismiss} className="btn btn-outline">
              我已知悉
            </button>
          </div>
          <div />
        </div>
      </div>
    </div>
  );
}