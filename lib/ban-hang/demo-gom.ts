import { randomUUID } from "node:crypto";
import type { Db } from "@/lib/db";
import { ban_hang_stock_docs, ban_hang_stock_moves, ban_hang_supplier_quotes, ban_hang_suppliers } from "@/lib/db/schema";
import { generateDemoOrders, rng, type DemoProduct, type DemoProfile } from "./demo";
import { generateDemoMomoOrders } from "./demo-lai";

// Shop mẫu thứ hai: chuyên GỐM SỨ BÁT TRÀNG, bán trên 4 sàn + QR MoMo, kho ở Gia Lâm (Hà Nội).
// Tên shop, nhà cung cấp, giá đều là DỮ LIỆU MẪU tự đặt (không phải doanh nghiệp thật). Có sẵn tình huống cho trợ lý:
// - Bình hoa men mát xanh ngọc HẾT HÀNG: xưởng Biên Hòa rẻ nhưng giao 10 ngày, đại lý Long Biên đắt hơn nhưng có ngay → nên chia đơn.
// - Cốc hỏa biến bán chạy đang lấy ở lò Giang Cao: báo giá rẻ, nhưng thực tế vỡ ~12% (hứa 4%) → lò Hạ Lam thực ra rẻ hơn mỗi món bán được.
// - Bát cơm men lam: xưởng Nam Sách (Hải Dương) rẻ hơn ~15% nhưng giao chậm (hứa 14, thực tế ~18 ngày) – tồn còn nhiều nên vẫn đáng chuyển.
// - Hộp quà Tết đang lên mạnh, có một đơn đặt hàng đang chờ về. Xưởng Hạ Lam vừa tăng giá bộ ấm men lam ~8%.
// - Chậu cây men xanh lục bảo tồn nhiều, bán chậm.

const DAY = 86_400_000;
const img = (sku: string) => `/ban-hang/demo/gom/${sku.toLowerCase()}.jpg`;

