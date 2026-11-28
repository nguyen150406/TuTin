import { connection } from "next/server";
import { pingDb } from "@/lib/db";

// Healthcheck cho Render và uptime monitor (docs/08-van-hanh.md mục 4, 6).
// DB lỗi vẫn trả 200 kèm db=false: app vẫn chạy được bằng kho bộ nhớ (chỉ mất cache / lịch sử),
// trả 503 sẽ khiến Render coi bản deploy là hỏng hoặc khởi động lại liên tục. Theo dõi db=false trong log / monitor.
export async function GET() {
  await connection(); // luôn chạy lúc có request, không prerender lúc build
  const db = await pingDb();
  return Response.json(
    {
      ok: true,
      db: db ?? "khong_cau_hinh",
      commit: process.env.RENDER_GIT_COMMIT?.slice(0, 7) ?? "local",
      time: new Date().toISOString(),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
