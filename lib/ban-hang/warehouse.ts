import { randomUUID } from "node:crypto";
import { and, desc, eq, gte, inArray, like, sql } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/lib/db";
import { ban_hang_orders, ban_hang_products, ban_hang_stock_docs, ban_hang_stock_moves, ban_hang_suppliers, type StockApplied } from "@/lib/db/schema";
import { BhError } from "./auth";

// Kho xuất nhập: mỗi lần tồn kho đổi vì nhập hàng / xuất hủy / kiểm kê đều có một PHIẾU (mã PN-, PX-, KK-) với các dòng
// theo SKU. Nhập hàng cập nhật giá vốn theo bình quân gia quyền (hàng vỡ khi nhận làm giá mỗi món tốt cao lên).
// Phiếu đặt hàng (cho_hang) chưa cộng tồn; bấm "Nhận hàng" (ghi số vỡ) mới vào kho. Hoàn tác trả tồn + giá vốn như trước.
// Đơn bán trên sàn không đi qua phiếu (tồn lấy từ file sàn / người bán sửa); thẻ kho hiện chúng thành dòng "bán trên sàn".

const DAY = 86_400_000;
export const DOC_KINDS = ["nhap", "xuat", "kiem_ke"] as const;
export const XUAT_REASONS = { hang_hong: "Hàng vỡ / hỏng", tra_ncc: "Trả nhà cung cấp", mau_tang: "Mẫu / quà tặng", ban_le: "Bán lẻ tại chỗ", chuyen_kho: "Chuyển kho khác", khac: "Lý do khác" } as const;
export const KIND_LABEL = { nhap: "Nhập kho", xuat: "Xuất kho", kiem_ke: "Kiểm kê" } as const;
export const STATUS_LABEL: Record<string, string> = { cho_hang: "Chờ hàng về", da_nhan: "Đã nhập kho", da_xuat: "Đã xuất", da_kiem: "Đã kiểm kê", da_huy: "Đã hủy" };
const PREFIX = { nhap: "PN", xuat: "PX", kiem_ke: "KK" } as const;

const Line = z.object({
  sku: z.string().trim().min(1).max(120),
  /** nhap: số đặt; xuat: số xuất; kiem_ke: số đếm được thực tế. */
  qty: z.number().int().min(0).max(1_000_000),
  unit_cost_vnd: z.number().int().min(0).max(10_000_000_000).nullable().optional(),
  qty_defect: z.number().int().min(0).max(1_000_000).optional(),
});
export const DocInput = z.object({
  kind: z.enum(DOC_KINDS),
  /** Chỉ phiếu nhập: đặt hàng chờ về (true) hay hàng đã về kho (false, mặc định). */
  pending: z.boolean().optional(),
  supplier_id: z.string().uuid().nullable().optional(),
  reason: z.string().trim().max(40).nullable().optional(),
  note: z.string().trim().max(500).nullable().optional(),
  lead_days: z.number().int().min(0).max(180).optional(),
  lines: z.array(Line).min(1, "Phiếu cần ít nhất một sản phẩm").max(100),
});
export type DocInputT = z.infer<typeof DocInput>;

type Prod = { sku: string; name: string; stock: number | null; cost_vnd: number | null };

async function nextCode(db: Db, accountId: string, kind: keyof typeof PREFIX, now: Date) {
  const vn = new Date(now.getTime() + 7 * 3600_000);
  const head = `${PREFIX[kind]}-${String(vn.getUTCFullYear()).slice(2)}${String(vn.getUTCMonth() + 1).padStart(2, "0")}-`;
  const rows = await db
    .select({ code: ban_hang_stock_docs.code })
    .from(ban_hang_stock_docs)
    .where(and(eq(ban_hang_stock_docs.account_id, accountId), like(ban_hang_stock_docs.code, `${head}%`)));
  const max = rows.reduce((m, r) => Math.max(m, Number(r.code.slice(head.length)) || 0), 0);
  return `${head}${String(max + 1).padStart(3, "0")}`;
}

