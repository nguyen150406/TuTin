import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, describe, expect, it } from "vitest";
import type { Db } from "@/lib/db";
import * as schema from "@/lib/db/schema";
import { ban_hang_orders } from "@/lib/db/schema";
import { loadShopData, overview, productPerformance } from "./analytics";
import { register } from "./auth";
import { trueProfit } from "./costs";
import { loadInsightData, saveFeeVersion } from "./insights";
import { saveFees } from "./store";

// Mốc đổi phí phải áp dụng như nhau ở mọi thẻ: Tổng quan, Sản phẩm, Trợ lý (loadShopData) và Lãi thật (loadInsightData).
// Trước đây chỉ Lãi thật đọc mốc phí → "Thực nhận sau phí sàn" ở Hôm nay khác "Phí sàn" ở Lãi thật dù cùng kỳ.

const now = new Date("2026-12-03T10:00:00+07:00");
let db: Db;
let shopId: string;

beforeAll(async () => {
  const d = drizzle(new PGlite(), { schema });
  await migrate(d, { migrationsFolder: "./drizzle" });
  db = d as unknown as Db;
  shopId = (await register(db, { email: "moc-phi@vi-du.vn", password: "matkhau123", shop_name: "Shop mốc phí" })).id;
  // Mức gốc Shopee 10%, từ 01/12/2026 tăng lên 20%. File đơn không có cột phí → phí ước tính theo biểu phí.
  await saveFees(db, shopId, { channel: "shopee", commission_pct: 10, payment_pct: 0, payment_fixed_vnd: 0, service_pct: 0, service_cap_vnd: 0, seller_pays_shipping: false });
  await saveFeeVersion(db, shopId, { channel: "shopee", effective_from: "2026-12-01", commission_pct: 20, payment_pct: 0, payment_fixed_vnd: 0, service_pct: 0, service_cap_vnd: 0, seller_pays_shipping: false });
  const line = (code: string, placed: string) => ({ id: randomUUID(), account_id: shopId, channel: "shopee", order_code: code, placed_at: new Date(placed), status: "hoan_thanh", sku: "SP-1", product_name: "Bình gốm", quantity: 1, gross_vnd: 1_000_000, commission_vnd: null, payment_fee_vnd: null, service_fee_vnd: null, shipping_fee_vnd: null, import_id: null });
  await db.insert(ban_hang_orders).values([line("DH-CU", "2026-11-25T10:00:00+07:00"), line("DH-MOI", "2026-12-02T10:00:00+07:00")]);
}, 60_000);

describe("mốc đổi phí áp dụng như nhau ở mọi thẻ", () => {
  it("Tổng quan tính đơn cũ theo phí cũ, đơn mới theo phí mới (10% + 20%)", async () => {
    const data = await loadShopData(db, shopId, { now, days: 61 });
    expect(overview(data, 30).current.fees_vnd).toBe(300_000);
  });

  it("Tổng quan, Sản phẩm và Lãi thật ra cùng một số phí sàn", async () => {
    const shop = await loadShopData(db, shopId, { now, days: 61 });
    const { data, costs } = await loadInsightData(db, shopId, { now, days: 61 });
    const tp = trueProfit(data, costs, 30);
    expect(overview(shop, 30).current.fees_vnd).toBe(tp.fees_vnd);
    expect(productPerformance(shop, { days: 30 }).items[0].fees_vnd).toBe(tp.fees_vnd);
  });

  it("mức phí gốc (dùng cho đối soát, hiển thị biểu phí đã khai) vẫn là mức người bán khai", async () => {
    const shop = await loadShopData(db, shopId, { now, days: 61 });
    expect(shop.fees.shopee?.commission_pct).toBeCloseTo(0.1);
  });
});
