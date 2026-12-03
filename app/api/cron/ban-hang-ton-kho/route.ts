import { sql } from "drizzle-orm";
import { sellerDb } from "@/lib/ban-hang/db";
import { autoRebalance } from "@/lib/ban-hang/stock-alloc";
import { ban_hang_stock_alloc } from "@/lib/db/schema";
import { cronAuthorized } from "@/lib/watch";

// POST /api/cron/ban-hang-ton-kho – workflow dinh-ky.yml gọi mỗi 6 giờ (header `Authorization: Bearer <CRON_SECRET>`).
// Trợ lý xem lại hạn mức tồn kho của mọi shop đã chia (và đang bật tự động): sàn nào sắp hết thì chia lại, ghi nhật ký.
export async function POST(req: Request) {
  if (!cronAuthorized(req.headers)) return Response.json({ code: "khong_co_quyen" }, { status: 401 });
  const db = await sellerDb();
  const accounts = await db.selectDistinct({ id: ban_hang_stock_alloc.account_id }).from(ban_hang_stock_alloc).orderBy(sql`1`).limit(500);
  let rebalanced = 0;
  let failed = 0;
  for (const a of accounts) {
    try {
      if (await autoRebalance(db, a.id, "lich")) rebalanced++;
    } catch (e) {
      failed++;
      console.warn(JSON.stringify({ msg: "ban_hang_cron_rebalance_failed", error: e instanceof Error ? e.message.slice(0, 200) : String(e) }));
    }
  }
  return Response.json({ shops: accounts.length, rebalanced, failed });
}
