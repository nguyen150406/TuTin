import type { NextRequest } from "next/server";
import { loadFinished } from "@/lib/check/shared";
import { getDb } from "@/lib/db";
import { env } from "@/lib/env";
import { clientIp, dbLimitStore, hashIp } from "@/lib/limits";
import { createWatch, WatchError, WatchRequest, watchRuntime } from "@/lib/watch";
import { errorText } from "@/lib/log";

// POST /api/watch {check_id, email, target_vnd} → bật canh giá, gửi email xác nhận (SAA-34, docs/02 mục 10).
export async function POST(req: NextRequest) {
  const rt = watchRuntime();
  if (!rt) return Response.json({ code: "chua_bat", message: "Canh giá chưa bật trên máy chủ này" }, { status: 503 });
  const parsed = WatchRequest.safeParse(await req.json().catch(() => undefined));
  if (!parsed.success) return Response.json({ code: "loi_dau_vao", message: "Cần email hợp lệ và giá mong muốn (số đồng)" }, { status: 400 });
  const ip = clientIp(req.headers);
  try {
    const out = await createWatch(parsed.data, {
      ...rt,
      loadResult: async (id) => (await loadFinished(id))?.result,
      limits: dbLimitStore(getDb()!),
      ipHash: ip ? hashIp(ip, env().CRON_SECRET) : undefined,
    });
    return Response.json(out, { status: 201 });
  } catch (e) {
    if (e instanceof WatchError) return Response.json({ code: e.code, message: e.message }, { status: e.status });
    console.error(JSON.stringify({ msg: "watch_create_failed", error: errorText(e) }));
    return Response.json({ code: "loi_he_thong", message: "Có lỗi phía TuTin, bạn thử lại nhé" }, { status: 500 });
  }
}