async function loadProds(db: Db, accountId: string, skus: string[]) {
  const rows = await db
    .select({ sku: ban_hang_products.sku, name: ban_hang_products.name, stock: ban_hang_products.stock, cost_vnd: ban_hang_products.cost_vnd })
    .from(ban_hang_products)
    .where(and(eq(ban_hang_products.account_id, accountId), inArray(ban_hang_products.sku, skus)));
  return new Map<string, Prod>(rows.map((r) => [r.sku, r]));
}

/** Giá vốn bình quân gia quyền sau khi nhập `good` món tốt, đã trả tiền cho `paidUnits` món giá `unit`. */
export function weightedCost(stock: number, cost: number | null, good: number, paidUnits: number, unit: number | null | undefined) {
  if (unit == null || good <= 0) return cost;
  const perGood = (paidUnits * unit) / good;
  if (cost == null || stock <= 0) return Math.round(perGood);
  return Math.round((stock * cost + good * perGood) / (stock + good));
}

type Planned = { sku: string; qty_ordered: number; qty_defect: number; qty: number; unit_cost_vnd: number | null; applied: StockApplied };

/** Tính trước thay đổi tồn + giá vốn của từng dòng (chưa ghi). Lỗi rõ ràng khi SKU không có hoặc xuất quá tồn. */
function plan(kind: DocInputT["kind"], lines: DocInputT["lines"], prods: Map<string, Prod>, posting: boolean): Planned[] {
  const merged = new Map<string, DocInputT["lines"][number]>();
  for (const l of lines) {
    const m = merged.get(l.sku);
    if (m) merged.set(l.sku, { ...m, qty: kind === "kiem_ke" ? l.qty : m.qty + l.qty, qty_defect: (m.qty_defect ?? 0) + (l.qty_defect ?? 0) });
    else merged.set(l.sku, { ...l });
  }
  const missing = [...merged.keys()].filter((s) => !prods.has(s));
  if (missing.length) throw new BhError(400, "khong_thay_san_pham", `Không có sản phẩm mã ${missing.join(", ")} trong shop.`);
  return [...merged.values()].map((l) => {
    const p = prods.get(l.sku)!;
    const stock = p.stock ?? 0;
    let qty = 0;
    let cost = p.cost_vnd;
    const defect = kind === "nhap" ? Math.min(l.qty, l.qty_defect ?? 0) : 0;
    if (kind === "nhap") {
      qty = posting ? l.qty - defect : 0;
      if (posting) cost = weightedCost(stock, p.cost_vnd, qty, l.qty, l.unit_cost_vnd);
    } else if (kind === "xuat") {
      if (l.qty > stock) throw new BhError(400, "xuat_qua_ton", `${p.name}: chỉ còn ${stock} trong kho, không xuất được ${l.qty}.`);
      qty = -l.qty;
    } else qty = l.qty - stock;
    return {
      sku: l.sku,
      qty_ordered: kind === "nhap" ? l.qty : 0,
      qty_defect: defect,
      qty,
      unit_cost_vnd: l.unit_cost_vnd ?? (kind === "nhap" ? null : p.cost_vnd),
      applied: { sku: l.sku, stock_before: stock, stock_after: stock + qty, cost_before: p.cost_vnd, cost_after: cost },
    };
  });
}

async function applyStock(db: Db, accountId: string, rows: StockApplied[], dir: "after" | "before") {
  for (const a of rows) {
    await db
      .update(ban_hang_products)
      .set({ stock: Math.max(0, dir === "after" ? a.stock_after : a.stock_before), cost_vnd: dir === "after" ? a.cost_after : a.cost_before, updated_at: new Date() })
      .where(and(eq(ban_hang_products.account_id, accountId), eq(ban_hang_products.sku, a.sku)));
  }
}

