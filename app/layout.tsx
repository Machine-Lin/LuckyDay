import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "LuckyDay · 每日运势",
  description:
    "融合中国传统历法、八字命理、易经六爻与 AI 语言解释的个人每日运势应用",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-CN">
      <body className="min-h-screen antialiased">
        <header className="border-b border-ink/10 bg-white/60 backdrop-blur">
          <nav className="mx-auto flex max-w-3xl items-center gap-4 px-4 py-3 text-sm">
            <Link href="/" className="font-medium text-ink">
              LuckyDay
            </Link>
            <Link href="/" className="muted hover:text-ink">
              今日运势
            </Link>
            <Link href="/profile" className="muted hover:text-ink">
              个人档案
            </Link>
            <Link href="/history" className="muted hover:text-ink">
              历史记录
            </Link>
            <Link href="/ai-settings" className="muted hover:text-ink">
              AI 设置
            </Link>
          </nav>
        </header>
        {children}
      </body>
    </html>
  );
}