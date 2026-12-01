import type { NextRequest } from "next/server";
import { defaultLimitStore } from "@/lib/check/service";
import { env } from "@/lib/env";
import { familyDeps } from "@/lib/family";
import { badInput, familyError, notEnabled } from "@/lib/family/http";
import { invite, InviteRequest } from "@/lib/family/service";
import { clientIp, hashIp, vnDay } from "@/lib/limits";

// POST /api/family/invite {owner_key, owner_label, recipient_label, email} → gửi email mời; người nhận phải tự bấm đồng ý.
const INVITES_PER_IP_PER_DAY = 5;

export async function POST(req: NextRequest) {
  const deps = familyDeps();
  if (!deps) return notEnabled();
  const parsed = InviteRequest.safeParse(await req.json().catch(() => undefined));
  if (!parsed.success) return badInput("Cần tên của bạn, tên gọi người thân và email hợp lệ");
  // Không lấy được IP thì dùng chung một ô đếm, không bỏ qua giới hạn (lời mời là email gửi tới địa chỉ người khác).
  const ip = clientIp(req.headers);
  const bucket = ip ? hashIp(ip, env().CRON_SECRET) : "khong-ro-ip";
  if (!(await defaultLimitStore().reserve(`family:${bucket}`, vnDay(), INVITES_PER_IP_PER_DAY).catch(() => true))) {
    return Response.json({ code: "het_luot", message: "Hôm nay bạn đã gửi nhiều lời mời, mai thử lại nhé" }, { status: 429 });
  }
  try {
    return Response.json(await invite(parsed.data, deps), { status: 201 });
  } catch (e) {
    return familyError(e, "invite");
  }
}
