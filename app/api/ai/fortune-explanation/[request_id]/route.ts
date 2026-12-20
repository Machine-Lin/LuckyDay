import { NextResponse } from "next/server";
import { getRelayTask } from "@/lib/ai-relay";
import { resolveUserId } from "@/lib/user-identity";

/**
 * H2：查询 AI 解读任务状态（《接口设计文档》§4.1.2）
 * GET /api/ai/fortune-explanation/{request_id}
 * 按 request_id + 匿名用户 ID 查询任务状态（按用户隔离），
 * 用于任务状态管理，防止重复调用（FR-608）。记录不存在返回 10008（§2.2）。
 */

/** 若本次请求生成了新的匿名用户 ID，则将 Set-Cookie 附加到响应 */
function withCookie(res: NextResponse, setCookie: string | null): NextResponse {
  if (setCookie) res.headers.set("Set-Cookie", setCookie);
  return res;
}

export async function GET(
  req: Request,
  { params }: { params: Promise<{ request_id: string }> }
) {
  const { request_id } = await params;
  const { userId, setCookie } = resolveUserId(req);
  const task = getRelayTask(userId, request_id);

  if (!task) {
    return withCookie(
      NextResponse.json({ code: 10008, message: "record not found", data: null }),
      setCookie,
    );
  }

  if (task.status === "SUCCESS" && task.data) {
    return withCookie(NextResponse.json({ code: 0, message: "success", data: task.data }), setCookie);
  }
  if (task.status === "FAILED") {
    return withCookie(
      NextResponse.json({
        code: 0,
        message: "success",
        data: { request_id: task.request_id, input_fingerprint: task.input_fingerprint, status: "FAILED" },
      }),
      setCookie,
    );
  }
  return withCookie(
    NextResponse.json({
      code: 0,
      message: "success",
      data: { request_id: task.request_id, input_fingerprint: task.input_fingerprint, status: "PENDING" },
    }),
    setCookie,
  );
}