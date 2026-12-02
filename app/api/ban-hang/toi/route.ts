import { connection } from "next/server";
import { accountFromToken } from "@/lib/ban-hang/auth";
import { sellerDb } from "@/lib/ban-hang/db";
import { bhError, noStore, sessionToken } from "@/lib/ban-hang/http";

// GET /api/ban-hang/toi → tài khoản đang đăng nhập (null nếu chưa).
export async function GET() {
  await connection();
  try {
    const account = await accountFromToken(await sellerDb(), await sessionToken());
    return Response.json({ account }, { headers: noStore });
  } catch (e) {
    return bhError(e, "me");
  }
}
