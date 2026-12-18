# LuckyDay · 个人每日运势 Web 应用

融合中国传统历法、八字命理、易经六爻与 AI 语言解释能力的个人每日运势 Web 应用。

**核心原则**：传统文化计算结果由确定性算法与经过审核的规则决定，AI 只负责语言表达与解释，不参与计算、不决定吉凶、不修改规则结论（FR-601~FR-602）。

## 功能特性

| 页面 | 路由 | 说明 |
| ---- | ---- | ---- |
| 今日运势 | `/` | 首页入口；当天第一卦生成并锁定为每日运势报告（FR-201~FR-204） |
| 每日运势起卦 | `/daily-fortune` | 六次投币（手动/随机）→ 确认卦象 → 生成每日运势报告 |
| 专项占卜 | `/divination` | 事项输入 → 独立起卦 → 六次投币 → 同页展示报告 |
| 历史记录 | `/history` | 每日运势历史 + 专项占卜记录；历史报告不可变（FR-707） |
| 个人档案 | `/profile` | 出生信息（出生地/出生时间/性别等），按真太阳时校正 |
| 报告查看 | `/report` | 按类型/日期/ID 查看完整报告（总体 → 五维度 → 依据） |
| AI 设置 | `/ai-settings` | 运行时配置 AI 密钥，仅存服务端、客户端只回显掩码（NFR-07） |

## 技术栈

- **框架**：Next.js 15（App Router）+ React 19 + TypeScript
- **样式**：Tailwind CSS 4
- **数据存储**：SQLite WASM（sql.js）+ IndexedDB（本地持久化，无服务端数据库）
- **传统文化计算**：lunar-javascript（历法）+ 本地确定性算法（黄历/八字/六爻/规则引擎）
- **AI 能力**：OpenAI 兼容接口（DeepSeek / Gitee AI / 自定义），仅服务端 Route Handler 调用
- **测试**：Vitest + Testing Library（jsdom）

## 环境要求

- Node.js >= 20

## 快速开始

```bash
# 1. 安装依赖
npm install

# 2. 配置环境变量（可选）
#    复制 .env.example 为 .env.local 并按需填写（密钥也可在「AI 设置」页运行时配置）
#    cp .env.example .env.local

# 3. 启动开发服务器
npm run dev
# 打开 http://localhost:3000
```

其他命令：

```bash
npm run build     # 生产构建
npm run start     # 生产运行（需先 build）
npm run typecheck # 类型检查（tsc --noEmit）
npm run test      # 运行单元测试
npm run test:coverage # 生成覆盖率报告
```

## 环境变量

环境变量模板见 [.env.example](.env.example)。AI 密钥默认留空，可在「AI 设置」页运行时配置（优先级更高），或部署时注入环境变量。

| 变量 | 默认值 | 说明 |
| ---- | ---- | ---- |
| `AI_API_KEY` | 空 | AI 服务密钥（仅服务端读取，不暴露前端） |
| `AI_API_BASE_URL` | `https://api.deepseek.com` | OpenAI 兼容接口基址（自动拼接 `/chat/completions`） |
| `AI_MODEL_NAME` | `deepseek-chat` | 模型名称 |
| `AI_TIMEOUT_MS` | `30000` | AI 调用超时（毫秒），超时即降级（FR-801） |
| `AI_RELAY_TOKEN` | 空 | 中转接口鉴权（可选，配置后前端须携带相同 `x-relay-token` 头） |
| `NEXT_PUBLIC_AI_RELAY_TOKEN` | 空 | 下发到前端的软鉴权 token（会被打包进客户端 bundle） |
| `AI_RATE_LIMIT_WINDOW_MS` | `60000` | 限流窗口（毫秒） |
| `AI_RATE_LIMIT_MAX` | `20` | 窗口内每个客户端最大调用次数，超出返回 429 |

## 测试

- 领域层/服务层/接口层在 `node` 环境运行，组件测试在 `jsdom` 环境运行（组件文件顶部以 `// @vitest-environment jsdom` 声明）。
- 测试文件与源码同目录：`*.test.ts` / `*.test.tsx`。
- 全局设置见 [vitest.setup.ts](vitest.setup.ts)，配置见 [vitest.config.ts](vitest.config.ts)。

## 种子数据

知识库/规则库种子数据经自动化校验（条数断言、原文完整性、规则交叉校验、矛盾检测、版本一致性）后置 `APPROVED` 状态方可引用。

```bash
npx tsx seed/index.ts    # 种子流水线：校验并批准
npx tsx seed/validate.ts # 仅校验，输出详细报告
```

## 目录结构

```
app/          Next.js App Router（表现层 + AI 中转 Route Handler）
  api/        AI 中转接口（/api/ai/config、/api/ai/fortune-explanation）
components/   通用 UI 组件（投币、六爻起卦、报告视图、依据面板等）
domain/       领域层：本地传统文化计算引擎（纯函数、版本化、可复现）
  bazi/       八字（真太阳时、行政区划）
  calendar/   历法/黄历（干支、节气）
  knowledge/  典籍知识库（公版文本）
  liuyao/     六爻卦象
  rules/      规则引擎
services/     应用层：业务编排（fortune / divination / ai / calculation）
lib/          数据层（SQLite WASM + IndexedDB）、输入指纹、版本常量、
              AI 配置/中转、限流、客户端工具
seed/         版本化种子数据（知识库/规则库初始化与校验）
public/       静态资源（含 SQLite WASM 运行时 sql-wasm-browser.wasm）
```

## 架构分层

| 层 | 目录 | 职责 |
| ---- | ---- | ---- |
| 表现层 | `app/`、`components/` | 页面与 UI，调用应用层服务 |
| 应用层 | `services/` | 业务编排，串联领域层与数据层 |
| 领域层 | `domain/` | 确定性传统文化计算（历法/黄历、八字、六爻、规则、知识库） |
| 数据层 | `lib/db/` | SQLite WASM + IndexedDB 持久化（9 张表） |


## 安全与隐私说明

- AI API 密钥仅在服务端 Route Handler 使用，不写入代码、不暴露前端（NFR-07）。
- 云端仅传输脱敏后的必需数据（NFR-08）；中转接口支持 token 鉴权与限流防滥用。
- 出生信息等数据均存储于本地浏览器（IndexedDB），不上传服务器。
- 象征性判断不描述为科学事实或必然事件，不将某一流派描述为唯一正确标准（NFR-11~NFR-12）。