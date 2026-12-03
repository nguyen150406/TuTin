import { after, type NextRequest } from "next/server";
import { CheckRequest, startCheck } from "@/lib/check/service";
import { checkStream, SSE_HEADERS } from "@/lib/check/sse";
import { clientOf } from "@/lib/check/client";
import { checkStore } from "@/lib/check/store";
import { linkForSession } from "@/lib/account/checks";
import { sellerDb } from "@/lib/ban-hang/db";
import { sessionToken } from "@/lib/ban-hang/http";
import { errorText } from "@/lib/log";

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
  // Đã đăng nhập tài khoản TuTin → gắn lượt vào "Món đã kiểm". Không chặn luồng; lỗi chỉ ghi log (không có chữ người dùng).
  const token = await sessionToken();
  if (token) after(() => linkToAccount(token, started.record.id));
  // Trên Vercel máy chủ có thể bị đóng băng ngay khi trả xong response → after() giữ máy chủ tới khi lượt chạy + lưu DB +
  // ghi hạn mức xong (kể cả khi người dùng tắt app giữa chừng). Luồng chỉ gửi "done" khi bản ghi cuối đã lưu DB, để lượt
  // bấm trả lời / hỏi tiếp rơi vào máy chủ khác vẫn đọc được (thấy 03/12: bấm trả lời bị "không tìm thấy").
  after(() => started.done);
  return new Response(checkStream(checkStore, started.record.id, { signal: req.signal, holdDone: started.saved }), { headers: SSE_HEADERS });
}

async function linkToAccount(token: string, checkId: string) {
  try {
    await linkForSession(await sellerDb(), token, checkId);
  } catch (e) {
    console.error(JSON.stringify({ msg: "account_link_failed", check_id: checkId, error: errorText(e, 200) }));
  }
}
