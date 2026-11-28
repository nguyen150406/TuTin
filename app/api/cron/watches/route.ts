import { cronAuthorized, runWatches, watchRuntime } from "@/lib/watch";

// POST /api/cron/watches – workflow GitHub Actions gọi mỗi 6 giờ (.github/workflows/canh-gia.yml), header
// `Authorization: Bearer <CRON_SECRET>`. `?force=1` đọc lại ngay cả watch vừa kiểm (quay video demo).
export async function POST(req: Request) {
  if (!cronAuthorized(req.headers)) return Response.json({ code: "khong_co_quyen" }, { status: 401 });
  const rt = watchRuntime();
  if (!rt) return Response.json({ code: "chua_bat", message: "Thiếu DATABASE_URL / RESEND_API_KEY / EMAIL_FROM / APP_URL" }, { status: 503 });
  const force = new URL(req.url).searchParams.get("force") === "1";
  return Response.json(await runWatches({ db: rt.db, mailer: rt.mailer, force }));
}
