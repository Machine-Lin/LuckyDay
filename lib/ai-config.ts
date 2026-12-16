/**
 * 服务端 AI 运行时配置（lib/ai-config.ts）
 * 支持运行时配置 AI 提供商 / 密钥 / 模型，密钥不写死在代码与配置文件（NFR-07、AC-13）。
 *
 * - 密钥仅存服务端：内存 + 本地 .data/ai-config.json（已 gitignore），不向客户端回显明文；
 * - 未配置时回退到环境变量（AI_API_KEY / AI_API_BASE_URL / AI_MODEL_NAME / AI_TIMEOUT_MS）；
 * - 提供 DeepSeek / Gitee AI / 自定义（OpenAI 兼容）三类预设，均走 /chat/completions 协议。
 *
 * 仅服务端 Route Handler 引用；客户端页面通过 /api/ai/config 读写（见 app/api/ai/config/route.ts）。
 */
import { promises as fs } from "fs";
import path from "path";

/** 提供商标识（Gitee AI：用户自注册令牌，见 https://ai.gitee.com） */
export type AiProvider = "deepseek" | "gitee" | "custom";

/** 服务端完整运行时配置（含明文密钥，仅服务端内部使用） */
export interface AiRuntimeConfig {
  provider: AiProvider;
  apiKey: string;
  baseUrl: string;
  modelName: string;
  timeoutMs: number;
}

/** 对外（客户端）可见视图：密钥只回显掩码，不回显明文 */
export interface AiConfigView {
  provider: AiProvider;
  baseUrl: string;
  modelName: string;
  timeoutMs: number;
  apiKeyConfigured: boolean;
  apiKeyMasked: string;
}

export interface AiProviderPreset {
  provider: AiProvider;
  label: string;
  baseUrl: string;
  modelName: string;
}

/** 提供商预设（均兼容 OpenAI /chat/completions） */
export const AI_PROVIDER_PRESETS: Record<AiProvider, AiProviderPreset> = {
  deepseek: {
    provider: "deepseek",
    label: "DeepSeek 官方",
    baseUrl: "https://api.deepseek.com",
    modelName: "deepseek-chat",
  },
  gitee: {
    provider: "gitee",
    label: "Gitee AI（自注册）",
    baseUrl: "https://ai.gitee.com/v1",
    modelName: "Qwen2.5-72B-Instruct",
  },
  custom: {
    provider: "custom",
    label: "自定义（OpenAI 兼容）",
    baseUrl: "",
    modelName: "",
  },
};

const CONFIG_DIR = path.join(process.cwd(), ".data");
const CONFIG_FILE = path.join(CONFIG_DIR, "ai-config.json");

/** 由基址推断默认 provider（仅用于未配置时的展示） */
function inferProvider(baseUrl: string): AiProvider {
  if (baseUrl.includes("ai.gitee.com")) return "gitee";
  if (baseUrl.includes("api.deepseek.com")) return "deepseek";
  return "custom";
}

/** 内存中的运行时配置（模块单例；进程重启后从磁盘恢复） */
let runtime: AiRuntimeConfig | null = null;

/** 环境变量回退（部署注入的内部密钥；默认留空，需运行时配置或部署注入） */
function envFallback(): AiRuntimeConfig {
  const baseUrl = process.env.AI_API_BASE_URL ?? "https://api.deepseek.com";
  const modelName = process.env.AI_MODEL_NAME ?? "deepseek-chat";
  return {
    provider: inferProvider(baseUrl),
    apiKey: process.env.AI_API_KEY ?? "",
    baseUrl,
    modelName,
    timeoutMs: Number(process.env.AI_TIMEOUT_MS) || 30_000,
  };
}

/**
 * 读取当前生效配置：用户运行时配置优先，但用户未配置密钥（留空）时回退到部署注入的
 * 内部密钥（AI_API_KEY）。即：内部密钥仅在用户没有自配置密钥时生效，用户自配置后内部密钥停止调用。
 */
export function getAiConfig(): AiRuntimeConfig {
  const env = envFallback();
  if (!runtime) return env;
  return {
    provider: runtime.provider,
    apiKey: runtime.apiKey || env.apiKey,
    baseUrl: runtime.baseUrl,
    modelName: runtime.modelName,
    timeoutMs: runtime.timeoutMs,
  };
}

/** 运行时覆盖配置（apiKey/baseUrl/modelName 留空则保留现有值），返回生效配置 */
export function setAiConfig(patch: Partial<AiRuntimeConfig>): AiRuntimeConfig {
  const current = getAiConfig();
  const prevKey = runtime?.apiKey ?? "";
  runtime = {
    provider: patch.provider ?? current.provider,
    apiKey: patch.apiKey !== undefined && patch.apiKey !== "" ? patch.apiKey : prevKey,
    baseUrl: patch.baseUrl !== undefined && patch.baseUrl !== "" ? patch.baseUrl : current.baseUrl,
    modelName: patch.modelName !== undefined && patch.modelName !== "" ? patch.modelName : current.modelName,
    timeoutMs: patch.timeoutMs ?? current.timeoutMs,
  };
  return { ...runtime };
}

/** 密钥掩码：仅显示后 4 位，用于客户端回显 */
export function maskKey(key: string): string {
  if (!key) return "";
  return key.length <= 4 ? "****" : `****${key.slice(-4)}`;
}

/** 客户端可见视图（不含明文密钥） */
export function toAiConfigView(): AiConfigView {
  const cfg = getAiConfig();
  return {
    provider: cfg.provider,
    baseUrl: cfg.baseUrl,
    modelName: cfg.modelName,
    timeoutMs: cfg.timeoutMs,
    apiKeyConfigured: !!cfg.apiKey,
    apiKeyMasked: maskKey(cfg.apiKey),
  };
}

/** 从磁盘恢复运行时配置（进程冷启动时调用；失败静默回退环境变量） */
async function loadAiConfigFromDisk(): Promise<void> {
  try {
    const raw = await fs.readFile(CONFIG_FILE, "utf8");
    const parsed = JSON.parse(raw) as Partial<AiRuntimeConfig>;
    if (parsed && typeof parsed === "object") {
      const fallback = envFallback();
      runtime = {
        provider: parsed.provider ?? fallback.provider,
        apiKey: typeof parsed.apiKey === "string" ? parsed.apiKey : "",
        baseUrl: parsed.baseUrl ?? fallback.baseUrl,
        modelName: parsed.modelName ?? fallback.modelName,
        timeoutMs: Number(parsed.timeoutMs) || 30_000,
      };
    }
  } catch {
    // 无持久化文件或解析失败：忽略，使用环境变量
  }
}

/** 持久化运行时配置到磁盘（密钥仅存服务端本地，.data/ 已 gitignore） */
export async function persistAiConfig(): Promise<void> {
  if (!runtime) return;
  try {
    await fs.mkdir(CONFIG_DIR, { recursive: true });
    await fs.writeFile(CONFIG_FILE, JSON.stringify(runtime, null, 2), "utf8");
  } catch {
    // 磁盘不可写（如只读部署）：静默降级为仅内存
  }
}

let loaded = false;
let loadPromise: Promise<void> | null = null;

/** 惰性加载磁盘配置（幂等，避免每个请求重复读盘） */
export function ensureConfigLoaded(): Promise<void> {
  if (loaded) return Promise.resolve();
  if (!loadPromise) {
    loadPromise = loadAiConfigFromDisk().finally(() => {
      loaded = true;
    });
  }
  return loadPromise;
}