export const GOM_PRODUCTS: DemoProduct[] = [
  { sku: "BT-AMLAM", name: "Bộ ấm chén men lam vẽ tay 6 chén", category: "Bộ ấm chén", cost: 265_000, price: 450_000, stock: 46, base: { shopee: 1.3, tiktok: 0.9, lazada: 0.5, tiki: 0.4 } },
  { sku: "BT-AMRAN", name: "Bộ ấm trà men rạn cổ 6 chén", category: "Bộ ấm chén", cost: 310_000, price: 550_000, stock: 30, base: { shopee: 0.8, tiktok: 0.5, lazada: 0.3, tiki: 0.3 } },
  { sku: "BT-AMHB", name: "Bộ ấm chén men hỏa biến", category: "Bộ ấm chén", cost: 380_000, price: 690_000, stock: 18, base: { shopee: 0.5, tiktok: 0.6, lazada: 0.2, tiki: 0.1 }, trend: { tiktok: 1.8 } },
  { sku: "BT-BINHSEN", name: "Bình hoa men lam vẽ sen 30cm", category: "Bình hoa", cost: 210_000, price: 390_000, stock: 24, base: { shopee: 0.7, tiktok: 0.4, lazada: 0.3, tiki: 0.2 } },
  { sku: "BT-LUCBINH", name: "Đôi lục bình men rạn đắp nổi 60cm", category: "Bình hoa", cost: 1_650_000, price: 2_900_000, stock: 6, base: { shopee: 0.08, tiktok: 0.05, lazada: 0.03, tiki: 0.04 } },
  { sku: "BT-BINHTRON", name: "Bình hoa dáng tròn men mát xanh ngọc", category: "Bình hoa", cost: 145_000, price: 279_000, stock: 0, base: { shopee: 1.1, tiktok: 1.3, lazada: 0.4, tiki: 0.2 } },
  { sku: "BT-BATLAM", name: "Bộ 10 bát cơm men lam", category: "Bát đĩa", cost: 180_000, price: 329_000, stock: 96, base: { shopee: 1.2, tiktok: 0.5, lazada: 0.5, tiki: 0.4 } },
  { sku: "BT-DIATRON", name: "Bộ 6 đĩa tròn men kem 27cm", category: "Bát đĩa", cost: 230_000, price: 419_000, stock: 40, base: { shopee: 0.8, tiktok: 0.3, lazada: 0.3, tiki: 0.3 } },
  { sku: "BT-BODOAN", name: "Bộ đồ ăn men lam 23 món", category: "Bát đĩa", cost: 820_000, price: 1_490_000, stock: 14, base: { shopee: 0.3, tiktok: 0.2, lazada: 0.15, tiki: 0.15 }, returns: { shopee: 0.07, lazada: 0.08 } },
  { sku: "BT-COCHB", name: "Cốc men hỏa biến có quai 350ml", category: "Cốc & ly", cost: 52_000, price: 119_000, stock: 150, base: { shopee: 2.2, tiktok: 3.0, lazada: 0.7, tiki: 0.3 }, trend: { tiktok: 1.4 } },
  { sku: "BT-COCDOI", name: "Cặp cốc đôi men rạn khắc tên", category: "Cốc & ly", cost: 95_000, price: 219_000, stock: 85, base: { shopee: 1.0, tiktok: 1.2, lazada: 0.3, tiki: 0.1 } },
  { sku: "BT-LYTRA", name: "Bộ 6 ly trà men lam không quai", category: "Cốc & ly", cost: 85_000, price: 189_000, stock: 120, base: { shopee: 0.9, tiktok: 0.6, lazada: 0.4, tiki: 0.2 } },
  { sku: "BT-DIATT", name: "Đĩa sứ trang trí vẽ phong cảnh 35cm", category: "Đồ trang trí", cost: 190_000, price: 380_000, stock: 22, base: { shopee: 0.3, tiktok: 0.2, lazada: 0.1, tiki: 0.15 } },
  { sku: "BT-TUONGDI", name: "Tượng Di Lặc men vàng 25cm", category: "Đồ trang trí", cost: 260_000, price: 520_000, stock: 16, base: { shopee: 0.3, tiktok: 0.25, lazada: 0.1, tiki: 0.1 } },
  { sku: "BT-CHAUCAY", name: "Chậu cây men xanh lục bảo 20cm", category: "Đồ trang trí", cost: 75_000, price: 165_000, stock: 260, base: { shopee: 0.35, tiktok: 0.15, lazada: 0.1, tiki: 0.05 }, trend: { shopee: 0.7 } },
  { sku: "BT-HUGAO", name: "Hũ đựng gạo men lam 10kg", category: "Đồ trang trí", cost: 240_000, price: 450_000, stock: 20, base: { shopee: 0.35, tiktok: 0.15, lazada: 0.15, tiki: 0.1 } },
  { sku: "BT-DENXONG", name: "Đèn xông tinh dầu gốm men rạn", category: "Quà tặng", cost: 90_000, price: 199_000, stock: 95, base: { shopee: 0.8, tiktok: 0.9, lazada: 0.3, tiki: 0.2 } },
  { sku: "BT-HOPQUA", name: "Hộp quà Tết bộ ấm chén kèm trà", category: "Quà tặng", cost: 420_000, price: 790_000, stock: 35, base: { shopee: 0.4, tiktok: 0.3, lazada: 0.15, tiki: 0.2 }, trend: { shopee: 2.6, tiktok: 3.2, tiki: 2.2 } },
].map((p) => ({ ...p, image: img(p.sku) }));

export const GOM_MOMO_SEED = 5151;
export const GOM: DemoProfile = { key: "gom", shopName: "Gốm Lam Hà – Bát Tràng (shop mẫu)", products: GOM_PRODUCTS, seed: 31122026 };

type Sup = { key: string; name: string; region: string; contact: string; note: string; /** thời gian giao thực tế trung bình (ngày) */ lead: number; /** tỉ lệ vỡ thực tế (%) */ defect: number };
export const GOM_SUPPLIERS: Sup[] = [
  { key: "halam", name: "Xưởng gốm Hạ Lam", region: "Bát Tràng, Gia Lâm, Hà Nội", contact: "Anh Tuấn – 09xx xxx 101 (mẫu)", note: "Men lam vẽ tay, đóng thùng xốp chèn kỹ. Nhận đơn nhỏ.", lead: 5, defect: 2 },
  { key: "giangcao", name: "Lò men rạn Giang Cao", region: "Giang Cao, Gia Lâm, Hà Nội", contact: "Chị Hằng – 09xx xxx 202 (mẫu)", note: "Chuyên men rạn, hỏa biến; giá tốt nhưng đóng gói sơ sài.", lead: 7, defect: 12 },
  { key: "namsach", name: "Xưởng gốm Nam Sách", region: "Nam Sách, Hải Dương", contact: "Anh Hùng – 09xx xxx 303 (mẫu)", note: "Giá xưởng rẻ, đặt tối thiểu 50 món, hay giao trễ vài ngày.", lead: 18, defect: 4 },
  { key: "tanvan", name: "Xưởng gốm Tân Vạn", region: "Tân Vạn, Biên Hòa, Đồng Nai", contact: "Chị Mai – 09xx xxx 404 (mẫu)", note: "Men mát, men xanh ngọc kiểu Biên Hòa; ship Nam → Bắc tốn phí.", lead: 10, defect: 3 },
  { key: "longbien", name: "Đại lý sỉ gốm Long Biên", region: "Long Biên, Hà Nội", contact: "Kho Long Biên – 09xx xxx 505 (mẫu)", note: "Đại lý gom hàng nhiều lò: có sẵn, lấy lẻ, giá cao hơn xưởng.", lead: 1, defect: 1 },
];

