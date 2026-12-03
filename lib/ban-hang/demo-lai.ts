import { randomUUID } from "node:crypto";
import type { Db } from "@/lib/db";
import { ban_hang_costs, ban_hang_fee_versions, ban_hang_imports, ban_hang_orders } from "@/lib/db/schema";
import type { OrderStatus } from "./channels";
import { DEMO_FEES, MINH_CHAU, rng, type DemoProfile } from "./demo";

// Dữ liệu mẫu cho phần "lãi thật" của shop dùng thử (mốc thời gian tính theo hôm nay, sinh tất định):
// - một MỐC PHÍ MẪU của TikTok Shop áp dụng sau 4 ngày (để thấy cảnh báo đổi phí) — số mẫu, không phải phí chính thức;
// - chi phí quảng cáo từng sàn + vận hành chung cho 2 kỳ 30 ngày (TikTok chạy quảng cáo mạnh → lãi thật âm dù doanh thu tăng);
// - đơn khách trả qua QR MoMo (bán qua Facebook/Zalo): không có phí sàn, không ai khấu trừ thuế thay.

const DAY = 86_400_000;
const vnMidnight = (t: number) => {
  const d = new Date(t + 7 * 3600_000);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - 7 * 3600_000;
};

export function demoFeeVersions(now: Date) {
  return [{ channel: "tiktok", effective_from: new Date(vnMidnight(now.getTime()) + 4 * DAY), ...DEMO_FEES.tiktok, commission_pct: 0.08, note: "Mốc phí mẫu của shop dùng thử (không phải phí chính thức của sàn)" }];
}

/** Chi phí mẫu theo shop: số tiền 2 kỳ 30 ngày (kỳ này, kỳ trước). */
const COSTS: Record<DemoProfile["key"], [string | null, string, number, number, string][]> = {
  minh_chau: [
    ["tiktok", "quang_cao", 62_000_000, 38_000_000, "Quảng cáo + hoa hồng affiliate TikTok"],
    ["shopee", "quang_cao", 18_000_000, 17_000_000, "Quảng cáo Shopee"],
    ["lazada", "quang_cao", 6_000_000, 6_000_000, "Quảng cáo Lazada"],
    [null, "van_hanh", 45_000_000, 45_000_000, "2 nhân viên, đóng gói, thuê kho"],
  ],
  gom: [
    ["tiktok", "quang_cao", 14_000_000, 9_000_000, "Quảng cáo video + hoa hồng affiliate TikTok"],
    ["shopee", "quang_cao", 7_000_000, 6_500_000, "Quảng cáo tìm kiếm Shopee"],
    ["lazada", "quang_cao", 2_000_000, 2_000_000, "Quảng cáo Lazada"],
    [null, "van_hanh", 26_000_000, 26_000_000, "1 nhân viên, thùng xốp + chèn chống vỡ, thuê kho Gia Lâm"],
  ],
};
/** Nhóm hàng khách hay mua qua Facebook/Zalo (trả bằng QR MoMo) + số đơn trung bình mỗi ngày. */
const MOMO: Record<DemoProfile["key"], { categories: string[]; perDay: number }> = {
  minh_chau: { categories: ["Gia dụng", "Nhà thông minh"], perDay: 4 },
  gom: { categories: ["Bộ ấm chén", "Quà tặng", "Đồ trang trí"], perDay: 2.5 },
};

export function demoCosts(now: Date, key: DemoProfile["key"] = "minh_chau") {
  const today = vnMidnight(now.getTime());
  const cur = { from: new Date(today - 29 * DAY), to: new Date(today) };
  const prev = { from: new Date(today - 59 * DAY), to: new Date(today - 30 * DAY) };
  const c = (channel: string | null, kind: string, p: typeof cur, amount: number, note: string) => ({ channel, kind, period_from: p.from, period_to: p.to, amount_vnd: amount, note });
  return COSTS[key].flatMap(([ch, kind, now30, prev30, note]) => [c(ch, kind, cur, now30, note), c(ch, kind, prev, prev30, note)]);
}

/** Đơn QR MoMo: vài đơn mỗi ngày trong 90 ngày, giá niêm yết, phí = 0 (không qua sàn). */
export function generateDemoMomoOrders(now: Date, seed = 4242, profile: DemoProfile = MINH_CHAU) {
  const r = rng(seed);
  const today = vnMidnight(now.getTime());
  const picks = profile.products.filter((p) => MOMO[profile.key].categories.includes(p.category) && p.stock > 0);
  const out: { channel: string; order_code: string; placed_at: Date; status: OrderStatus; sku: string; product_name: string; quantity: number; gross_vnd: number; commission_vnd: number; payment_fee_vnd: number; service_fee_vnd: number; shipping_fee_vnd: number }[] = [];
  let seq = 0;
  for (let d = 89; d >= 0; d--) {
    const dayStart = today - d * DAY;
    const n = r.poisson(MOMO[profile.key].perDay);
    for (let k = 0; k < n; k++) {
      const p = picks[r.int(0, picks.length - 1)];
      const qty = r.chance(0.15) ? 2 : 1;
      const date = new Date(dayStart + 7 * 3600_000);
      out.push({
        channel: "momo",
        order_code: `QR${String(date.getUTCFullYear()).slice(2)}${String(date.getUTCMonth() + 1).padStart(2, "0")}${String(date.getUTCDate()).padStart(2, "0")}${String(++seq).padStart(4, "0")}`,
        placed_at: new Date(dayStart + r.int(8, 21) * 3600_000 + r.int(0, 59) * 60_000),
        status: r.chance(0.02) ? "tra_hang" : "hoan_thanh",
        sku: p.sku,
        product_name: p.name,
        quantity: qty,
        gross_vnd: p.price * qty,
        commission_vnd: 0,
        payment_fee_vnd: 0,
        service_fee_vnd: 0,
        shipping_fee_vnd: 0,
      });
    }
  }
  return out;
}

export async function seedDemoInsights(db: Db, accountId: string, now = new Date(), profile: DemoProfile = MINH_CHAU) {
  await db.insert(ban_hang_fee_versions).values(demoFeeVersions(now).map((v) => ({ ...v, account_id: accountId })));
  await db.insert(ban_hang_costs).values(demoCosts(now, profile.key).map((c) => ({ ...c, id: randomUUID(), account_id: accountId })));
  const momo = generateDemoMomoOrders(now, profile.key === "gom" ? 5151 /* GOM_MOMO_SEED */ : 4242, profile);
  const importId = randomUUID();
  for (let i = 0; i < momo.length; i += 400) await db.insert(ban_hang_orders).values(momo.slice(i, i + 400).map((l) => ({ ...l, id: randomUUID(), account_id: accountId, import_id: importId })));
  await db.insert(ban_hang_imports).values({ id: importId, account_id: accountId, channel: "momo", kind: "don_hang", file_name: "du-lieu-mau-giao-dich-qr-momo.csv", rows: momo.length, mapping: {}, mapping_source: "du_lieu_mau", quality: 1, created_at: new Date(now.getTime() - 5 * 60_000) });
  return { momoLines: momo.length };
}
