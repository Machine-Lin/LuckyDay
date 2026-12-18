"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

/**
 * 一键回到顶部按钮（报告页右下角）
 * 页面下滑超过 100px 后自底部弹出；默认显示向上箭头，
 * 悬停时箭头淡出，半透明旋转太极小标淡入（§4.1）。
 *
 * 通过 Portal 挂载到 document.body：页面切换模板的入场动画会在祖先上
 * 施加 transform（fill-mode: both），会为 fixed 子元素创建包含块，
 * 导致右下角定位失效，Portal 可脱离该包含块。
 */
export default function ScrollToTop() {
  const [visible, setVisible] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    const onScroll = () => setVisible(window.scrollY > 100);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const scrollTop = () => window.scrollTo({ top: 0, behavior: "smooth" });

  if (!mounted) return null;

  return createPortal(
    <button
      type="button"
      onClick={scrollTop}
      aria-label="回到顶部"
      title="回到顶部"
      aria-hidden={!visible}
      tabIndex={visible ? 0 : -1}
      className={`scroll-top ${visible ? "is-visible" : ""}`}
    >
      <svg
        className="scroll-top-arrow"
        viewBox="0 0 24 24"
        width="18"
        height="18"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="square"
        strokeLinejoin="miter"
        aria-hidden="true"
      >
        <path d="M12 19V5" />
        <path d="M5 12l7-7 7 7" />
      </svg>
      <svg className="scroll-top-taiji" viewBox="0 0 100 100" aria-hidden="true">
        <circle className="taiji-base" cx="50" cy="50" r="50" />
        <path
          className="taiji-dark"
          d="M50,0 A50,50 0 0,0 50,100 A25,25 0 0,0 50,50 A25,25 0 0,1 50,0 Z"
        />
        <circle className="taiji-dark-dot" cx="50" cy="25" r="6.5" />
        <circle className="taiji-light-dot" cx="50" cy="75" r="6.5" />
      </svg>
    </button>,
    document.body,
  );
}