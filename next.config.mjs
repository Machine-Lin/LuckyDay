/**
 * Next.js 配置（next.config.mjs）
 * 使用 .mjs 纯 JS 格式，避免 TS 加载器与 TypeScript 原生编译器兼容问题。
 * 类型安全由 `npm run typecheck`（tsc --noEmit）单独保证。
 * @type {import('next').NextConfig}
 */
const nextConfig = {
  reactStrictMode: true,
  // 明确工作区根目录，避免多 lockfile 推断警告
  outputFileTracingRoot: process.cwd(),
};

export default nextConfig;
