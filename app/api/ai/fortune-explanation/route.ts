import { NextResponse } from "next/server";
import {
  callCloudModel,
  deriveContentFingerprint,
  getRelayTask,
  parseAndValidateOutput,
  RelayError,
  setRelayTask,
  validateRelayRequest,
  type AiRelaySuccessData,
} from "@/lib/ai-relay";
import { getAiConfig } from "@/lib/ai-config";
import { checkRateLimit, getClientKey, pruneRateLimits } from "@/lib/rate-limit";
import { resolveUserId } from "@/lib/user-identity";

/**
 * H1：提交 AI 白话解读任务（《接口设计文档》§4.1.1）
 * POST /api/ai/fortune-explanation
 *
 * 服务端职责：保护 AI API 密钥（NFR-07，仅读服务端 env）→ 调用云端模型（30s 超时）
 * → 校验输出（10006 格式 / 10007 结论冲突）→ 降级错误码映射（§2.2）。
 * 幂等：同 request_id 已完成返回 10002；执行中返回 10003；H2 可查询状态（FR-607/FR-608）。
 *
 * 部署保护：可选鉴权（AI_RELAY_TOKEN 命中才放行）+ 按客户端限流（防白嫖额度）。
 */

/** 常量时间比较（避免时序侧信道；长度不同直接拒绝） */
function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/** 若本次请求生成了新的匿名用户 ID，则将 Set-Cookie 附加到响应，完成身份落盘 */
function withCookie(res: NextResponse, setCookie: string | null): NextResponse {
  if (setCookie) res.headers.set("Set-Cookie", setCookie);
  return res;
}

export async function POST(req: Request) {
  // 0. 身份：匿名用户 ID（HttpOnly Cookie），用于按用户隔离 AI 密钥（方案 B）
  const { userId, setCookie } = resolveUserId(req);

  // 0.1 鉴权（可选）：部署时配置了 AI_RELAY_TOKEN 则必须携带匹配的 x-relay-token
  const relayToken = process.env.AI_RELAY_TOKEN;
  if (relayToken) {
    const provided = req.headers.get("x-relay-token") ?? "";
    if (!safeEqual(provided, relayToken)) {
      return withCookie(
        NextResponse.json(
          { code: 10012, message: "unauthorized", data: null },
          { status: 403 },
        ),
        setCookie,
      );
    }
  }

  // 0.2 限流：按客户端来源限流，防止公开中转接口被白嫖 AI 额度（429）
  pruneRateLimits();
  const rl = checkRateLimit(getClientKey(req));
  if (!rl.allowed) {
    return withCookie(
      NextResponse.json(
        { code: 10011, message: `rate limited, retry after ${rl.retryAfterSec}s`, data: null },
        { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } },
      ),
      setCookie,
    );
  }

  // 1. 解析并校验参数（10001）
  let relayReq;
  try {
    relayReq = validateRelayRequest(await req.json());
  } catch (err) {
    return withCookie(fail(err, 10001), setCookie);
  }

  // 2. 幂等：同 request_id 已完成 → 10002；执行中 → 10003（按用户隔离）
  const existing = getRelayTask(userId, relayReq.request_id);
  if (existing) {
    if (existing.status === "SUCCESS" && existing.data) {
      return withCookie(
        NextResponse.json({ code: 10002, message: "duplicate request", data: existing.data }),
        setCookie,
      );
    }
    if (existing.status === "PENDING") {
      return withCookie(
        NextResponse.json({
          code: 10003,
          message: "task is running",
          data: { request_id: relayReq.request_id, input_fingerprint: existing.input_fingerprint, status: "PENDING" },
        }),
        setCookie,
      );
    }
  }

  // 3. 输入指纹：客户端补充字段优先，否则由服务端内容确定性推导（FR-605）
  const inputFingerprint = relayReq.input_fingerprint ?? (await deriveContentFingerprint(relayReq));

  // 4. 落 PENDING 状态（供 H2 查询）
  setRelayTask({
    user_id: userId,
    request_id: relayReq.request_id,
    input_fingerprint: inputFingerprint,
    status: "PENDING",
  });

  // 5. 调用云端模型（30s 超时）并校验输出
  try {
    const raw = await callCloudModel(relayReq, {}, userId);
    const explanation = parseAndValidateOutput(raw, relayReq);

    const data: AiRelaySuccessData = {
      request_id: relayReq.request_id,
      input_fingerprint: inputFingerprint,
      status: "SUCCESS",
      explanation,
      model_name: getAiConfig(userId).modelName || "default",
      prompt_version: relayReq.prompt_version,
    };
    setRelayTask({
      user_id: userId,
      request_id: relayReq.request_id,
      input_fingerprint: inputFingerprint,
      status: "SUCCESS",
      data,
    });
    return withCookie(NextResponse.json({ code: 0, message: "success", data }), setCookie);
  } catch (err) {
    const code = err instanceof RelayError ? err.code : 10005;
    const message = err instanceof RelayError ? err.message : "AI service error";
    setRelayTask({
      user_id: userId,
      request_id: relayReq.request_id,
      input_fingerprint: inputFingerprint,
      status: "FAILED",
      error: message,
    });
    return withCookie(fail(err, code, message), setCookie);
  }
}

function fail(err: unknown, fallbackCode: number, fallbackMessage = "invalid request"): NextResponse {
  const code = err instanceof RelayError ? err.code : fallbackCode;
  const message = err instanceof RelayError ? err.message : fallbackMessage;
  return NextResponse.json({ code, message, data: null }, { status: code === 10001 ? 400 : 200 });
}