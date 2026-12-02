import { createDemoAccount, createSession } from "@/lib/ban-hang/auth";
import { sellerDb } from "@/lib/ban-hang/db";
import { seedDemoShop } from "@/lib/ban-hang/demo";
import { bhError, limitPerIp, noStore, setSessionCookie } from "@/lib/ban-hang/http";

// POST /api/ban-hang/dung-thu → tạo shop mẫu riêng (dữ liệu 4 sàn, 90 ngày) và đăng nhập vào shop đó.
export async function POST(req: Request) {
  try {
    await limitPerIp(req, "dung-thu", 20);
    const db = await sellerDb();
    const account = await createDemoAccount(db);
    await seedDemoShop(db, account.id);
    await setSessionCookie(await createSession(db, account.id));
    return Response.json({ account }, { status: 201, headers: noStore });
  } catch (e) {
    return bhError(e, "demo");
  }
}
