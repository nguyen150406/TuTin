import { z } from "zod";
import { familyDeps } from "@/lib/family";
import { badInput, familyError, notEnabled } from "@/lib/family/http";
import { respond } from "@/lib/family/service";

// POST /api/family/respond {token, accept} – người nhận đồng ý / từ chối / hủy nhận cảnh báo (bấm nút, không tự đồng ý khi mở link).
export async function POST(req: Request) {
  const deps = familyDeps();
  if (!deps) return notEnabled();
  const parsed = z.object({ token: z.string().min(10).max(100), accept: z.boolean() }).safeParse(await req.json().catch(() => undefined));
  if (!parsed.success) return badInput("Lời mời không hợp lệ");
  try {
    return Response.json(await respond(parsed.data.token, parsed.data.accept, deps));
  } catch (e) {
    return familyError(e, "respond");
  }
}
