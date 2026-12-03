import { createDemoAccount, createSession } from "@/lib/ban-hang/auth";
import { sellerDb } from "@/lib/ban-hang/db";
import { seedDemoShop } from "@/lib/ban-hang/demo";
import { seedDemoAllocations } from "@/lib/ban-hang/demo-kho";
import { seedDemoInsights } from "@/lib/ban-hang/demo-lai";
import { bhError, limitPerIp, noStore, setSessionCookie } from "@/lib/ban-hang/http";

// POST /api/ban-hang/dung-thu → tạo shop mẫu riêng (dữ liệu 4 sàn + QR MoMo, 90 ngày; mốc phí, chi phí quảng cáo mẫu) và đăng nhập vào shop đó.
export async function POST(req: Request) {
  try {
    await limitPerIp(req, "dung-thu", 20);
    const db = await sellerDb();
    const account = await createDemoAccount(db);
    await seedDemoShop(db, account.id);
    // Phần mẫu "lãi thật" (mốc phí, chi phí, đơn QR MoMo) lỗi thì shop mẫu vẫn dùng được với dữ liệu 4 sàn.
    await seedDemoInsights(db, account.id).catch((e) => console.warn(JSON.stringify({ msg: "ban_hang_demo_insights_failed", error: e instanceof Error ? e.message.slice(0, 200) : String(e) })));
    // Hạn mức mẫu chia đều từ 12 ngày trước (đã lệch) → trợ lý chia tồn kho có việc để làm ngay.
    await seedDemoAllocations(db, account.id).catch((e) => console.warn(JSON.stringify({ msg: "ban_hang_demo_alloc_failed", error: e instanceof Error ? e.message.slice(0, 200) : String(e) })));
    await setSessionCookie(await createSession(db, account.id));
    return Response.json({ account }, { status: 201, headers: noStore });
  } catch (e) {
    return bhError(e, "demo");
  }
}
