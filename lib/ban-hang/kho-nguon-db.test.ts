import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, describe, expect, it } from "vitest";
import type { Db } from "@/lib/db";
import * as schema from "@/lib/db/schema";
import { loadShopData } from "./analytics";
import { register } from "./auth";
import { seedDemoShop } from "./demo";
import { GOM, GOM_PRODUCTS, seedGomSourcing } from "./demo-gom";
import { seedDemoInsights } from "./demo-lai";
import { compareSources, loadSourcing, supplierStats } from "./sourcing";
import { cancelDoc, createDoc, listDocs, receiveDoc, stockCard, weightedCost } from "./warehouse";
import { NGUON_ACTIONS } from "./ai/actions-nguon";
import { runTool, type ToolCtx } from "./ai/tools";

const now = new Date("2026-12-03T10:00:00+07:00");
let db: Db;
let shop: string;
beforeAll(async () => {
  const d = drizzle(new PGlite(), { schema });
  await migrate(d, { migrationsFolder: "./drizzle" });
  db = d as unknown as Db;
  shop = (await register(db, { email: "gom@vi-du.vn", password: "matkhau123", shop_name: "Gốm mẫu" })).id;
  await seedDemoShop(db, shop, now, GOM);
  await seedDemoInsights(db, shop, now, GOM);
  await seedGomSourcing(db, shop, now);
}, 90_000);

const product = async (sku: string) => (await loadShopData(db, shop, { now })).products.find((p) => p.sku === sku)!;

describe("shop gốm mẫu", () => {
  it("18 sản phẩm có ảnh, 5 nhà cung cấp, lịch sử phiếu nhập + một đơn chờ về", async () => {
    const d = await loadShopData(db, shop, { now });
    expect(d.products).toHaveLength(18);
    const docs = await listDocs(db, shop, { limit: 500 });
    expect(docs.filter((x) => x.kind === "nhap" && x.status === "da_nhan").length).toBeGreaterThan(15);
    expect(docs.filter((x) => x.status === "cho_hang").map((x) => x.lines[0].sku)).toEqual(["BT-HOPQUA"]);
    expect(docs.some((x) => x.kind === "xuat" && x.reason === "hang_hong")).toBe(true);
    const sup = supplierStats(await loadSourcing(db, shop));
    expect(sup).toHaveLength(5);
    expect(sup.find((s) => s.name.includes("Giang Cao"))!.defect_pct!).toBeGreaterThan(8);
    expect(sup.find((s) => s.name.includes("Nam Sách"))!.avg_lead_days!).toBeGreaterThan(15);
  });

  it("thẻ kho mọi sản phẩm: không lúc nào âm, dòng cuối = tồn hiện tại", async () => {
    for (const p of GOM_PRODUCTS) {
      const c = await stockCard(db, shop, p.sku, 89, now);
      expect(c.opening, p.sku).toBeGreaterThanOrEqual(0);
      expect(c.entries.every((e) => e.balance >= 0), p.sku).toBe(true);
      if (c.entries.length) expect(c.entries.at(-1)!.balance).toBe(p.stock);
    }
  });
});

