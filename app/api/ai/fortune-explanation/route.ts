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

/**
 * H1：提交 AI 白话解读任务（《接口设计文档》§4.1.1）
 * POST /api/ai/fortune-explanation
 *
 * 服务端职责：保护 AI API 密钥（NFR-07，仅读服务端 env）→ 调用云端模型（30s 超时）
 * → 校验输出（10006 格式 / 10007 结论冲突）→ 降级错误码映射（§2.2）。
 * 幂等：同 request_id 已完成返回 10002；执行中返回 10003；H2 可查询状态（FR-607/FR-608）。
 */
export async function POST(req: Request) {
  // 1. 解析并校验参数（10001）
  let relayReq;
  try {
    relayReq = validateRelayRequest(await req.json());
  } catch (err) {
    return fail(err, 10001);
  }

  // 2. 幂等：同 request_id 已完成 → 10002；执行中 → 10003
  const existing = getRelayTask(relayReq.request_id);
  if (existing) {
    if (existing.status === "SUCCESS" && existing.data) {
      return NextResponse.json({ code: 10002, message: "duplicate request", data: existing.data });
    }
    if (existing.status === "PENDING") {
      return NextResponse.json({
        code: 10003,
        message: "task is running",
        data: { request_id: relayReq.request_id, input_fingerprint: existing.input_fingerprint, status: "PENDING" },
      });
    }
  }

  // 3. 输入指纹：客户端补充字段优先，否则由服务端内容确定性推导（FR-605）
  const inputFingerprint = relayReq.input_fingerprint ?? (await deriveContentFingerprint(relayReq));

  // 4. 落 PENDING 状态（供 H2 查询）
  setRelayTask({
    request_id: relayReq.request_id,
    input_fingerprint: inputFingerprint,
    status: "PENDING",
  });

  // 5. 调用云端模型（30s 超时）并校验输出
  try {
    const raw = await callCloudModel(relayReq, {});
    const explanation = parseAndValidateOutput(raw, relayReq);

    const data: AiRelaySuccessData = {
      request_id: relayReq.request_id,
      input_fingerprint: inputFingerprint,
      status: "SUCCESS",
      explanation,
      model_name: getAiConfig().modelName || "default",
      prompt_version: relayReq.prompt_version,
    };
    setRelayTask({
      request_id: relayReq.request_id,
      input_fingerprint: inputFingerprint,
      status: "SUCCESS",
      data,
    });
    return NextResponse.json({ code: 0, message: "success", data });
  } catch (err) {
    const code = err instanceof RelayError ? err.code : 10005;
    const message = err instanceof RelayError ? err.message : "AI service error";
    setRelayTask({
      request_id: relayReq.request_id,
      input_fingerprint: inputFingerprint,
      status: "FAILED",
      error: message,
    });
    return fail(err, code);
  }
}

function fail(err: unknown, fallbackCode: number): NextResponse {
  const code = err instanceof RelayError ? err.code : fallbackCode;
  const message = err instanceof RelayError ? err.message : "invalid request";
  return NextResponse.json({ code, message, data: null }, { status: code === 10001 ? 400 : 200 });
}