type Quote = { sup: string; sku: string; unit: number; ship: number; moq: number; lead: number; defect: number; prevUnit?: number; note?: string };
/** Báo giá hiện hành (prevUnit = báo giá cũ ~70 ngày trước, để thấy giá lên/xuống). */
export const GOM_QUOTES: Quote[] = [
  { sup: "halam", sku: "BT-AMLAM", unit: 265_000, ship: 4_000, moq: 10, lead: 5, defect: 2, prevUnit: 245_000, note: "Tăng giá do men cobalt lên giá" },
  { sup: "namsach", sku: "BT-AMLAM", unit: 228_000, ship: 9_000, moq: 50, lead: 14, defect: 4 },
  { sup: "longbien", sku: "BT-AMLAM", unit: 305_000, ship: 0, moq: 1, lead: 1, defect: 1 },
  { sup: "giangcao", sku: "BT-AMRAN", unit: 298_000, ship: 5_000, moq: 10, lead: 7, defect: 4 },
  { sup: "longbien", sku: "BT-AMRAN", unit: 350_000, ship: 0, moq: 1, lead: 1, defect: 1 },
  { sup: "giangcao", sku: "BT-AMHB", unit: 360_000, ship: 5_000, moq: 6, lead: 7, defect: 4 },
  { sup: "halam", sku: "BT-AMHB", unit: 395_000, ship: 4_000, moq: 6, lead: 6, defect: 2 },
  { sup: "halam", sku: "BT-BINHSEN", unit: 210_000, ship: 5_000, moq: 10, lead: 5, defect: 2 },
  { sup: "namsach", sku: "BT-BINHSEN", unit: 178_000, ship: 10_000, moq: 50, lead: 14, defect: 5 },
  { sup: "giangcao", sku: "BT-LUCBINH", unit: 1_650_000, ship: 60_000, moq: 2, lead: 10, defect: 3 },
  { sup: "tanvan", sku: "BT-BINHTRON", unit: 132_000, ship: 18_000, moq: 30, lead: 10, defect: 3 },
  { sup: "longbien", sku: "BT-BINHTRON", unit: 185_000, ship: 0, moq: 1, lead: 1, defect: 1 },
  { sup: "halam", sku: "BT-BATLAM", unit: 180_000, ship: 5_000, moq: 10, lead: 5, defect: 2 },
  { sup: "namsach", sku: "BT-BATLAM", unit: 148_000, ship: 8_000, moq: 50, lead: 14, defect: 4 },
  { sup: "longbien", sku: "BT-BATLAM", unit: 215_000, ship: 0, moq: 1, lead: 1, defect: 1 },
  { sup: "halam", sku: "BT-DIATRON", unit: 230_000, ship: 5_000, moq: 10, lead: 5, defect: 2 },
  { sup: "namsach", sku: "BT-DIATRON", unit: 196_000, ship: 9_000, moq: 50, lead: 14, defect: 4 },
  { sup: "halam", sku: "BT-BODOAN", unit: 820_000, ship: 25_000, moq: 3, lead: 6, defect: 3 },
  { sup: "longbien", sku: "BT-BODOAN", unit: 940_000, ship: 0, moq: 1, lead: 1, defect: 1 },
  { sup: "giangcao", sku: "BT-COCHB", unit: 46_000, ship: 2_000, moq: 50, lead: 7, defect: 4, prevUnit: 44_000 },
  { sup: "halam", sku: "BT-COCHB", unit: 50_000, ship: 1_500, moq: 30, lead: 5, defect: 2 },
  { sup: "longbien", sku: "BT-COCHB", unit: 64_000, ship: 0, moq: 1, lead: 1, defect: 1 },
  { sup: "giangcao", sku: "BT-COCDOI", unit: 95_000, ship: 3_000, moq: 20, lead: 7, defect: 4 },
  { sup: "halam", sku: "BT-COCDOI", unit: 104_000, ship: 2_000, moq: 20, lead: 5, defect: 2 },
  { sup: "halam", sku: "BT-LYTRA", unit: 85_000, ship: 2_000, moq: 20, lead: 5, defect: 2 },
  { sup: "namsach", sku: "BT-LYTRA", unit: 69_000, ship: 4_000, moq: 50, lead: 14, defect: 4 },
  { sup: "halam", sku: "BT-DIATT", unit: 190_000, ship: 6_000, moq: 5, lead: 6, defect: 2 },
  { sup: "giangcao", sku: "BT-TUONGDI", unit: 260_000, ship: 8_000, moq: 5, lead: 8, defect: 3 },
  { sup: "longbien", sku: "BT-TUONGDI", unit: 315_000, ship: 0, moq: 1, lead: 1, defect: 1 },
  { sup: "tanvan", sku: "BT-CHAUCAY", unit: 62_000, ship: 13_000, moq: 50, lead: 10, defect: 3, prevUnit: 66_000 },
  { sup: "longbien", sku: "BT-CHAUCAY", unit: 92_000, ship: 0, moq: 1, lead: 1, defect: 1 },
  { sup: "halam", sku: "BT-HUGAO", unit: 240_000, ship: 12_000, moq: 5, lead: 6, defect: 2 },
  { sup: "giangcao", sku: "BT-DENXONG", unit: 88_000, ship: 3_000, moq: 30, lead: 7, defect: 4 },
  { sup: "longbien", sku: "BT-DENXONG", unit: 112_000, ship: 0, moq: 1, lead: 1, defect: 1 },
  { sup: "halam", sku: "BT-HOPQUA", unit: 420_000, ship: 8_000, moq: 10, lead: 5, defect: 2 },
  { sup: "longbien", sku: "BT-HOPQUA", unit: 480_000, ship: 0, moq: 1, lead: 1, defect: 1 },
];
/** Shop vẫn lấy mỗi SKU ở đâu trong 90 ngày qua (lịch sử nhập hàng). */
const USUAL: Record<string, string> = {
  "BT-AMLAM": "halam",
  "BT-AMRAN": "giangcao",
  "BT-AMHB": "giangcao",
  "BT-BINHSEN": "halam",
  "BT-LUCBINH": "giangcao",
  "BT-BINHTRON": "tanvan",
  "BT-BATLAM": "halam",
  "BT-DIATRON": "halam",
  "BT-BODOAN": "halam",
  "BT-COCHB": "giangcao",
  "BT-COCDOI": "giangcao",
  "BT-LYTRA": "halam",
  "BT-DIATT": "halam",
  "BT-TUONGDI": "giangcao",
  "BT-CHAUCAY": "tanvan",
  "BT-HUGAO": "halam",
  "BT-DENXONG": "giangcao",
  "BT-HOPQUA": "halam",
};

