import { z } from "zod";
import { loadFinishedCase } from "@/lib/check/shared";
import { familyDeps } from "@/lib/family";
import { badInput, familyError, notEnabled } from "@/lib/family/http";
import { OwnerKey, sendAlert } from "@/lib/family/service";

// POST /api/family/alert {owner_key, check_id} – người dùng BẤM gửi cảnh báo; service kiểm consent ngay lúc gửi,
// chỉ gửi bản đã che PII, chống gửi lặp bằng idempotency key (Architecture mục 4.5, 11).
export async function POST(req: Request) {
  const deps = familyDeps();
  if (!deps) return notEnabled();
  const parsed = z.object({ owner_key: OwnerKey, check_id: z.uuid() }).safeParse(await req.json().catch(() => undefined));
  if (!parsed.success) return badInput("Thiếu thông tin phiếu kiểm");
  try {
    const out = await sendAlert(parsed.data.owner_key, parsed.data.check_id, { ...deps, loadCase: async (id) => (await loadFinishedCase(id))?.result });
    console.log(JSON.stringify({ msg: "family_alert", check_id: parsed.data.check_id, ...out }));
    return Response.json(out);
  } catch (e) {
    return familyError(e, "alert");
  }
}
