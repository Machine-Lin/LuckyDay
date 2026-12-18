"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { setSlideDirection } from "@/app/nav-transition";

const NAV_ITEMS = [
  { href: "/", label: "今日运势" },
  { href: "/profile", label: "个人档案" },
  { href: "/history", label: "历史记录" },
  { href: "/ai-settings", label: "AI 设置" },
];

/**
 * 顶部导航链接（客户端组件）
 * 点击时按目标相对当前位置的方向记录滑动方向，供页面模板触发左右滑动过渡。
 */
export default function NavLinks() {
  const pathname = usePathname();

  const handleClick = (target: string) => {
    const current = NAV_ITEMS.findIndex((item) => item.href === pathname);
    const next = NAV_ITEMS.findIndex((item) => item.href === target);
    if (current >= 0 && next >= 0 && current !== next) {
      // 目标在当前位置右侧 → 新页从右滑入（前进）；左侧 → 从左滑入（后退）
      setSlideDirection(next > current ? "right" : "left");
    }
  };

  return (
    <div className="flex flex-wrap items-center text-sm">
      {NAV_ITEMS.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          onClick={() => handleClick(item.href)}
          className="border-l border-rule px-3 py-1 text-ink-muted transition-colors first:border-l-0 hover:text-ink sm:px-6"
        >
          {item.label}
        </Link>
      ))}
    </div>
  );
}