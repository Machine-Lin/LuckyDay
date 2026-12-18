"use client";

import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { clearSlideDirection, getSlideDirection } from "./nav-transition";

/**
 * 页面切换模板（Next.js App Router）
 * template 在每次路由导航时重新挂载，据此触发页面过渡动画：
 * - 顶部导航切换：按方向呈现左右滑动；
 * - 其它导航（起卦 / 报告等）：保持淡入上移。
 */
export default function Template({ children }: { children: ReactNode }) {
  const [direction] = useState(() => getSlideDirection());

  useEffect(() => {
    clearSlideDirection();
  }, []);

  const className =
    direction === "right"
      ? "slide-in-from-right"
      : direction === "left"
        ? "slide-in-from-left"
        : "page-enter";

  return <div className={className}>{children}</div>;
}