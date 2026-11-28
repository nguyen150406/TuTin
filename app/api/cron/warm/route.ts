import { warmExamples } from "@/lib/check/warm";
import { getDb } from "@/lib/db";
import { cronAuthorized } from "@/lib/watch";

// POST /api/cron/warm – làm nóng cache cho ví dụ Thử nhanh (workflow dinh-ky.yml, header Bearer CRON_SECRET).
// Không có DB thì không có cache 24h → không làm gì.
export async function POST(req: Request) {
  if (!cronAuthorized(req.headers)) return Response.json({ code: "khong_co_quyen" }, { status: 401 });
  if (!getDb()) return Response.json({ code: "chua_bat", message: "Cần DATABASE_URL để giữ cache" }, { status: 503 });
  return Response.json({ results: await warmExamples() });
}
