/**
 * 服务端 AI 运行时配置（lib/ai-config.ts）
 * 支持运行时配置 AI 提供商 / 密钥 / 模型，密钥不写死在代码与配置文件（NFR-07、AC-13）。
 *
 * - 密钥仅存服务端：内存 + 本地 .data/ai-config.json（已 gitignore），不向客户端回显明文；
 * - 按「匿名用户 ID」隔离：每个用户各自配置一份密钥，互不覆盖（方案 B）；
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

/** 规整持久化 provider 字段（非法值回退 deepseek） */
function toProvider(value: unknown): AiProvider {
  if (value === "deepseek" || value === "gitee" || value === "custom") return value;
  return "deepseek";
}

/** 内存中的按用户隔离的运行时配置（模块单例；进程重启后从磁盘恢复） */
let runtimeByUser = new Map<string, AiRuntimeConfig>();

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

/** 取某用户生效配置：用户运行时配置优先，但用户未配置密钥（留空）时回退到部署注入的内部密钥 */
function getUserConfig(userId: string): AiRuntimeConfig {
  const env = envFallback();
  const rt = runtimeByUser.get(userId);
  if (!rt) return env;
  return {
    provider: rt.provider,
    apiKey: rt.apiKey || env.apiKey,
    baseUrl: rt.baseUrl,
    modelName: rt.modelName,
    timeoutMs: rt.timeoutMs,
  };
}

/** 读取某用户当前生效配置 */
export function getAiConfig(userId: string): AiRuntimeConfig {
  return getUserConfig(userId);
}

/** 覆盖某用户运行时配置（apiKey/baseUrl/modelName 留空则保留现有值），返回生效配置 */
export function setAiConfig(userId: string, patch: Partial<AiRuntimeConfig>): AiRuntimeConfig {
  const current = getUserConfig(userId);
  const prevKey = runtimeByUser.get(userId)?.apiKey ?? "";
  const next: AiRuntimeConfig = {
    provider: patch.provider ?? current.provider,
    apiKey: patch.apiKey !== undefined && patch.apiKey !== "" ? patch.apiKey : prevKey,
    baseUrl: patch.baseUrl !== undefined && patch.baseUrl !== "" ? patch.baseUrl : current.baseUrl,
    modelName: patch.modelName !== undefined && patch.modelName !== "" ? patch.modelName : current.modelName,
    timeoutMs: patch.timeoutMs ?? current.timeoutMs,
  };
  runtimeByUser.set(userId, next);
  return { ...next };
}

/** 密钥掩码：仅显示后 4 位，用于客户端回显 */
export function maskKey(key: string): string {
  if (!key) return "";
  return key.length <= 4 ? "****" : `****${key.slice(-4)}`;
}

/** 某用户客户端可见视图（不含明文密钥） */
export function toAiConfigView(userId: string): AiConfigView {
  const cfg = getAiConfig(userId);
  return {
    provider: cfg.provider,
    baseUrl: cfg.baseUrl,
    modelName: cfg.modelName,
    timeoutMs: cfg.timeoutMs,
    apiKeyConfigured: !!cfg.apiKey,
    apiKeyMasked: maskKey(cfg.apiKey),
  };
}

/** 从磁盘恢复按用户隔离的运行时配置（进程冷启动时调用；失败静默回退环境变量） */
async function loadAiConfigFromDisk(): Promise<void> {
  try {
    const raw = await fs.readFile(CONFIG_FILE, "utf8");
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return;

    const obj = parsed as Record<string, unknown>;
    const users = obj.users;
    // 旧版全局扁平结构（无 users）：无法归属到具体用户，直接忽略，避免回退为共享密钥
    if (!users || typeof users !== "object") return;

    const fallback = envFallback();
    const map = new Map<string, AiRuntimeConfig>();
    for (const [id, entry] of Object.entries(users as Record<string, unknown>)) {
      if (!entry || typeof entry !== "object") continue;
      const e = entry as Record<string, unknown>;
      map.set(id, {
        provider: toProvider(e.provider),
        apiKey: typeof e.apiKey === "string" ? e.apiKey : "",
        baseUrl: typeof e.baseUrl === "string" ? e.baseUrl : fallback.baseUrl,
        modelName: typeof e.modelName === "string" ? e.modelName : fallback.modelName,
        timeoutMs: Number(e.timeoutMs) || 30_000,
      });
    }
    runtimeByUser = map;
  } catch {
    // 无持久化文件或解析失败：忽略，使用环境变量
  }
}

/** 持久化按用户隔离的运行时配置到磁盘（密钥仅存服务端本地，.data/ 已 gitignore） */
export async function persistAiConfig(): Promise<void> {
  try {
    await fs.mkdir(CONFIG_DIR, { recursive: true });
    const users: Record<string, AiRuntimeConfig> = {};
    for (const [id, cfg] of runtimeByUser) {
      users[id] = cfg;
    }
    await fs.writeFile(CONFIG_FILE, JSON.stringify({ users }, null, 2), "utf8");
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