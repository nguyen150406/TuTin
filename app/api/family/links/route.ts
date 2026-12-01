import { z } from "zod";
import { familyDeps } from "@/lib/family";
import { badInput, familyError, notEnabled } from "@/lib/family/http";
import { listLinks, OwnerKey } from "@/lib/family/service";

// POST /api/family/links {owner_key} → danh sách người thân của máy này (email đã che). POST để khóa không nằm trên URL.
export async function POST(req: Request) {
  const deps = familyDeps();
  if (!deps) return notEnabled();
  const parsed = z.object({ owner_key: OwnerKey }).safeParse(await req.json().catch(() => undefined));
  if (!parsed.success) return badInput("Thiếu khóa thiết bị");
  try {
    return Response.json({ links: await listLinks(parsed.data.owner_key, deps) }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return familyError(e, "list");
  }
}
