import { connection } from "next/server";
import { checkStore } from "@/lib/check/store";

// GET /api/check/[id] (SAA-26): trạng thái + các bước + kết quả, cho client mất kết nối hỏi lại mỗi 2 giây.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  const view = checkStore.view(id);
  if (!view) return Response.json({ code: "khong_tim_thay", message: "Không tìm thấy lượt kiểm" }, { status: 404, headers: { "Cache-Control": "no-store" } });
  return Response.json(view, { headers: { "Cache-Control": "no-store" } });
}
