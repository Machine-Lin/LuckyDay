# LuckyDay · 个人每日运势 Web 应用

融合中国传统历法、八字命理、易经六爻与 AI 语言解释能力的个人每日运势 Web 应用。

**核心原则**：传统文化计算结果由确定性算法与经过审核的规则决定，AI 只负责语言表达与解释（FR-601~FR-602）。

## 设计文档

| 文档 | 说明 |
| ---- | ---- |
| [需求规格说明书](111/需求规格说明书.md) | 功能需求 FR-xxx、验收标准 AC-xx、非功能需求 NFR-xx |
| [系统设计文档](111/系统设计文档.md) | 架构分层、模块划分、核心流程、目录结构 |
| [数据库设计文档](111/数据库设计文档.md) | 9 张表结构、约束/索引/枚举、并发幂等策略 |
| [接口设计文档](111/接口设计文档.md) | HTTP 接口（H1/H2）、本地服务接口（L1~L16）、错误码 |
| [知识库设计文档](111/知识库设计文档.md) | 典籍知识库、规则引擎关联、知识条目结构 |

## 技术栈

Next.js + React + TypeScript · SQLite WASM + IndexedDB · 本地传统文化计算引擎 · 云端 AI API

## 开发命令

```bash
npm install       # 安装依赖
npm run dev       # 开发服务器
npm run build     # 生产构建
npm run typecheck # 类型检查
```

## 目录结构（对齐《系统设计文档》§4.2）

- `app/` — Next.js App Router（表现层 + AI 中转 Route Handler）
- `components/` — 通用 UI 组件（投币、折叠依据面板等）
- `domain/` — 领域层：本地传统文化计算引擎（历法/黄历、八字、六爻、规则引擎、典籍知识库）
- `services/` — 应用层：业务编排（fortune / divination / ai）
- `lib/` — 数据层（SQLite WASM + IndexedDB）、输入指纹、版本常量
- `seed/` — 版本化种子数据（知识库/规则库初始化）
