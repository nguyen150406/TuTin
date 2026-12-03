import { connection } from "next/server";
import { latestRecord } from "@/lib/check/repo";
import { defaultRepo } from "@/lib/check/service";
import { checkStore, pollView } from "@/lib/check/store";

// GET /api/check/[id] (SAA-26): trạng thái + các bước + kết quả, cho client mất kết nối hỏi lại mỗi 2 giây.
// Không có trong bộ nhớ máy chủ này (Vercel nhiều máy chủ / đã khởi động lại / quá 1 giờ) → đọc từ Postgres (SAA-13):
// lượt đang chạy ở máy khác cũng có bản lưu "đang chạy" kèm tiến trình (lib/check/service.ts).
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  const headers = { "Cache-Control": "no-store" };
  const record = await latestRecord(id, checkStore, defaultRepo());
  if (!record) return Response.json({ code: "khong_tim_thay", message: "Không tìm thấy lượt kiểm" }, { status: 404, headers });
  return Response.json(pollView(record), { headers });
}