/** Tạo phiếu (và vào sổ ngay, trừ phiếu đặt hàng chờ về). Trả về phiếu + thay đổi tồn từng SKU. */
export async function createDoc(db: Db, accountId: string, input: DocInputT, opts: { source?: string; now?: Date } = {}) {
  const now = opts.now ?? new Date();
  const pending = input.kind === "nhap" && Boolean(input.pending);
  if (input.kind === "nhap" && pending && input.lines.some((l) => l.qty <= 0)) throw new BhError(400, "so_luong", "Số lượng đặt phải lớn hơn 0.");
  if (input.kind !== "kiem_ke" && input.lines.every((l) => l.qty <= 0)) throw new BhError(400, "so_luong", "Số lượng phải lớn hơn 0.");
  if (input.supplier_id) {
    const [s] = await db.select({ id: ban_hang_suppliers.id }).from(ban_hang_suppliers).where(and(eq(ban_hang_suppliers.account_id, accountId), eq(ban_hang_suppliers.id, input.supplier_id)));
    if (!s) throw new BhError(400, "khong_thay_ncc", "Không tìm thấy nhà cung cấp này.");
  }
  const prods = await loadProds(db, accountId, [...new Set(input.lines.map((l) => l.sku))]);
  const rows = plan(input.kind, input.lines, prods, !pending);
  const id = randomUUID();
  const code = await nextCode(db, accountId, input.kind, now);
  const status = pending ? "cho_hang" : input.kind === "nhap" ? "da_nhan" : input.kind === "xuat" ? "da_xuat" : "da_kiem";
  const total = rows.reduce((s, r) => s + (input.kind === "nhap" ? r.qty_ordered : Math.abs(r.qty)) * (r.unit_cost_vnd ?? 0), 0);
  await db.insert(ban_hang_stock_docs).values({
    id,
    account_id: accountId,
    code,
    kind: input.kind,
    status,
    supplier_id: input.supplier_id ?? null,
    reason: input.reason ?? (input.kind === "nhap" ? "mua_hang" : null),
    note: input.note ?? null,
    total_vnd: Math.round(total),
    source: opts.source ?? "nguoi_ban",
    ordered_at: input.kind === "nhap" ? now : null,
    expected_at: pending && input.lead_days != null ? new Date(now.getTime() + input.lead_days * DAY) : null,
    posted_at: pending ? null : now,
    applied: pending ? null : rows.map((r) => r.applied),
    created_at: now,
  });
  await db.insert(ban_hang_stock_moves).values(rows.map((r) => ({ id: randomUUID(), account_id: accountId, doc_id: id, sku: r.sku, qty_ordered: r.qty_ordered, qty_defect: r.qty_defect, qty: r.qty, unit_cost_vnd: r.unit_cost_vnd })));
  if (!pending) await applyStock(db, accountId, rows.map((r) => r.applied), "after");
  return { id, code, status, total_vnd: Math.round(total), changes: rows.map((r) => ({ ...r.applied, name: prods.get(r.sku)!.name, qty: r.qty, qty_ordered: r.qty_ordered, qty_defect: r.qty_defect })) };
}

async function getDoc(db: Db, accountId: string, idOrCode: string) {
  const isId = /^[0-9a-f-]{36}$/i.test(idOrCode);
  const [d] = await db
    .select()
    .from(ban_hang_stock_docs)
    .where(and(eq(ban_hang_stock_docs.account_id, accountId), isId ? eq(ban_hang_stock_docs.id, idOrCode) : eq(ban_hang_stock_docs.code, idOrCode.toUpperCase())));
  if (!d) throw new BhError(404, "khong_thay_phieu", `Không tìm thấy phiếu ${idOrCode}.`);
  return d;
}

/** Nhận hàng cho phiếu đặt hàng: ghi số vỡ/lỗi từng SKU (mặc định 0), cộng tồn, cập nhật giá vốn. */
export async function receiveDoc(db: Db, accountId: string, idOrCode: string, defects: { sku: string; qty_defect: number }[] = [], now = new Date()) {
  const d = await getDoc(db, accountId, idOrCode);
  if (d.status !== "cho_hang") throw new BhError(400, "da_nhan", `Phiếu ${d.code} không ở trạng thái chờ hàng.`);
  const moves = await db.select().from(ban_hang_stock_moves).where(eq(ban_hang_stock_moves.doc_id, d.id));
  const def = new Map(defects.map((x) => [x.sku, x.qty_defect]));
  const prods = await loadProds(db, accountId, moves.map((m) => m.sku));
  const rows = plan("nhap", moves.map((m) => ({ sku: m.sku, qty: m.qty_ordered, unit_cost_vnd: m.unit_cost_vnd, qty_defect: def.get(m.sku) ?? 0 })), prods, true);
  for (const r of rows) {
    await db
      .update(ban_hang_stock_moves)
      .set({ qty: r.qty, qty_defect: r.qty_defect })
      .where(and(eq(ban_hang_stock_moves.doc_id, d.id), eq(ban_hang_stock_moves.sku, r.sku)));
  }
  await db.update(ban_hang_stock_docs).set({ status: "da_nhan", posted_at: now, applied: rows.map((r) => r.applied) }).where(eq(ban_hang_stock_docs.id, d.id));
  await applyStock(db, accountId, rows.map((r) => r.applied), "after");
  return { id: d.id, code: d.code, changes: rows.map((r) => ({ ...r.applied, name: prods.get(r.sku)!.name, qty: r.qty, qty_defect: r.qty_defect, qty_ordered: r.qty_ordered })) };
}

