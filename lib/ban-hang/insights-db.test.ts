import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, describe, expect, it } from "vitest";
import type { Db } from "@/lib/db";
import * as schema from "@/lib/db/schema";
import { buildAlerts } from "./alerts";
import { inventoryForecast } from "./analytics";
import { register } from "./auth";
import { trueProfit } from "./costs";
import { seedDemoShop } from "./demo";
import { seedDemoInsights } from "./demo-lai";
import { restockFunding } from "./funding";
import { addCost, CostInput, deleteCost, deleteFeeVersion, loadInsightData, saveFeeVersion } from "./insights";
import { taxEstimate } from "./tax";

const now = new Date("2026-12-03T10:00:00+07:00");
let db: Db;
let demoId: string;
let ownId: string;
beforeAll(async () => {
  const d = drizzle(new PGlite(), { schema });
  await migrate(d, { migrationsFolder: "./drizzle" });
  db = d as unknown as Db;
  demoId = (await register(db, { email: "mau@vi-du.vn", password: "matkhau123", shop_name: "Shop mẫu" })).id;
  ownId = (await register(db, { email: "that@vi-du.vn", password: "matkhau123", shop_name: "Shop thật" })).id;
  await seedDemoShop(db, demoId, now);
  await seedDemoInsights(db, demoId, now);
}, 60_000);

describe("shop dùng thử có đủ dữ liệu lãi thật", () => {
  it("mốc phí TikTok sắp áp dụng, chi phí 2 kỳ, đơn QR MoMo không có phí", async () => {
    const { data, history, costs } = await loadInsightData(db, demoId, { now, ytd: true });
    expect(history.tiktok!.map((v) => v.commission_pct)).toEqual([0.06, 0.08]);
    expect(data.fees.tiktok!.commission_pct).toBe(0.06); // hôm nay vẫn là phí cũ
    expect(costs).toHaveLength(8);
    const momo = data.lines.filter((l) => l.channel === "momo");
    expect(momo.length).toBeGreaterThan(200);
    expect(momo.every((l) => l.commission_vnd === 0)).toBe(true);
  });
  it("cảnh báo: TikTok sắp đổi phí, quảng cáo TikTok ăn hết lãi; thuế vượt ngưỡng; QR MoMo là doanh thu tự khai", async () => {
    const { data, costs } = await loadInsightData(db, demoId, { now, ytd: true });
    const tax = taxEstimate(data.lines, data.now);
    const a = buildAlerts(data, { costs, tax, limit: 50 });
    expect(a.alerts.some((x) => x.kind === "doi_phi" && x.channel === "tiktok")).toBe(true);
    expect(a.alerts.some((x) => x.id === "lai_that:tiktok")).toBe(true);
    expect(a.alerts.some((x) => x.kind === "thue")).toBe(true);
    expect(tax.off_platform_revenue_vnd).toBeGreaterThan(0);
    const tp = trueProfit(data, costs, 30);
    expect(tp.true_profit_vnd).toBeGreaterThan(0);
    expect(tp.channels.find((c) => c.channel === "tiktok")!.true_profit_vnd).toBeLessThan(0);
    expect(tp.channels.find((c) => c.channel === "momo")!.fees_vnd).toBe(0);
  });
  it("vốn nhập hàng chạy trên dữ liệu trong DB", async () => {
    const { data } = await loadInsightData(db, demoId, { now, days: 60 });
    const f = restockFunding(data, inventoryForecast(data), { cash_vnd: 10_000_000 });
    expect(f.items.length).toBeGreaterThan(0);
    expect(f.plan.shortfall_vnd).toBeGreaterThan(0);
  });
});

describe("người bán tự khai mốc phí, chi phí", () => {
  it("thêm mốc phí (% → thập phân), ghi đè khi trùng ngày, xóa được", async () => {
    const base = { channel: "shopee" as const, effective_from: "2026-12-10", commission_pct: 9, payment_pct: 4, payment_fixed_vnd: null, service_pct: 3, service_cap_vnd: 50_000, seller_pays_shipping: false };
    await saveFeeVersion(db, ownId, base);
    await saveFeeVersion(db, ownId, { ...base, commission_pct: 10 });
    let h = (await loadInsightData(db, ownId, { now })).history;
    expect(h.shopee).toHaveLength(1);
    expect(h.shopee![0].commission_pct).toBeCloseTo(0.1);
    expect(h.shopee![0].effective_from.toISOString()).toBe("2026-12-09T17:00:00.000Z");
    await deleteFeeVersion(db, ownId, "shopee", "2026-12-10");
    h = (await loadInsightData(db, ownId, { now })).history;
    expect(h.shopee).toBeUndefined();
  });
  it("chi phí: kiểm đầu vào, chỉ xóa được khoản của chính mình", async () => {
    expect(CostInput.safeParse({ channel: null, kind: "van_hanh", period_from: "2026-12-10", period_to: "2026-12-01", amount_vnd: 1_000_000 }).success).toBe(false);
    const id = await addCost(db, ownId, CostInput.parse({ channel: "tiktok", kind: "quang_cao", period_from: "2026-11-01", period_to: "2026-11-30", amount_vnd: 3_000_000 }));
    expect((await loadInsightData(db, ownId, { now })).costs).toHaveLength(1);
    await expect(deleteCost(db, demoId, id)).rejects.toMatchObject({ status: 404 });
    await deleteCost(db, ownId, id);
    expect((await loadInsightData(db, ownId, { now })).costs).toHaveLength(0);
  });
});
