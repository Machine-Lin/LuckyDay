import { NextResponse } from "next/server";
import {
  AI_PROVIDER_PRESETS,
  ensureConfigLoaded,
  persistAiConfig,
  setAiConfig,
  toAiConfigView,
  type AiProvider,
} from "@/lib/ai-config";
import { resolveUserId } from "@/lib/user-identity";

/**
 * AI 运行时配置接口（H3）
 * GET  /api/ai/config —— 读取当前用户配置（密钥仅回显掩码，不回显明文，NFR-07）
 * PUT  /api/ai/config —— 更新当前用户配置（apiKey 留空表示保留现有密钥）
 *
 * 按匿名用户 ID（HttpOnly Cookie）隔离：每个用户各自配置一份密钥，互不覆盖。
 * 支持「密钥运行时配置 / 使用自注册 Gitee AI」：provider 可选 deepseek / gitee / custom，
 * 均走 OpenAI 兼容 /chat/completions。
 */

const PROVIDERS: AiProvider[] = ["deepseek", "gitee", "custom"];

function ok(data: unknown) {
  return NextResponse.json({ code: 0, message: "success", data });
}

function fail(code: number, message: string) {
  return NextResponse.json({ code, message, data: null }, { status: 400 });
}

/** 若本次请求生成了新的匿名用户 ID，则将 Set-Cookie 附加到响应，完成身份落盘 */
function withCookie(res: NextResponse, setCookie: string | null): NextResponse {
  if (setCookie) res.headers.set("Set-Cookie", setCookie);
  return res;
}

export async function GET(req: Request) {
  await ensureConfigLoaded();
  const { userId, setCookie } = resolveUserId(req);
  return withCookie(ok(toAiConfigView(userId)), setCookie);
}

export async function PUT(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return fail(10001, "invalid JSON body");
  }
  if (!body || typeof body !== "object") {
    return fail(10001, "invalid body");
  }
  const b = body as Record<string, unknown>;

  const provider = b.provider;
  if (provider !== undefined) {
    if (typeof provider !== "string" || !PROVIDERS.includes(provider as AiProvider)) {
      return fail(10001, "provider must be deepseek | gitee | custom");
    }
  }

  let baseUrl = typeof b.baseUrl === "string" ? b.baseUrl.trim() : undefined;
  let modelName = typeof b.modelName === "string" ? b.modelName.trim() : undefined;
  const apiKey = typeof b.apiKey === "string" ? b.apiKey.trim() : undefined;
  const timeoutMs = b.timeoutMs === undefined ? undefined : Number(b.timeoutMs);

  if (timeoutMs !== undefined && (!Number.isFinite(timeoutMs) || timeoutMs < 1000 || timeoutMs > 120_000)) {
    return fail(10001, "timeoutMs must be between 1000 and 120000");
  }

  // 选择预设提供商且未显式覆盖 baseUrl/modelName 时，套用预设默认值
  if (provider && PROVIDERS.includes(provider as AiProvider)) {
    const preset = AI_PROVIDER_PRESETS[provider as AiProvider];
    if (baseUrl === undefined || baseUrl === "") baseUrl = preset.baseUrl;
    if (modelName === undefined || modelName === "") modelName = preset.modelName;
  }

  await ensureConfigLoaded();
  const { userId, setCookie } = resolveUserId(req);
  setAiConfig(userId, { provider: provider as AiProvider | undefined, apiKey, baseUrl, modelName, timeoutMs });
  await persistAiConfig();

  return withCookie(ok(toAiConfigView(userId)), setCookie);
}