/** Hủy / hoàn tác phiếu: phiếu đã vào sổ thì trả tồn kho + giá vốn về như trước (nếu sau đó tồn đã đổi thì trừ theo chênh lệch). */
export async function cancelDoc(db: Db, accountId: string, idOrCode: string) {
  const d = await getDoc(db, accountId, idOrCode);
  if (d.status === "da_huy") return { id: d.id, code: d.code, already: true };
  if (d.applied?.length) {
    const prods = await loadProds(db, accountId, d.applied.map((a) => a.sku));
    const back = d.applied.map((a) => {
      const now = prods.get(a.sku)?.stock ?? a.stock_after;
      // Tồn đã đổi sau phiếu (bán thêm, nhập thêm) → giữ phần đổi đó, chỉ gỡ phần của phiếu này.
      return { ...a, stock_before: now === a.stock_after ? a.stock_before : now - (a.stock_after - a.stock_before) };
    });
    await applyStock(db, accountId, back, "before");
  }
  await db.update(ban_hang_stock_docs).set({ status: "da_huy" }).where(eq(ban_hang_stock_docs.id, d.id));
  return { id: d.id, code: d.code, already: false };
}

/** Danh sách phiếu gần nhất kèm dòng, tên sản phẩm, tên nhà cung cấp. */
export async function listDocs(db: Db, accountId: string, opts: { limit?: number; sku?: string } = {}) {
  const docs = await db
    .select({ d: ban_hang_stock_docs, supplier: ban_hang_suppliers.name })
    .from(ban_hang_stock_docs)
    .leftJoin(ban_hang_suppliers, eq(ban_hang_suppliers.id, ban_hang_stock_docs.supplier_id))
    .where(eq(ban_hang_stock_docs.account_id, accountId))
    .orderBy(desc(ban_hang_stock_docs.created_at))
    .limit(opts.limit ?? 60);
  const ids = docs.map((x) => x.d.id);
  const moves = ids.length ? await db.select().from(ban_hang_stock_moves).where(inArray(ban_hang_stock_moves.doc_id, ids)) : [];
  const names = new Map((await db.select({ sku: ban_hang_products.sku, name: ban_hang_products.name }).from(ban_hang_products).where(eq(ban_hang_products.account_id, accountId))).map((p) => [p.sku, p.name]));
  const items = docs.map(({ d, supplier }) => ({
    id: d.id,
    code: d.code,
    kind: d.kind as (typeof DOC_KINDS)[number],
    kind_label: KIND_LABEL[d.kind as keyof typeof KIND_LABEL] ?? d.kind,
    status: d.status,
    status_label: STATUS_LABEL[d.status] ?? d.status,
    supplier,
    supplier_id: d.supplier_id,
    reason: d.reason,
    reason_label: d.kind === "xuat" ? (XUAT_REASONS[d.reason as keyof typeof XUAT_REASONS] ?? d.reason) : null,
    note: d.note,
    total_vnd: d.total_vnd,
    source: d.source,
    created_at: d.created_at,
    ordered_at: d.ordered_at,
    expected_at: d.expected_at,
    posted_at: d.posted_at,
    lines: moves.filter((m) => m.doc_id === d.id).map((m) => ({ sku: m.sku, name: names.get(m.sku) ?? m.sku, qty: m.qty, qty_ordered: m.qty_ordered, qty_defect: m.qty_defect, unit_cost_vnd: m.unit_cost_vnd })),
  }));
  return opts.sku ? items.filter((x) => x.lines.some((l) => l.sku === opts.sku)) : items;
}

