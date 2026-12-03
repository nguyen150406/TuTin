import { randomUUID } from "node:crypto";
import type { Db } from "@/lib/db";
import { ban_hang_channel_fees, ban_hang_imports, ban_hang_orders, ban_hang_payouts, ban_hang_products } from "@/lib/db/schema";
import { feesFor, type FeeSchedule, type OrderStatus } from "./channels";

// Dữ liệu mẫu cho nút "Dùng thử": một shop gia dụng – công nghệ bán trên 4 sàn trong 90 ngày, sinh tất định
// (cùng hạt giống → cùng dữ liệu), mốc thời gian tính theo hôm nay. Có sẵn các tình huống để agent phân tích và
// vài khoản quyết toán sai để đối soát. Biểu phí là SỐ MẪU khai cho shop mẫu, không phải biểu phí chính thức của sàn.

type Ch = "shopee" | "tiktok" | "lazada" | "tiki";
const CHS: Ch[] = ["shopee", "tiktok", "lazada", "tiki"];
const DAY = 86_400_000;
export const DEMO_DAYS = 90;

export const DEMO_FEES: Record<Ch, FeeSchedule> = {
  shopee: { commission_pct: 0.08, payment_pct: 0.04, payment_fixed_vnd: 0, service_pct: 0.03, service_cap_vnd: 50_000, seller_pays_shipping: false },
  tiktok: { commission_pct: 0.06, payment_pct: 0.05, payment_fixed_vnd: 0, service_pct: 0, service_cap_vnd: 0, seller_pays_shipping: false },
  lazada: { commission_pct: 0.07, payment_pct: 0.03, payment_fixed_vnd: 1_000, service_pct: 0.02, service_cap_vnd: 40_000, seller_pays_shipping: false },
  tiki: { commission_pct: 0.1, payment_pct: 0.025, payment_fixed_vnd: 0, service_pct: 0, service_cap_vnd: 0, seller_pays_shipping: false },
};
const PRICE_ADJ: Record<Ch, number> = { shopee: 1, tiktok: 0.97, lazada: 1, tiki: 1.03 };
const PREFIX: Record<Ch, string> = { shopee: "SP", tiktok: "TT", lazada: "LZ", tiki: "TK" };

export type DemoProduct = {
  sku: string;
  name: string;
  category: string;
  cost: number;
  price: number;
  stock: number;
  /** Số món bán trung bình mỗi ngày ở đầu kỳ, theo sàn. */
  base: Partial<Record<Ch, number>>;
  /** Hệ số cuối kỳ so với đầu kỳ (2 = tăng gấp đôi trong 90 ngày). */
  trend?: Partial<Record<Ch, number>>;
  /** Tăng đột biến từ ngày thứ `from` (0..89) trên một sàn. */
  boost?: { ch: Ch; from: number; factor: number };
  returns?: Partial<Record<Ch, number>>;
  /** Ảnh sản phẩm (đường dẫn trong /public) – shop mẫu có ảnh. */
  image?: string;
};

/** Hồ sơ một shop mẫu: tên, sản phẩm, hạt giống sinh số liệu. Các phần khác (lãi thật, kho, nguồn hàng) theo `key`. */
export type DemoProfile = { key: "minh_chau" | "gom"; shopName: string; products: DemoProduct[]; seed: number };

