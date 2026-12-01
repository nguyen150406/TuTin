import { z } from "zod";
import { familyDeps } from "@/lib/family";
import { badInput, familyError, notEnabled } from "@/lib/family/http";
import { OwnerKey, revokeByOwner } from "@/lib/family/service";

// POST /api/family/revoke {owner_key, link_id} – chủ thu hồi quyền nhận cảnh báo; email người nhận bị xóa.
export async function POST(req: Request) {
  const deps = familyDeps();
  if (!deps) return notEnabled();
  const parsed = z.object({ owner_key: OwnerKey, link_id: z.uuid() }).safeParse(await req.json().catch(() => undefined));
  if (!parsed.success) return badInput("Thiếu thông tin liên kết");
  try {
    await revokeByOwner(parsed.data.owner_key, parsed.data.link_id, deps);
    return Response.json({ ok: true });
  } catch (e) {
    return familyError(e, "revoke");
  }
}