describe("so sánh nguồn hàng", () => {
  it("bình xanh ngọc hết hàng: Biên Hòa rẻ nhưng chậm → chia đơn, phần gấp lấy ở đại lý Long Biên", async () => {
    const r = compareSources(await loadShopData(db, shop, { now }), await loadSourcing(db, shop), { sku: "BT-BINHTRON" });
    const p = r.products[0];
    expect(p.stock).toBe(0);
    const tanvan = p.options.find((o) => o.supplier.includes("Tân Vạn"))!;
    expect(tanvan.stockout_cost_vnd).toBeGreaterThan(0);
    expect(p.split?.urgent.supplier).toContain("Long Biên");
    expect(p.split?.main.supplier).toContain("Tân Vạn");
  });

  it("cốc hỏa biến: lò Giang Cao báo rẻ nhưng vỡ thực tế cao → Hạ Lam rẻ hơn mỗi món bán được, có tiền tiết kiệm/tháng", async () => {
    const r = compareSources(await loadShopData(db, shop, { now }), await loadSourcing(db, shop), { sku: "BT-COCHB", qty: 200 });
    const p = r.products[0];
    const gc = p.options.find((o) => o.supplier.includes("Giang Cao"))!;
    const hl = p.options.find((o) => o.supplier.includes("Hạ Lam"))!;
    expect(gc.unit_cost_vnd).toBeLessThan(hl.unit_cost_vnd);
    expect(gc.defect_pct_actual!).toBeGreaterThan(gc.defect_pct_quoted);
    expect(hl.cost_per_good_unit_vnd).toBeLessThan(gc.cost_per_good_unit_vnd);
    expect(p.current_supplier).toContain("Giang Cao");
    expect(p.best_supplier).toContain("Hạ Lam");
    expect(p.monthly_saving_vnd).toBeGreaterThan(0);
  });

  it("bát men lam: Nam Sách rẻ hơn, tồn còn đủ chờ hàng chậm → nên chuyển; giá tăng của Hạ Lam được ghi nhận", async () => {
    const r = compareSources(await loadShopData(db, shop, { now }), await loadSourcing(db, shop), { sku: "BT-BATLAM", qty: 100 });
    expect(r.products[0].best_supplier).toContain("Nam Sách");
    const am = compareSources(await loadShopData(db, shop, { now }), await loadSourcing(db, shop), { sku: "BT-AMLAM", qty: 30 });
    expect(am.products[0].options.find((o) => o.supplier.includes("Hạ Lam"))!.price_change_pct!).toBeGreaterThan(5);
  });

  it("không chỉ định SKU → đề xuất gộp theo nhà cung cấp cho các món cần nhập", async () => {
    const r = compareSources(await loadShopData(db, shop, { now }), await loadSourcing(db, shop));
    expect(r.products.length).toBeGreaterThan(2);
    expect(r.plan.length).toBeGreaterThan(0);
    expect(r.plan.every((x) => x.cash_vnd > 0 && x.lines.length > 0)).toBe(true);
  });
});

describe("phiếu kho", () => {
  it("giá vốn bình quân gia quyền tính cả hàng vỡ", () => {
    expect(weightedCost(10, 100_000, 9, 10, 90_000)).toBe(100_000); // 10×90k ÷ 9 món tốt = 100k → bình quân 100k
    expect(weightedCost(0, null, 5, 5, 80_000)).toBe(80_000);
  });

  it("đặt hàng → nhận có vỡ → tồn + giá vốn đổi → hoàn tác trả về như cũ", async () => {
    const before = await product("BT-BINHTRON");
    const sources = await loadSourcing(db, shop);
    const tanvan = sources.suppliers.find((s) => s.name.includes("Tân Vạn"))!;
    const po = await createDoc(db, shop, { kind: "nhap", pending: true, supplier_id: tanvan.id, lead_days: 10, lines: [{ sku: "BT-BINHTRON", qty: 40, unit_cost_vnd: 132_000 }] }, { now });
    expect(po.status).toBe("cho_hang");
    expect((await product("BT-BINHTRON")).stock).toBe(before.stock);
    const rc = await receiveDoc(db, shop, po.code, [{ sku: "BT-BINHTRON", qty_defect: 2 }], now);
    expect(rc.changes[0].qty).toBe(38);
    const after = await product("BT-BINHTRON");
    expect(after.stock).toBe((before.stock ?? 0) + 38);
    expect(after.cost_vnd).toBe(Math.round((40 * 132_000) / 38));
    await cancelDoc(db, shop, po.code);
    const back = await product("BT-BINHTRON");
    expect(back.stock).toBe(before.stock);
    expect(back.cost_vnd).toBe(before.cost_vnd);
  });

  it("xuất quá tồn bị chặn; kiểm kê đặt đúng số đếm", async () => {
    await expect(createDoc(db, shop, { kind: "xuat", reason: "hang_hong", lines: [{ sku: "BT-LUCBINH", qty: 99 }] }, { now })).rejects.toThrow(/chỉ còn 6/);
    const kk = await createDoc(db, shop, { kind: "kiem_ke", lines: [{ sku: "BT-LUCBINH", qty: 5 }] }, { now });
    expect(kk.changes[0].qty).toBe(-1);
    expect((await product("BT-LUCBINH")).stock).toBe(5);
    expect(kk.code).toMatch(/^KK-2612-\d{3}$/);
  });
});