export const DEMO_PRODUCTS: DemoProduct[] = [
  { sku: "MC-NCKD6L", name: "Nồi chiên không dầu 6L", category: "Gia dụng", cost: 890_000, price: 1_390_000, stock: 64, base: { shopee: 1.6, tiktok: 0.9, lazada: 0.7, tiki: 0.4 } },
  { sku: "MC-MXCT", name: "Máy xay sinh tố cầm tay", category: "Gia dụng", cost: 210_000, price: 389_000, stock: 120, base: { shopee: 1.8, tiktok: 1.4, lazada: 0.6, tiki: 0.2 } },
  { sku: "MC-BGN750", name: "Bình giữ nhiệt inox 750ml", category: "Gia dụng", cost: 95_000, price: 189_000, stock: 340, base: { shopee: 3.2, tiktok: 2.2, lazada: 1.1, tiki: 0.5 } },
  { sku: "MC-DBLED", name: "Đèn bàn LED chống cận", category: "Điện tử", cost: 160_000, price: 299_000, stock: 85, base: { shopee: 1.2, tiktok: 0.5, lazada: 0.6, tiki: 0.5 } },
  { sku: "MC-QMINI", name: "Quạt mini để bàn sạc USB", category: "Điện tử", cost: 72_000, price: 159_000, stock: 38, base: { shopee: 1.0, tiktok: 0.8, lazada: 0.4, tiki: 0.1 }, boost: { ch: "tiktok", from: 62, factor: 6 } },
  { sku: "MC-TWS5", name: "Tai nghe Bluetooth TWS Pro 5", category: "Điện tử", cost: 190_000, price: 349_000, stock: 150, base: { shopee: 1.5, tiktok: 2.0, lazada: 0.7, tiki: 0.3 }, returns: { tiktok: 0.14, shopee: 0.04 } },
  { sku: "MC-SDP20K", name: "Sạc dự phòng 20.000mAh", category: "Điện tử", cost: 230_000, price: 399_000, stock: 0, base: { shopee: 1.4, tiktok: 0.8, lazada: 0.8, tiki: 0.5 } },
  { sku: "MC-CAPC1M", name: "Cáp sạc nhanh Type-C 1m", category: "Phụ kiện", cost: 28_000, price: 69_000, stock: 610, base: { shopee: 4.5, tiktok: 2.0, lazada: 1.8, tiki: 0.6 } },
  { sku: "MC-CHUOTIM", name: "Chuột không dây im lặng", category: "Phụ kiện", cost: 85_000, price: 169_000, stock: 210, base: { shopee: 1.6, tiktok: 0.6, lazada: 0.9, tiki: 0.4 } },
  { sku: "MC-BP68", name: "Bàn phím cơ mini 68 phím", category: "Điện tử", cost: 420_000, price: 699_000, stock: 96, base: { shopee: 1.3, tiktok: 0.3, lazada: 0.5, tiki: 0.3 }, trend: { shopee: 0.35, lazada: 0.6 } },
  { sku: "MC-GIADO", name: "Giá đỡ laptop nhôm gấp gọn", category: "Phụ kiện", cost: 110_000, price: 229_000, stock: 175, base: { shopee: 1.1, tiktok: 0.7, lazada: 0.5, tiki: 0.3 }, trend: { tiktok: 1.8 } },
  { sku: "MC-HOPCOM", name: "Hộp cơm giữ nhiệt 3 tầng", category: "Gia dụng", cost: 135_000, price: 259_000, stock: 140, base: { shopee: 1.0, tiktok: 0.9, lazada: 0.5, tiki: 0.2 } },
  { sku: "MC-DAO5", name: "Bộ dao inox 5 món", category: "Gia dụng", cost: 180_000, price: 329_000, stock: 72, base: { shopee: 0.6, tiktok: 0.4, lazada: 0.4, tiki: 0.3 } },
  { sku: "MC-HBMINI", name: "Máy hút bụi cầm tay mini", category: "Gia dụng", cost: 360_000, price: 590_000, stock: 44, base: { shopee: 0.8, tiktok: 0.7, lazada: 0.4, tiki: 0.3 }, trend: { tiktok: 1.6, shopee: 1.3 } },
  { sku: "MC-OCWIFI", name: "Ổ cắm điện thông minh wifi", category: "Nhà thông minh", cost: 120_000, price: 219_000, stock: 160, base: { shopee: 0.9, tiktok: 0.3, lazada: 0.5, tiki: 0.6 } },
  { sku: "MC-CAM2K", name: "Camera wifi trong nhà 2K", category: "Nhà thông minh", cost: 390_000, price: 649_000, stock: 58, base: { shopee: 0.5, tiktok: 0.2, lazada: 0.3, tiki: 1.4 }, trend: { tiki: 1.4 } },
  { sku: "MC-LOAMINI", name: "Loa Bluetooth mini chống nước", category: "Điện tử", cost: 150_000, price: 279_000, stock: 130, base: { shopee: 0.9, tiktok: 1.1, lazada: 0.4, tiki: 0.2 } },
  { sku: "MC-DNCB", name: "Đèn ngủ cảm biến chuyển động", category: "Nhà thông minh", cost: 65_000, price: 139_000, stock: 520, base: { shopee: 0.35, tiktok: 0.15, lazada: 0.15, tiki: 0.05 }, trend: { shopee: 0.7 } },
];

