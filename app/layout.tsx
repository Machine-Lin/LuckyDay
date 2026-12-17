import type { Metadata } from "next";
import Link from "next/link";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  title: "LuckyDay · 每日运势",
  description:
    "融合中国传统历法、八字命理、易经六爻与 AI 语言解释的个人每日运势应用",
};

const NAV_ITEMS = [
  { href: "/", label: "今日运势" },
  { href: "/profile", label: "个人档案" },
  { href: "/history", label: "历史记录" },
  { href: "/ai-settings", label: "AI 设置" },
];

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-CN" className={inter.variable} suppressHydrationWarning>
      <body
        className="min-h-screen bg-canvas text-ink antialiased"
        suppressHydrationWarning
      >
        <header className="border-b border-rule">
          <nav className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-center gap-x-6 gap-y-2 px-5 py-4 sm:justify-between sm:px-6 sm:py-5">
            <Link
              href="/"
              className="shrink-0 font-display text-xl font-black uppercase tracking-tight text-ink"
            >
              LuckyDay
            </Link>
            <div className="flex flex-wrap items-center text-sm">
              {NAV_ITEMS.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className="border-l border-rule px-3 py-1 text-ink-muted transition-colors first:border-l-0 hover:text-ink sm:px-6"
                >
                  {item.label}
                </Link>
              ))}
            </div>
          </nav>
        </header>
        {children}
      </body>
    </html>
  );
}