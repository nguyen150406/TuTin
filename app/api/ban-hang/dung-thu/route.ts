import { createDemoAccount, createSession } from "@/lib/ban-hang/auth";
import { sellerDb } from "@/lib/ban-hang/db";
import { MINH_CHAU, seedDemoShop } from "@/lib/ban-hang/demo";
import { GOM, seedGomSourcing } from "@/lib/ban-hang/demo-gom";
import { seedDemoAllocations } from "@/lib/ban-hang/demo-kho";
import { seedDemoInsights } from "@/lib/ban-hang/demo-lai";
import { bhError, limitPerIp, noStore, setSessionCookie } from "@/lib/ban-hang/http";

const warn = (msg: string) => (e: unknown) => console.warn(JSON.stringify({ msg, error: e instanceof Error ? e.message.slice(0, 200) : String(e) }));

// POST /api/ban-hang/dung-thu {shop?: "gom" | "minh_chau"} (mặc định gốm – thẻ chính ở trang chào; minh_chau nằm ở dòng "Tài khoản mẫu khác") → tạo shop mẫu riêng (dữ liệu 4 sàn + QR MoMo, 90 ngày; mốc phí,
// chi phí quảng cáo mẫu; shop gốm có thêm nhà cung cấp, báo giá, phiếu kho) và đăng nhập vào shop đó.
export async function POST(req: Request) {
  try {
    await limitPerIp(req, "dung-thu", 20);
    const body = (await req.json().catch(() => ({}))) as { shop?: unknown };
    const profile = body?.shop === "minh_chau" ? MINH_CHAU : GOM;
    const db = await sellerDb();
    const now = new Date(); // một mốc cho mọi phần: phiếu kho mẫu tính ngược từ đúng các đơn đã sinh
    const account = await createDemoAccount(db, now, profile.shopName);
    await seedDemoShop(db, account.id, now, profile);
    // Các phần phụ lỗi thì shop mẫu vẫn dùng được với dữ liệu 4 sàn.
    await seedDemoInsights(db, account.id, now, profile).catch(warn("ban_hang_demo_insights_failed"));
    if (profile.key === "gom") await seedGomSourcing(db, account.id, now).catch(warn("ban_hang_demo_sourcing_failed"));
    // Hạn mức mẫu chia đều từ 12 ngày trước (đã lệch) → trợ lý chia tồn kho có việc để làm ngay.
    await seedDemoAllocations(db, account.id, now).catch(warn("ban_hang_demo_alloc_failed"));
    await setSessionCookie(await createSession(db, account.id));
    return Response.json({ account }, { status: 201, headers: noStore });
  } catch (e) {
    return bhError(e, "demo");
  }
}