export const MINH_CHAU: DemoProfile = { key: "minh_chau", shopName: "Minh Châu Home (shop mẫu)", products: DEMO_PRODUCTS, seed: 20261203 };

/** Bộ sinh số giả ngẫu nhiên tất định (mulberry32). */
export function rng(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const poisson = (lambda: number) => {
    if (lambda <= 0) return 0;
    const L = Math.exp(-Math.min(lambda, 30));
    let k = 0;
    let p = 1;
    do {
      k++;
      p *= next();
    } while (p > L);
    return k - 1;
  };
  return { next, chance: (p: number) => next() < p, int: (lo: number, hi: number) => lo + Math.floor(next() * (hi - lo + 1)), poisson };
}

type OrderRow = typeof ban_hang_orders.$inferInsert;
type PayoutRow = typeof ban_hang_payouts.$inferInsert;
const startOfDay = (t: number) => {
  const d = new Date(t + 7 * 3600_000); // ngày theo giờ VN
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - 7 * 3600_000;
};
const r100 = (n: number) => Math.round(n / 100) * 100;

/** Sinh đơn 90 ngày (tất định theo `seed`). Trả về dòng đơn chưa gắn account. */
export function generateDemoOrders(now = new Date(), seed = 20261203, products: DemoProduct[] = DEMO_PRODUCTS) {
  const r = rng(seed);
  const today = startOfDay(now.getTime());
  const lines: Omit<OrderRow, "id" | "account_id">[] = [];
  const seq: Record<Ch, number> = { shopee: 0, tiktok: 0, lazada: 0, tiki: 0 };
  for (let d = DEMO_DAYS - 1; d >= 0; d--) {
    const dayStart = today - d * DAY;
    const idx = DEMO_DAYS - 1 - d; // 0 = ngày đầu kỳ
    const date = new Date(dayStart + 7 * 3600_000);
    const dow = date.getUTCDay();
    const mega = date.getUTCDate() === date.getUTCMonth() + 1; // ngày đôi 9/9, 10/10, 11/11, 12/12
    for (const ch of CHS) {
      let lastOrder: string | null = null;
      let lastSku = "";
      for (const p of products) {
        const base = p.base[ch] ?? 0;
        if (!base) continue;
        const trend = 1 + ((p.trend?.[ch] ?? 1) - 1) * (idx / (DEMO_DAYS - 1));
        const boost = p.boost && p.boost.ch === ch && idx >= p.boost.from ? p.boost.factor * (0.85 + 0.3 * r.next()) : 1;
        const lambda = base * trend * boost * (dow === 0 || dow === 6 ? 1.15 : 1) * (mega && ch !== "tiki" ? 2.6 : 1);
        const n = r.poisson(lambda);
        for (let k = 0; k < n; k++) {
          const qty = r.chance(0.1) ? 2 : 1;
          const unit = r100(p.price * PRICE_ADJ[ch] * (mega ? 0.9 : 1));
          const gross = unit * qty;
          let status: OrderStatus;
          if (d <= 2 && r.chance(d === 0 ? 0.9 : 0.5)) status = "dang_xu_ly";
          else if (r.chance(p.returns?.[ch] ?? 0.02)) status = "tra_hang";
          else if (r.chance(0.04)) status = "huy";
          else status = "hoan_thanh";
          const joinPrev: boolean = lastOrder !== null && lastSku !== p.sku && r.chance(0.08);
          const code: string = joinPrev ? lastOrder! : `${PREFIX[ch]}${String(date.getUTCFullYear()).slice(2)}${String(date.getUTCMonth() + 1).padStart(2, "0")}${String(date.getUTCDate()).padStart(2, "0")}${String(++seq[ch]).padStart(4, "0")}`;
          lastOrder = code;
          lastSku = p.sku;
          // Phí chỉ có khi đơn đã hoàn thành (đã quyết toán); đơn khác để trống – phân tích sẽ ước tính theo biểu phí.
          const f = status === "hoan_thanh" ? feesFor(DEMO_FEES[ch], gross) : { commission: null, payment: null, service: null };
          lines.push({
            channel: ch,
            order_code: code,
            placed_at: new Date(dayStart + r.int(7, 22) * 3600_000 + r.int(0, 59) * 60_000),
            status,
            sku: p.sku,
            product_name: p.name,
            quantity: qty,
            gross_vnd: gross,
            commission_vnd: f.commission,
            payment_fee_vnd: f.payment,
            service_fee_vnd: f.service,
            shipping_fee_vnd: status === "hoan_thanh" ? 0 : null,
          });
        }
      }
    }
  }
  return lines;
}

