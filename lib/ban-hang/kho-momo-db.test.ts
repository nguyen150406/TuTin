import { PGlite } from "@electric-sql/pglite";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { Db } from "@/lib/db";
import * as schema from "@/lib/db/schema";
import { ban_hang_orders, ban_hang_products } from "@/lib/db/schema";
import { register } from "./auth";
import { seedDemoShop } from "./demo";
import { seedDemoAllocations } from "./demo-kho";
import { seedDemoInsights } from "./demo-lai";
import { createPayment, CREATE_FIELDS, handleIpn, hmac, QUERY_FIELDS, rawSignature, RESULT_FIELDS, syncPayment, type MomoConfig } from "./momo";
import { applyPlan, autoRebalance, channelStock, currentPlan, listRuns, saveAllocSettings, undoRun } from "./stock-alloc";

const now = new Date("2026-12-03T10:00:00+07:00");
const cfg: MomoConfig = { partnerCode: "TEST", accessKey: "khoa-truy-cap", secretKey: "khoa-bi-mat-thu-nghiem", apiUrl: "https://test-payment.momo.vn", env: "sandbox" };
let db: Db;
let shopId: string;

beforeAll(async () => {
  const d = drizzle(new PGlite(), { schema });
  await migrate(d, { migrationsFolder: "./drizzle" });
  db = d as unknown as Db;
  shopId = (await register(db, { email: "kho@vi-du.vn", password: "matkhau123", shop_name: "Shop kho" })).id;
  await seedDemoShop(db, shopId, now);
  await seedDemoInsights(db, shopId, now);
  await seedDemoAllocations(db, shopId, now);
}, 60_000);

describe("trợ lý chia tồn kho trên shop dùng thử", () => {
  it("hạn mức chia đều từ 12 ngày trước đã lệch → có sản phẩm cần chia lại, tổng không vượt kho", async () => {
    const plan = await currentPlan(db, shopId, { now });
    expect(plan.channels.map((c) => c.channel).sort()).toEqual(["lazada", "shopee", "tiki", "tiktok"]);
    expect(plan.summary.changed).toBeGreaterThan(0);
    for (const i of plan.items.filter((x) => x.change)) {
      expect(i.channels.reduce((t, c) => t + c.target, 0)).toBeLessThanOrEqual(Math.max(0, i.stock - i.reserve));
      expect(i.moves.length).toBeGreaterThan(0);
    }
  });

  it("áp dụng → ghi nhật ký, số trên sàn đổi; hoàn tác → trở về như cũ", async () => {
    const before = await currentPlan(db, shopId, { now });
    const run = await applyPlan(db, shopId, before, "tay", { now });
    expect(run).not.toBeNull();
    expect(run!.changes.length).toBe(before.summary.changed);
    const after = await currentPlan(db, shopId, { now });
    expect(after.summary.changed).toBe(0);
    const sku = run!.changes[0].sku;
    const ch = Object.keys(run!.changes[0].after)[0] as "shopee";
    expect(channelStock(after, ch).find((r) => r.sku === sku)?.qty).toBe(run!.changes[0].after[ch]);
    await undoRun(db, shopId, run!.id, now);
    const back = await currentPlan(db, shopId, { now });
    expect(back.summary.changed).toBe(before.summary.changed);
    await expect(undoRun(db, shopId, run!.id, now)).rejects.toThrow(/gần nhất/);
  });

  it("tắt tự động → autoRebalance không làm gì; bật → chia lại và ghi 'tu_dong'", async () => {
    await saveAllocSettings(db, shopId, { auto: false, reserve_pct: 10, min_per_channel: 2, locked_skus: [], locked_channels: [] });
    expect(await autoRebalance(db, shopId, "tu_dong", now)).toBeNull();
    await saveAllocSettings(db, shopId, { auto: true, reserve_pct: 10, min_per_channel: 2, locked_skus: [], locked_channels: [] });
    const run = await autoRebalance(db, shopId, "tu_dong", new Date(now.getTime() + 60_000));
    expect(run?.trigger).toBe("tu_dong");
    expect((await listRuns(db, shopId))[0].id).toBe(run!.id);
  });
});

/** MoMo giả: kiểm chữ ký yêu cầu bằng đúng quy tắc a→z rồi trả kết quả. */
function fakeMomo(query: Record<string, unknown> = {}) {
  return vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body));
    const fields = String(url).endsWith("/create") ? CREATE_FIELDS : QUERY_FIELDS;
    const ok = body.signature === hmac(rawSignature(fields, { ...body, accessKey: cfg.accessKey }), cfg.secretKey);
    if (!ok) return Response.json({ resultCode: 11, message: "Sai chữ ký" });
    if (String(url).endsWith("/create")) return Response.json({ partnerCode: body.partnerCode, orderId: body.orderId, requestId: body.requestId, amount: body.amount, resultCode: 0, message: "Thành công.", payUrl: `https://test-payment.momo.vn/pay/${body.orderId}`, deeplink: "momo://pay", qrCodeUrl: `2|99|0900|${body.orderId}` });
    return Response.json({ orderId: body.orderId, requestId: body.requestId, resultCode: 0, amount: 0, transId: 1, payType: "qr", message: "Thành công.", ...query });
  }) as unknown as typeof fetch;
}

