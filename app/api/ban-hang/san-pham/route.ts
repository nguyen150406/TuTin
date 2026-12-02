import { randomUUID } from "node:crypto";
import { connection } from "next/server";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { ban_hang_products } from "@/lib/db/schema";
import { loadShopData, productPerformance } from "@/lib/ban-hang/analytics";
import { isChannel } from "@/lib/ban-hang/channels";
import { bhError, noStore, parseBody, requireAccount } from "@/lib/ban-hang/http";

const SORTS = ["revenue", "units", "profit", "return_rate", "growth"] as const;

// GET /api/ban-hang/san-pham?days=30&channel=tiktok&sort=revenue → hiệu quả từng sản phẩm (lọc theo sàn).
export async function GET(req: Request) {
  await connection();
  try {
    const { db, account } = await requireAccount();
    const q = new URL(req.url).searchParams;
    const days = Math.min(90, Math.max(7, Number(q.get("days")) || 30));
    const channel = q.get("channel");
    const sort = SORTS.find((s) => s === q.get("sort")) ?? "revenue";
    const data = await loadShopData(db, account.id, { days: days + 1 });
    return Response.json(productPerformance(data, { days, channel: isChannel(channel) ? channel : undefined, sort, limit: 200 }), { headers: noStore });
  } catch (e) {
    return bhError(e, "products");
  }
}

const money = z.number().int().min(0).max(10_000_000_000).nullable();
const ProductInput = z.object({
  sku: z.string().trim().min(1, "Cần mã SKU").max(120),
  name: z.string().trim().min(2, "Tên sản phẩm cần ít nhất 2 ký tự").max(300),
  category: z.string().trim().max(80).nullable().optional(),
  cost_vnd: money,
  price_vnd: money,
  stock: z.number().int().min(0).max(10_000_000).nullable(),
});

// POST /api/ban-hang/san-pham {sku, name, cost_vnd, price_vnd, stock, category?} → thêm hoặc cập nhật một sản phẩm (theo SKU).
export async function POST(req: Request) {
  try {
    const { db, account } = await requireAccount();
    const b = await parseBody(req, ProductInput);
    const set = { name: b.name, category: b.category ?? null, cost_vnd: b.cost_vnd, price_vnd: b.price_vnd, stock: b.stock, updated_at: sql`now()` };
    await db
      .insert(ban_hang_products)
      .values({ id: randomUUID(), account_id: account.id, sku: b.sku, ...set, updated_at: new Date() })
      .onConflictDoUpdate({ target: [ban_hang_products.account_id, ban_hang_products.sku], set });
    return Response.json({ ok: true }, { status: 201, headers: noStore });
  } catch (e) {
    return bhError(e, "product_save");
  }
}
