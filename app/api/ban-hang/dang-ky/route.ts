import { createSession, register, RegisterInput } from "@/lib/ban-hang/auth";
import { sellerDb } from "@/lib/ban-hang/db";
import { bhError, limitPerIp, noStore, parseBody, setSessionCookie } from "@/lib/ban-hang/http";

// POST /api/ban-hang/dang-ky {email, password, shop_name} → tạo tài khoản người bán + đăng nhập luôn.
export async function POST(req: Request) {
  try {
    const input = await parseBody(req, RegisterInput);
    await limitPerIp(req, "dang-ky", 10);
    const db = await sellerDb();
    const account = await register(db, input);
    await setSessionCookie(await createSession(db, account.id));
    return Response.json({ account }, { status: 201, headers: noStore });
  } catch (e) {
    return bhError(e, "register");
  }
}
