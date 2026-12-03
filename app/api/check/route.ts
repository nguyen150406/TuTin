import type { NextRequest } from "next/server";
import { CheckRequest, startCheck } from "@/lib/check/service";
import { checkStream, SSE_HEADERS } from "@/lib/check/sse";
import { clientOf } from "@/lib/check/client";
import { checkStore } from "@/lib/check/store";

// POST /api/check (SAA-26, docs/02 mục 8): {input} hoặc {check_id, answer} → luồng text/event-stream.
// Handler POST luôn chạy theo request (không cần connection()); không dùng `export const dynamic` (cacheComponents).
export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ code: "loi_dau_vao", message: "Cần JSON {input} hoặc {check_id, answer}" }, { status: 400 });
  }
  const parsed = CheckRequest.safeParse(body);
  if (!parsed.success) {
    return Response.json({ code: "loi_dau_vao", message: "Cần {input} (≤ 4.000 ký tự, có thể kèm {qr, hints}) hoặc {check_id, answer}" }, { status: 400 });
  }
  const started = await startCheck(parsed.data, { client: clientOf(req) });
  if ("error" in started) {
    return Response.json({ code: started.error.code, message: started.error.message }, { status: started.error.status });
  }
  return new Response(checkStream(checkStore, started.record.id, { signal: req.signal }), { headers: SSE_HEADERS });
}
