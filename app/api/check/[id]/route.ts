import { connection } from "next/server";
import { defaultRepo } from "@/lib/check/service";
import { checkStore, toView } from "@/lib/check/store";

// GET /api/check/[id] (SAA-26): trạng thái + các bước + kết quả, cho client mất kết nối hỏi lại mỗi 2 giây.
// Không còn trong bộ nhớ (đã khởi động lại / quá 1 giờ) → đọc từ Postgres (SAA-13).
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  const headers = { "Cache-Control": "no-store" };
  let view = checkStore.view(id);
  if (!view) {
    const saved = await defaultRepo()
      ?.load(id)
      .catch(() => undefined);
    if (saved) view = toView(saved);
  }
  if (!view) return Response.json({ code: "khong_tim_thay", message: "Không tìm thấy lượt kiểm" }, { status: 404, headers });
  return Response.json(view, { headers });
}