/**
 * Thẻ kho một SKU trong N ngày: phiếu nhập/xuất/kiểm kê + bán trên sàn (gộp theo ngày, từ đơn đã nhập),
 * tồn sau mỗi dòng tính ngược từ tồn hiện tại.
 */
export async function stockCard(db: Db, accountId: string, sku: string, days = 60, now = new Date()) {
  const [p] = await db.select().from(ban_hang_products).where(and(eq(ban_hang_products.account_id, accountId), eq(ban_hang_products.sku, sku)));
  if (!p) throw new BhError(404, "khong_thay_san_pham", `Không có sản phẩm mã ${sku}.`);
  const from = new Date(now.getTime() - days * DAY);
  const moves = await db
    .select({ qty: ban_hang_stock_moves.qty, ordered: ban_hang_stock_moves.qty_ordered, defect: ban_hang_stock_moves.qty_defect, unit: ban_hang_stock_moves.unit_cost_vnd, code: ban_hang_stock_docs.code, kind: ban_hang_stock_docs.kind, reason: ban_hang_stock_docs.reason, status: ban_hang_stock_docs.status, at: ban_hang_stock_docs.posted_at, supplier: ban_hang_suppliers.name })
    .from(ban_hang_stock_moves)
    .innerJoin(ban_hang_stock_docs, eq(ban_hang_stock_docs.id, ban_hang_stock_moves.doc_id))
    .leftJoin(ban_hang_suppliers, eq(ban_hang_suppliers.id, ban_hang_stock_docs.supplier_id))
    .where(and(eq(ban_hang_stock_moves.account_id, accountId), eq(ban_hang_stock_moves.sku, sku), gte(ban_hang_stock_docs.posted_at, from), inArray(ban_hang_stock_docs.status, ["da_nhan", "da_xuat", "da_kiem"])));
  const sales = await db
    .select({ day: sql<string>`to_char(${ban_hang_orders.placed_at} at time zone 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD')`, qty: sql<number>`sum(${ban_hang_orders.quantity})::int` })
    .from(ban_hang_orders)
    .where(and(eq(ban_hang_orders.account_id, accountId), eq(ban_hang_orders.sku, sku), gte(ban_hang_orders.placed_at, from), inArray(ban_hang_orders.status, ["hoan_thanh", "dang_xu_ly"])))
    .groupBy(sql`1`);
  type Entry = { at: string; label: string; ref: string | null; in: number; out: number; note: string | null; balance?: number };
  const entries: Entry[] = [
    ...moves.map((m) => ({
      at: (m.at ?? now).toISOString(),
      label: m.kind === "nhap" ? `Nhập hàng${m.supplier ? ` – ${m.supplier}` : ""}` : m.kind === "xuat" ? `Xuất – ${XUAT_REASONS[m.reason as keyof typeof XUAT_REASONS] ?? "khác"}` : "Kiểm kê",
      ref: m.code,
      in: Math.max(0, m.qty),
      out: Math.max(0, -m.qty),
      note: m.kind === "nhap" && m.defect ? `đặt ${m.ordered}, vỡ ${m.defect}${m.unit ? ` · ${Math.round(m.unit).toLocaleString("vi-VN")}đ/món` : ""}` : m.kind === "nhap" && m.unit ? `${Math.round(m.unit).toLocaleString("vi-VN")}đ/món` : null,
    })),
    ...sales.map((s) => ({ at: new Date(`${s.day}T20:00:00+07:00`).toISOString(), label: "Bán trên sàn", ref: null, in: 0, out: Number(s.qty), note: null })),
  ].sort((a, b) => a.at.localeCompare(b.at));
  // Tồn hiện tại là mốc cuối → đi ngược để có tồn sau từng dòng.
  let bal = p.stock ?? 0;
  for (let i = entries.length - 1; i >= 0; i--) {
    entries[i].balance = bal;
    bal = bal - entries[i].in + entries[i].out;
  }
  return { sku, name: p.name, stock: p.stock ?? 0, cost_vnd: p.cost_vnd, opening: bal, days, entries: entries as Required<Entry>[] };
}
