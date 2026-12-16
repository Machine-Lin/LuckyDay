import { NextResponse } from "next/server";
import { getRelayTask } from "@/lib/ai-relay";

/**
 * H2：查询 AI 解读任务状态（《接口设计文档》§4.1.2）
 * GET /api/ai/fortune-explanation/{request_id}
 * 按 request_id 查询任务状态，用于任务状态管理，防止重复调用（FR-608）。
 * 记录不存在返回 10008（§2.2）。
 */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ request_id: string }> }
) {
  const { request_id } = await params;
  const task = getRelayTask(request_id);

  if (!task) {
    return NextResponse.json({ code: 10008, message: "record not found", data: null });
  }

  if (task.status === "SUCCESS" && task.data) {
    return NextResponse.json({ code: 0, message: "success", data: task.data });
  }
  if (task.status === "FAILED") {
    return NextResponse.json({
      code: 0,
      message: "success",
      data: { request_id: task.request_id, input_fingerprint: task.input_fingerprint, status: "FAILED" },
    });
  }
  return NextResponse.json({
    code: 0,
    message: "success",
    data: { request_id: task.request_id, input_fingerprint: task.input_fingerprint, status: "PENDING" },
  });
}