describe("trợ lý: công cụ kho & nguồn hàng", () => {
  const ctxOf = async (): Promise<ToolCtx> => {
    const ctx: ToolCtx = { data: await loadShopData(db, shop, { now }), cards: [], used: [], done: [], db, accountId: shop };
    ctx.reload = async () => {
      ctx.data = await loadShopData(db, shop, { now });
    };
    return ctx;
  };

  it("so_sanh_nguon_hang trả bảng + thẻ nguon_hang; lap_don_dat_hang theo đề xuất lập phiếu chờ hàng có hoàn tác", async () => {
    const ctx = await ctxOf();
    const cmp = await runTool("so_sanh_nguon_hang", {}, ctx, NGUON_ACTIONS);
    expect(cmp.ok).toBe(true);
    expect(ctx.cards[0].type).toBe("nguon_hang");
    const before = (await listDocs(db, shop, { limit: 500 })).filter((d) => d.status === "cho_hang").length;
    const r = await runTool("lap_don_dat_hang", { theo_de_xuat: true }, ctx, NGUON_ACTIONS);
    expect(r.ok).toBe(true);
    const created = (r as { result: { created: { ma: string }[] } }).result.created;
    expect(created.length).toBeGreaterThan(0);
    const card = ctx.cards.at(-1)!;
    expect(card.type).toBe("thay_doi");
    if (card.type === "thay_doi") expect(card.data.undo).toHaveLength(created.length);
    const docs = await listDocs(db, shop, { limit: 500 });
    expect(docs.filter((d) => d.status === "cho_hang").length).toBe(before + created.length);
    expect(docs.find((d) => d.code === created[0].ma)!.source).toBe("tro_ly");
    for (const c of created) await cancelDoc(db, shop, c.ma);
  });

  it("nhan_hang đơn hộp quà đang chờ: ghi vỡ, cộng tồn; tên sản phẩm sai → báo lỗi, không làm", async () => {
    const ctx = await ctxOf();
    const pending = (await listDocs(db, shop, { limit: 500 })).find((d) => d.status === "cho_hang" && d.lines[0].sku === "BT-HOPQUA")!;
    const bad = await runTool("nhan_hang", { ma_phieu: pending.code, vo: [{ san_pham: "không có món này", so_luong: 1 }] }, ctx, NGUON_ACTIONS);
    expect(bad.ok && (bad.result as { error?: string }).error).toBeTruthy();
    const stock = ctx.data.products.find((p) => p.sku === "BT-HOPQUA")!.stock ?? 0;
    const r = await runTool("nhan_hang", { ma_phieu: pending.code.toLowerCase(), vo: [{ san_pham: "hộp quà", so_luong: 2 }] }, ctx, NGUON_ACTIONS);
    expect(r.ok).toBe(true);
    expect(ctx.data.products.find((p) => p.sku === "BT-HOPQUA")!.stock).toBe(stock + 58);
    expect(ctx.done).toContain(`Nhận hàng ${pending.code.toLowerCase().toUpperCase()}`);
  });

  it("ghi_bao_gia tạo nhà cung cấp mới khi chưa có", async () => {
    const ctx = await ctxOf();
    const r = await runTool("ghi_bao_gia", { nha_cung_cap: "Lò gốm Phù Lãng", khu_vuc: "Bắc Ninh", san_pham: "BT-CHAUCAY", gia: 58_000, giao_sau_ngay: 6, toi_thieu: 20 }, ctx, NGUON_ACTIONS);
    expect(r.ok).toBe(true);
    const sup = supplierStats(await loadSourcing(db, shop));
    expect(sup.some((s) => s.name === "Lò gốm Phù Lãng" && s.products === 1)).toBe(true);
  });
});
