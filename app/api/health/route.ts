import { connection } from "next/server";
import { pingDb } from "@/lib/db";
import { deployCommit } from "@/lib/env";

// Healthcheck cho Render và uptime monitor (docs/08-van-hanh.md mục 4, 6).
// DB lỗi vẫn trả 200 kèm db=false: app vẫn chạy được bằng kho bộ nhớ (chỉ mất cache / lịch sử),
// trả 503 sẽ khiến Render coi bản deploy là hỏng hoặc khởi động lại liên tục. Theo dõi db=false trong log / monitor.
export async function GET() {
  await connection(); // luôn chạy lúc có request, không prerender lúc build
  // Máy chủ mới khởi động phải mở kết nối DB (TLS + đăng nhập) – từ Vercel tới DB Render có thể quá 2 giây → chờ tới 5 giây
  // để không báo db=false giả.
  const db = await pingDb(5000);
  return Response.json(
    {
      ok: true,
      db: db ?? "khong_cau_hinh",
      commit: deployCommit(),
      time: new Date().toISOString(),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