const startOfDayVn = (t: number) => {
  const d = new Date(t + 7 * 3600_000);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - 7 * 3600_000;
};
const code = (prefix: string, at: number, n: number) => {
  const d = new Date(at + 7 * 3600_000);
  return `${prefix}-${String(d.getUTCFullYear()).slice(2)}${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(n).padStart(3, "0")}`;
};

/**
 * Lịch sử kho 90 ngày khớp với đơn bán: đi NGƯỢC từ tồn hiện tại, mỗi khi tồn (tính lùi) cao hơn mức đặt hàng thì
 * chèn một lần nhập từ nhà cung cấp quen của SKU – nên thẻ kho luôn ra số dương và kết thúc đúng tồn hôm nay.
 * Số vỡ khi nhận theo tỉ lệ vỡ thực tế của từng nhà cung cấp; ngày đặt = ngày nhận − thời gian giao thực tế (± 1–2 ngày).
 */
export function generateGomStock(now = new Date()) {
  const r = rng(9090);
  const today = startOfDayVn(now.getTime());
  const lines = [...generateDemoOrders(now, GOM.seed, GOM_PRODUCTS), ...generateDemoMomoOrders(now, GOM_MOMO_SEED, GOM)];
  const sold = new Map<string, number[]>(); // sku → số bán theo ngày (0 = 89 ngày trước … 89 = hôm nay)
  for (const l of lines) {
    if (l.status !== "hoan_thanh" && l.status !== "dang_xu_ly") continue;
    const idx = 89 - Math.round((today - startOfDayVn((l.placed_at as Date).getTime())) / DAY);
    if (idx < 0 || idx > 89) continue;
    const arr = sold.get(l.sku!) ?? sold.set(l.sku!, Array(90).fill(0)).get(l.sku!)!;
    arr[idx] += Number(l.quantity);
  }
  const sup = new Map(GOM_SUPPLIERS.map((s) => [s.key, s]));
  const quote = (s: string, sku: string) => GOM_QUOTES.find((q) => q.sup === s && q.sku === sku);
  type Rec = { at: number; supplier: string; sku: string; good: number; defect: number; unit: number; lead: number };
  const receipts: Rec[] = [];
  const outs: { at: number; sku: string; qty: number; reason: string; note: string }[] = [];
  for (const p of GOM_PRODUCTS) {
    const daily = sold.get(p.sku) ?? Array(90).fill(0);
    const vel = Math.max(0.05, daily.reduce((a, b) => a + b, 0) / 90);
    const s = USUAL[p.sku];
    const q = quote(s, p.sku)!;
    const lot = Math.max(q.moq, Math.round((vel * 28) / 5) * 5 || q.moq);
    const floor = Math.ceil(vel * 3);
    let bal = p.stock;
    let since = 0;
    for (let d = 89; d >= 0; d--) {
      bal += daily[d];
      since++;
      // Hết hàng đang diễn ra (BT-BINHTRON): lần nhập cuối đã bán hết từ ~6 ngày trước, chưa đặt lại.
      const hold = p.sku === "BT-BINHTRON" && d > 83;
      if (!hold && bal - lot >= floor && since >= 12) {
        bal -= lot;
        since = 0;
        const at = today - (89 - d) * DAY + r.int(9, 16) * 3600_000;
        const sp = sup.get(s)!;
        const defect = Math.round(lot / (1 - sp.defect / 100) - lot + (r.next() - 0.5) * 2);
        // Giá cũ trước ~70 ngày, sau đó giá hiện hành.
        const unit = q.prevUnit && d < 20 ? q.prevUnit : q.unit;
        receipts.push({ at, supplier: s, sku: p.sku, good: lot, defect: Math.max(0, defect), unit, lead: Math.max(1, sp.lead + r.int(-1, 2)) });
      }
    }
    // Ly trà: lần nhập đầu tiên shop đặt thử ở xưởng Nam Sách (rẻ) – hàng về trễ 18 ngày nên quay lại Hạ Lam.
    if (p.sku === "BT-LYTRA") {
      const first = receipts.filter((x) => x.sku === p.sku).at(-1);
      if (first) Object.assign(first, { supplier: "namsach", unit: 69_000, lead: 18, defect: Math.round(first.good * 0.05) });
    }
    // Hàng vỡ trong kho / mẫu tặng KOL (ít, vài SKU).
    if (["BT-COCHB", "BT-BODOAN", "BT-BINHSEN"].includes(p.sku)) outs.push({ at: today - r.int(8, 40) * DAY + 15 * 3600_000, sku: p.sku, qty: p.sku === "BT-COCHB" ? 6 : 1, reason: "hang_hong", note: "Vỡ khi soạn hàng" });
    if (["BT-COCHB", "BT-AMHB"].includes(p.sku)) outs.push({ at: today - r.int(15, 30) * DAY + 10 * 3600_000, sku: p.sku, qty: p.sku === "BT-COCHB" ? 4 : 1, reason: "mau_tang", note: "Gửi mẫu cho KOL quay video TikTok" });
  }
  return { receipts, outs };
}

