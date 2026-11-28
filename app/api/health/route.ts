import { connection } from "next/server";

// Healthcheck cho Railway và uptime monitor (docs/08-van-hanh.md mục 4, 6).
// SAA-13 thêm kiểm kết nối Postgres: lỗi DB thì trả 503.
export async function GET() {
  await connection(); // luôn chạy lúc có request, không prerender lúc build
  return Response.json(
    {
      ok: true,
      commit: process.env.RAILWAY_GIT_COMMIT_SHA?.slice(0, 7) ?? "local",
      time: new Date().toISOString(),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
