/**
 * CSS 模块类型声明
 * Next.js 自带 CSS 导入类型声明（经由 next-env.d.ts），
 * 此处为 TypeScript 原生编译器（TS7）补充声明以确保 side-effect import 类型可解析。
 */
declare module "*.css";