/** Nạp nhà cung cấp, báo giá, phiếu nhập/xuất 90 ngày và một đơn đặt hàng đang chờ về cho shop gốm mẫu. */
export async function seedGomSourcing(db: Db, accountId: string, now = new Date()) {
  const today = startOfDayVn(now.getTime());
  const supId = new Map(GOM_SUPPLIERS.map((s) => [s.key, randomUUID()]));
  await db.insert(ban_hang_suppliers).values(GOM_SUPPLIERS.map((s) => ({ id: supId.get(s.key)!, account_id: accountId, name: s.name, region: s.region, contact: s.contact, note: s.note, created_at: new Date(today - 120 * DAY) })));
  await db.insert(ban_hang_supplier_quotes).values(
    GOM_QUOTES.flatMap((q) => {
      const base = { account_id: accountId, supplier_id: supId.get(q.sup)!, sku: q.sku, ship_per_unit_vnd: q.ship, moq: q.moq, lead_days: q.lead, defect_pct: q.defect };
      return [
        ...(q.prevUnit ? [{ ...base, id: randomUUID(), unit_cost_vnd: q.prevUnit, note: null, quoted_at: new Date(today - 72 * DAY) }] : []),
        { ...base, id: randomUUID(), unit_cost_vnd: q.unit, note: q.note ?? null, quoted_at: new Date(today - (q.prevUnit ? 18 : 45) * DAY) },
      ];
    }),
  );
  const { receipts, outs } = generateGomStock(now);
  // Gộp các lần nhập cùng nhà cung cấp trong 3 ngày thành một phiếu (như shop thật đặt nhiều món một lần).
  receipts.sort((a, b) => a.at - b.at);
  const groups: (typeof receipts)[] = [];
  for (const x of receipts) {
    const g = groups.find((gr) => gr[0].supplier === x.supplier && Math.abs(gr[0].at - x.at) <= 3 * DAY);
    if (g) g.push(x);
    else groups.push([x]);
  }
  const docs: (typeof ban_hang_stock_docs.$inferInsert)[] = [];
  const moves: (typeof ban_hang_stock_moves.$inferInsert)[] = [];
  const seq: Record<string, number> = {};
  const next = (prefix: string, at: number) => {
    const k = code(prefix, at, 0).slice(0, -3);
    seq[k] = (seq[k] ?? 0) + 1;
    return code(prefix, at, seq[k]);
  };
  for (const g of groups) {
    const at = g[0].at;
    const id = randomUUID();
    const lead = Math.max(...g.map((x) => x.lead));
    docs.push({ id, account_id: accountId, code: next("PN", at), kind: "nhap", status: "da_nhan", supplier_id: supId.get(g[0].supplier)!, reason: "mua_hang", note: null, total_vnd: g.reduce((s, x) => s + (x.good + x.defect) * x.unit, 0), source: "mau", ordered_at: new Date(at - lead * DAY), posted_at: new Date(at), created_at: new Date(at - lead * DAY) });
    for (const x of g) moves.push({ id: randomUUID(), account_id: accountId, doc_id: id, sku: x.sku, qty_ordered: x.good + x.defect, qty_defect: x.defect, qty: x.good, unit_cost_vnd: x.unit });
  }
  for (const o of outs.sort((a, b) => a.at - b.at)) {
    const id = randomUUID();
    const unit = GOM_PRODUCTS.find((p) => p.sku === o.sku)!.cost;
    docs.push({ id, account_id: accountId, code: next("PX", o.at), kind: "xuat", status: "da_xuat", reason: o.reason, note: o.note, total_vnd: unit * o.qty, source: "mau", posted_at: new Date(o.at), created_at: new Date(o.at) });
    moves.push({ id: randomUUID(), account_id: accountId, doc_id: id, sku: o.sku, qty_ordered: 0, qty_defect: 0, qty: -o.qty, unit_cost_vnd: unit });
  }
  // Đơn đặt hộp quà Tết đang chờ về (đặt 3 ngày trước, xưởng hẹn 5 ngày).
  const pendingAt = today - 3 * DAY + 10 * 3600_000;
  const pid = randomUUID();
  docs.push({ id: pid, account_id: accountId, code: next("PN", pendingAt), kind: "nhap", status: "cho_hang", supplier_id: supId.get("halam")!, reason: "mua_hang", note: "Hàng Tết – xưởng hẹn giao trong 5 ngày", total_vnd: 60 * 420_000, source: "mau", ordered_at: new Date(pendingAt), expected_at: new Date(pendingAt + 5 * DAY), created_at: new Date(pendingAt) });
  moves.push({ id: randomUUID(), account_id: accountId, doc_id: pid, sku: "BT-HOPQUA", qty_ordered: 60, qty_defect: 0, qty: 0, unit_cost_vnd: 420_000 });
  for (let i = 0; i < docs.length; i += 200) await db.insert(ban_hang_stock_docs).values(docs.slice(i, i + 200));
  for (let i = 0; i < moves.length; i += 300) await db.insert(ban_hang_stock_moves).values(moves.slice(i, i + 300));
  return { suppliers: GOM_SUPPLIERS.length, quotes: GOM_QUOTES.length, docs: docs.length };
}
