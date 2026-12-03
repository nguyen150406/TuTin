import { createSession, login, LoginInput } from "@/lib/ban-hang/auth";
import { sellerDb } from "@/lib/ban-hang/db";
import { bhError, limitPerIp, noStore, parseBody, setSessionCookie } from "@/lib/ban-hang/http";

// POST /api/ban-hang/dang-nhap {email, password}
export async function POST(req: Request) {
  try {
    const input = await parseBody(req, LoginInput);
    await limitPerIp(req, "dang-nhap", 40);
    const db = await sellerDb();
    const account = await login(db, input);
    await setSessionCookie(await createSession(db, account.id));
    return Response.json({ account }, { headers: noStore });
  } catch (e) {
    return bhError(e, "login");
  }
}
