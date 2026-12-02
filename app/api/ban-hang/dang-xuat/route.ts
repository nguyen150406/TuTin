import { logout } from "@/lib/ban-hang/auth";
import { sellerDb } from "@/lib/ban-hang/db";
import { bhError, clearSessionCookie, noStore, sessionToken } from "@/lib/ban-hang/http";

// POST /api/ban-hang/dang-xuat → xóa phiên.
export async function POST() {
  try {
    await logout(await sellerDb(), await sessionToken());
    await clearSessionCookie();
    return Response.json({ ok: true }, { headers: noStore });
  } catch (e) {
    return bhError(e, "logout");
  }
}