/** Dòng quyết toán cho đơn đã hoàn thành 8–45 ngày trước (trả sau 7 ngày), có cài sẵn khoản sai để đối soát. */
export function generateDemoPayouts(lines: ReturnType<typeof generateDemoOrders>, now = new Date(), seed = 777) {
  const r = rng(seed);
  const today = startOfDay(now.getTime());
  const byOrder = new Map<string, typeof lines>();
  for (const l of lines) {
    const k = `${l.channel}|${l.order_code}`;
    byOrder.set(k, [...(byOrder.get(k) ?? []), l]);
  }
  const out: Record<Ch, Omit<PayoutRow, "id" | "account_id" | "import_id" | "line_no">[]> = { shopee: [], tiktok: [], lazada: [], tiki: [] };
  const returned: Record<Ch, (typeof lines)[number][]> = { shopee: [], tiktok: [], lazada: [], tiki: [] };
  for (const group of byOrder.values()) {
    const ch = group[0].channel as Ch;
    const placed = (group[0].placed_at as Date).getTime();
    if (placed < today - 45 * DAY || placed >= today - 8 * DAY) continue;
    // Sàn trả cho các món đã hoàn thành của đơn; đơn chỉ có món trả hàng thì không trả (vài đơn bị thu phí sai bên dưới).
    const done = group.filter((l) => l.status === "hoan_thanh");
    if (!done.length) {
      if (group.length === 1 && group[0].status === "tra_hang") returned[ch].push(group[0]);
      continue;
    }
    const gross = done.reduce((s, l) => s + Number(l.gross_vnd), 0);
    const f = feesFor(DEMO_FEES[ch], gross);
    out[ch].push({
      channel: ch,
      order_code: group[0].order_code,
      paid_at: new Date(placed + 7 * DAY),
      status_text: "Hoàn thành",
      gross_vnd: gross,
      commission_vnd: f.commission,
      payment_fee_vnd: f.payment,
      service_fee_vnd: f.service,
      shipping_fee_vnd: 0,
      adjustment_vnd: 0,
      net_vnd: gross - f.total,
    });
  }
  const pick = (ch: Ch) => out[ch][r.int(0, out[ch].length - 1)];
  const take = (ch: Ch) => out[ch].splice(r.int(0, out[ch].length - 1), 1)[0];
  const recalc = (p: (typeof out)[Ch][number]) => {
    p.net_vnd = Number(p.gross_vnd) + Number(p.adjustment_vnd) - Number(p.commission_vnd) - Number(p.payment_fee_vnd) - Number(p.service_fee_vnd) - Number(p.shipping_fee_vnd);
  };
  // Shopee: 3 đơn không được trả, 2 đơn hoa hồng 11% thay vì 8%, 1 đơn trả trùng, 1 đơn bị trừ phí ship.
  for (let i = 0; i < 3; i++) take("shopee");
  for (let i = 0; i < 2; i++) {
    const p = pick("shopee");
    p.commission_vnd = Math.round(Number(p.gross_vnd) * 0.11);
    recalc(p);
  }
  out.shopee.push({ ...pick("shopee") });
  const ship = pick("shopee");
  ship.shipping_fee_vnd = 22_000;
  recalc(ship);
  // TikTok: 2 đơn trả hàng vẫn bị thu phí, 1 đơn thực nhận thiếu 20.000đ không lý do.
  for (const l of returned.tiktok.slice(0, 2)) {
    const g = Number(l.gross_vnd);
    const f = feesFor(DEMO_FEES.tiktok, g);
    out.tiktok.push({ channel: "tiktok", order_code: l.order_code, paid_at: new Date((l.placed_at as Date).getTime() + 7 * DAY), status_text: "Hoàn tiền", gross_vnd: g, commission_vnd: f.commission, payment_fee_vnd: f.payment, service_fee_vnd: 0, shipping_fee_vnd: 0, adjustment_vnd: -g, net_vnd: -f.total });
  }
  const short = pick("tiktok");
  short.net_vnd = Number(short.net_vnd) - 20_000;
  // Lazada: 1 đơn tiền hàng bị trừ 50.000đ (voucher sàn tính vào shop), 2 đơn phí thanh toán 4,5% thay vì 3%.
  const v = pick("lazada");
  v.gross_vnd = Number(v.gross_vnd) - 50_000;
  recalc(v);
  for (let i = 0; i < 2; i++) {
    const p = pick("lazada");
    p.payment_fee_vnd = Math.round(Number(p.gross_vnd) * 0.045 + 1_000);
    recalc(p);
  }
  // Tiki: 1 đơn không được trả.
  take("tiki");
  for (const ch of CHS) out[ch].sort((a, b) => (a.paid_at as Date).getTime() - (b.paid_at as Date).getTime());
  return out;
}

