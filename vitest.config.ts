/**
 * Vitest 配置（确定性单测）
 * - 领域层/服务层/接口层：node 环境
 * - 组件（*.test.tsx）：jsdom 环境（testing-library）
 */
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { resolve } from "node:path";

export default defineConfig({
  plugins: [react()],
  test: {
    // 领域层/服务层/接口层默认 node；组件测试在文件顶部用 `// @vitest-environment jsdom` 声明 jsdom 环境
    environment: "node",
    include: ["**/*.test.{ts,tsx}"],
    setupFiles: ["./vitest.setup.ts"],
    globals: false,
  },
  resolve: {
    alias: {
      "@": resolve(__dirname, "."),
    },
  },
});