import { getDb } from "@/lib/db";
import { cancelWatch } from "@/lib/watch";

// POST /api/watch/cancel {token} – nút "Hủy canh giá" trên trang /huy-canh-gia. Không hủy bằng GET:
// trình quét thư của một số nhà mạng tự mở link trong email.
export async function POST(req: Request) {
  const db = getDb();
  if (!db) return Response.json({ code: "chua_bat", message: "Canh giá chưa bật" }, { status: 503 });
  const body = (await req.json().catch(() => ({}))) as { token?: unknown };
  const name = typeof body.token === "string" ? await cancelWatch(db, body.token) : undefined;
  if (!name) return Response.json({ code: "khong_tim_thay", message: "Link hủy không đúng hoặc canh giá đã kết thúc" }, { status: 404 });
  return Response.json({ ok: true, product_name: name });
}