async function insertChunks<T>(rows: T[], insert: (chunk: T[]) => Promise<unknown>, size = 400) {
  for (let i = 0; i < rows.length; i += size) await insert(rows.slice(i, i + size));
}

/** Nạp toàn bộ dữ liệu mẫu cho một tài khoản (sản phẩm, biểu phí, đơn 90 ngày, quyết toán, lịch sử nhập). */
export async function seedDemoShop(db: Db, accountId: string, now = new Date(), profile: DemoProfile = MINH_CHAU) {
  await db.insert(ban_hang_products).values(
    profile.products.map((p) => ({ id: randomUUID(), account_id: accountId, sku: p.sku, name: p.name, category: p.category, cost_vnd: p.cost, price_vnd: p.price, stock: p.stock, image_url: p.image ?? null })),
  );
  await db.insert(ban_hang_channel_fees).values(CHS.map((ch) => ({ account_id: accountId, channel: ch, ...DEMO_FEES[ch] })));
  const lines = generateDemoOrders(now, profile.seed, profile.products);
  const orderImports = Object.fromEntries(CHS.map((ch) => [ch, randomUUID()])) as Record<Ch, string>;
  await insertChunks(
    lines.map((l) => ({ ...l, id: randomUUID(), account_id: accountId, import_id: orderImports[l.channel as Ch] })),
    (c) => db.insert(ban_hang_orders).values(c),
  );
  const payouts = generateDemoPayouts(lines, now);
  const payoutImports = Object.fromEntries(CHS.map((ch) => [ch, randomUUID()])) as Record<Ch, string>;
  await insertChunks(
    CHS.flatMap((ch) => payouts[ch].map((p, i) => ({ ...p, id: randomUUID(), account_id: accountId, import_id: payoutImports[ch], line_no: i + 2 }))),
    (c) => db.insert(ban_hang_payouts).values(c),
  );
  const at = (min: number) => new Date(now.getTime() - min * 60_000);
  await db.insert(ban_hang_imports).values([
    ...CHS.map((ch, i) => ({ id: orderImports[ch], account_id: accountId, channel: ch, kind: "don_hang", file_name: `du-lieu-mau-don-hang-${ch}.csv`, rows: lines.filter((l) => l.channel === ch).length, mapping: {}, mapping_source: "du_lieu_mau", quality: 1, created_at: at(20 - i) })),
    ...CHS.map((ch, i) => ({ id: payoutImports[ch], account_id: accountId, channel: ch, kind: "quyet_toan", file_name: `du-lieu-mau-quyet-toan-${ch}.csv`, rows: payouts[ch].length, mapping: {}, mapping_source: "du_lieu_mau", quality: 1, created_at: at(10 - i) })),
  ]);
  return { products: profile.products.length, orderLines: lines.length, payoutLines: CHS.reduce((s, ch) => s + payouts[ch].length, 0) };
}