function signedResult(p: { order_id: string; request_id: string; amount_vnd: number }, over: Record<string, unknown> = {}) {
  const d: Record<string, unknown> = { partnerCode: cfg.partnerCode, orderId: p.order_id, requestId: p.request_id, amount: p.amount_vnd, orderInfo: "x", orderType: "momo_wallet", transId: 4088878653, resultCode: 0, message: "Thành công.", payType: "qr", responseTime: 1764730000000, extraData: "", ...over };
  d.signature = hmac(rawSignature(RESULT_FIELDS, { ...d, accessKey: cfg.accessKey }), cfg.secretKey);
  return d;
}

describe("thu tiền đơn ngoài sàn qua MoMo", () => {
  const stockOf = async (sku: string) => (await db.select().from(ban_hang_products).where(and(eq(ban_hang_products.account_id, shopId), eq(ban_hang_products.sku, sku))))[0].stock!;

  it("tạo thanh toán: số tiền do code tính từ giá sản phẩm, yêu cầu ký đúng", async () => {
    const [prod] = await db.select().from(ban_hang_products).where(eq(ban_hang_products.account_id, shopId)).limit(1);
    const f = fakeMomo();
    const p = await createPayment(db, { id: shopId, shop_name: "Shop kho" }, { items: [{ sku: prod.sku, quantity: 2 }] }, { cfg, appUrl: "https://tutin.example", fetchImpl: f });
    expect(p.amount_vnd).toBe(prod.price_vnd! * 2);
    expect(p.status).toBe("cho_thanh_toan");
    expect(p.pay_url).toContain(p.order_id);
    const sent = JSON.parse(String((f as unknown as ReturnType<typeof vi.fn>).mock.calls[0][1].body));
    expect(sent).toMatchObject({ requestType: "captureWallet", ipnUrl: "https://tutin.example/api/ban-hang/momo/ipn", redirectUrl: "https://tutin.example/ban-hang/momo-xong" });
  });

  it("thông báo có chữ ký đúng → ghi đơn kênh QR MoMo, trừ tồn kho, chỉ một lần", async () => {
    const [prod] = await db.select().from(ban_hang_products).where(eq(ban_hang_products.account_id, shopId)).limit(1);
    const stock0 = await stockOf(prod.sku);
    const p = await createPayment(db, { id: shopId, shop_name: "Shop kho" }, { items: [{ sku: prod.sku, quantity: 3, unit_price_vnd: 120_000 }] }, { cfg, appUrl: "https://tutin.example", fetchImpl: fakeMomo() });
    const r1 = await handleIpn(db, signedResult(p), cfg, fakeMomo());
    expect(r1).toMatchObject({ recorded: true, verified_by: "chu_ky" });
    expect(r1!.payment.status).toBe("da_thanh_toan");
    const r2 = await handleIpn(db, signedResult(p), cfg, fakeMomo());
    expect(r2!.recorded).toBe(false);
    const lines = await db.select().from(ban_hang_orders).where(and(eq(ban_hang_orders.account_id, shopId), eq(ban_hang_orders.order_code, p.order_id)));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ channel: "momo", quantity: 3, gross_vnd: 360_000, status: "hoan_thanh" });
    expect(await stockOf(prod.sku)).toBe(stock0 - 3);
  });

  it("chữ ký sai → không tin, hỏi lại MoMo; MoMo báo số tiền khác → không ghi đơn", async () => {
    const [prod] = await db.select().from(ban_hang_products).where(eq(ban_hang_products.account_id, shopId)).limit(1);
    const p = await createPayment(db, { id: shopId, shop_name: "Shop kho" }, { items: [{ sku: prod.sku, quantity: 1 }] }, { cfg, appUrl: "https://tutin.example", fetchImpl: fakeMomo() });
    const forged = { ...signedResult(p), signature: "a".repeat(64) };
    const q = fakeMomo({ amount: 1_000 });
    const r = await handleIpn(db, forged, cfg, q);
    expect(r).toMatchObject({ recorded: false, verified_by: "hoi_lai_momo" });
    expect(r!.payment.status).toBe("that_bai");
    expect((q as unknown as ReturnType<typeof vi.fn>).mock.calls).toHaveLength(1);
  });

  it("người bán bấm kiểm tra (không có thông báo) → hỏi MoMo, đã trả thì ghi đơn", async () => {
    const [prod] = await db.select().from(ban_hang_products).where(eq(ban_hang_products.account_id, shopId)).limit(1);
    const p = await createPayment(db, { id: shopId, shop_name: "Shop kho" }, { items: [{ sku: prod.sku, quantity: 1 }] }, { cfg, appUrl: "https://tutin.example", fetchImpl: fakeMomo() });
    const pending = await syncPayment(db, shopId, p.id, cfg, fakeMomo({ resultCode: 1000, amount: p.amount_vnd }));
    expect(pending.payment.status).toBe("cho_thanh_toan");
    const paid = await syncPayment(db, shopId, p.id, cfg, fakeMomo({ amount: p.amount_vnd }));
    expect(paid).toMatchObject({ recorded: true });
  });

  it("không bán quá số hàng trong kho", async () => {
    const [prod] = await db.select().from(ban_hang_products).where(eq(ban_hang_products.account_id, shopId)).limit(1);
    await expect(createPayment(db, { id: shopId, shop_name: "Shop kho" }, { items: [{ sku: prod.sku, quantity: 999 }] }, { cfg, appUrl: "https://tutin.example", fetchImpl: fakeMomo() })).rejects.toThrow(/chỉ còn|từ 1\.000đ/);
  });
});
