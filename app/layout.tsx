import type { Metadata } from "next";
import Link from "next/link";
import { Host_Grotesk, EB_Garamond } from "next/font/google";
import "./globals.css";

const hostGrotesk = Host_Grotesk({
  subsets: ["latin"],
  variable: "--font-host-grotesk",
  display: "swap",
});

const ebGaramond = EB_Garamond({
  subsets: ["latin"],
  variable: "--font-eb-garamond",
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
    <html
      lang="zh-CN"
      className={`${hostGrotesk.variable} ${ebGaramond.variable}`}
      suppressHydrationWarning
    >
      <body className="min-h-screen bg-canvas text-ink antialiased" suppressHydrationWarning>
        <header className="border-b border-rule">
          <nav className="mx-auto flex w-full max-w-3xl items-center justify-between gap-6 px-5 py-4 sm:px-6">
            <Link
              href="/"
              className="font-display text-base font-semibold tracking-tight text-ink"
            >
              LuckyDay
            </Link>
            <div className="flex items-center gap-5 text-sm sm:gap-7">
              {NAV_ITEMS.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className="text-ink-muted transition-colors hover:text-ink"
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