import { connection } from "next/server";
import { desc, eq } from "drizzle-orm";
import { inventoryForecast, loadShopData, overview, productPerformance } from "@/lib/ban-hang/analytics";
import { productImageUrls } from "@/lib/ban-hang/catalog";
import { bhError, noStore, requireAccount } from "@/lib/ban-hang/http";
import { ban_hang_imports } from "@/lib/db/schema";

// GET /api/ban-hang/tong-quan?days=30 → tổng quan nhiều sàn, cảnh báo tồn kho, sản phẩm bán chạy, lần nhập gần nhất.
export async function GET(req: Request) {
  await connection();
  try {
    const { db, account } = await requireAccount();
    const days = [7, 14, 30, 60, 90].includes(Number(new URL(req.url).searchParams.get("days"))) ? Number(new URL(req.url).searchParams.get("days")) : 30;
    const [data, images] = await Promise.all([loadShopData(db, account.id, { days: days * 2 + 1 }), productImageUrls(db, account.id)]);
    const inv = inventoryForecast(data);
    const imports = await db.select().from(ban_hang_imports).where(eq(ban_hang_imports.account_id, account.id)).orderBy(desc(ban_hang_imports.created_at)).limit(1);
    return Response.json(
      {
        account,
        has_data: data.lines.length > 0 || data.products.length > 0,
        overview: overview(data, days),
        inventory: { items: inv.items.filter((i) => ["het_hang", "sap_het", "can_nhap"].includes(i.status)).slice(0, 6), totals: inv.totals },
        top_products: productPerformance(data, { days, limit: 6 }).items,
        last_import: imports[0] ?? null,
        images,
      },
      { headers: noStore },
    );
  } catch (e) {
    return bhError(e, "overview");
  }
}
