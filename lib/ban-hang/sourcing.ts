import { randomUUID } from "node:crypto";
import { and, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/lib/db";
import { ban_hang_stock_docs, ban_hang_stock_moves, ban_hang_supplier_quotes, ban_hang_suppliers } from "@/lib/db/schema";
import { inventoryForecast, type ShopData } from "./analytics";
import { BhError } from "./auth";

// So sánh nguồn hàng: với mỗi sản phẩm, mỗi nhà cung cấp có báo giá → "giá thực mỗi món bán được":
//   (giá nhập + ship) ÷ (1 − tỉ lệ vỡ)  — tỉ lệ vỡ lấy từ LỊCH SỬ NHẬN HÀNG thật nếu đủ mẫu, không thì theo báo giá;
//   + tiền mất vì hết hàng nếu nhà cung cấp giao chậm hơn số ngày tồn kho còn đủ bán (lãi mỗi món × số món không có để bán);
//   + vốn chôn khi phải đặt dư vì số lượng tối thiểu (MOQ).
// Code tính hết; trợ lý chỉ đọc kết quả và giải thích. Lead time thực tế = trung bình (ngày nhận − ngày đặt) các phiếu cũ.

const DAY = 86_400_000;
/** Chi phí vốn mỗi tháng cho hàng nằm kho (lãi vay / cơ hội), dùng để phạt đặt dư vì MOQ. */
const CAPITAL_PER_MONTH = 0.02;
/** Ít nhất bao nhiêu món đã nhận thì tin tỉ lệ vỡ thực tế hơn số trong báo giá. */
const MIN_SAMPLE = 30;

export const SupplierInput = z.object({
  name: z.string().trim().min(2, "Tên nhà cung cấp cần ít nhất 2 ký tự").max(120),
  region: z.string().trim().max(160).nullable().optional(),
  contact: z.string().trim().max(160).nullable().optional(),
  note: z.string().trim().max(500).nullable().optional(),
});
export const QuoteInput = z.object({
  supplier_id: z.string().uuid(),
  sku: z.string().trim().min(1).max(120),
  unit_cost_vnd: z.number().int().min(0).max(10_000_000_000),
  ship_per_unit_vnd: z.number().int().min(0).max(100_000_000).default(0),
  moq: z.number().int().min(1).max(1_000_000).default(1),
  lead_days: z.number().int().min(0).max(180),
  defect_pct: z.number().min(0).max(60).default(0),
  note: z.string().trim().max(300).nullable().optional(),
});

export async function upsertSupplier(db: Db, accountId: string, s: z.infer<typeof SupplierInput>) {
  const [row] = await db
    .insert(ban_hang_suppliers)
    .values({ id: randomUUID(), account_id: accountId, name: s.name, region: s.region ?? null, contact: s.contact ?? null, note: s.note ?? null })
    .onConflictDoUpdate({ target: [ban_hang_suppliers.account_id, ban_hang_suppliers.name], set: { region: s.region ?? null, contact: s.contact ?? null, note: s.note ?? null } })
    .returning();
  return row;
}

export async function addQuote(db: Db, accountId: string, q: z.infer<typeof QuoteInput>, now = new Date()) {
  const [s] = await db.select({ id: ban_hang_suppliers.id }).from(ban_hang_suppliers).where(and(eq(ban_hang_suppliers.account_id, accountId), eq(ban_hang_suppliers.id, q.supplier_id)));
  if (!s) throw new BhError(404, "khong_thay_ncc", "Không tìm thấy nhà cung cấp này.");
  const id = randomUUID();
  await db.insert(ban_hang_supplier_quotes).values({ id, account_id: accountId, ...q, note: q.note ?? null, quoted_at: now });
  return { id };
}

type Hist = { ordered: number; defect: number; leads: number[]; onTime: number; deliveries: number; lastAt: number | null; lastUnit: number | null };

/** Nhà cung cấp + báo giá + lịch sử nhận hàng của shop (đọc một lần, đưa vào compareSources). */
export async function loadSourcing(db: Db, accountId: string) {
  const [suppliers, quotes, docs] = await Promise.all([
    db.select().from(ban_hang_suppliers).where(eq(ban_hang_suppliers.account_id, accountId)),
    db.select().from(ban_hang_supplier_quotes).where(eq(ban_hang_supplier_quotes.account_id, accountId)).orderBy(desc(ban_hang_supplier_quotes.quoted_at)),
    db
      .select()
      .from(ban_hang_stock_docs)
      .where(and(eq(ban_hang_stock_docs.account_id, accountId), eq(ban_hang_stock_docs.kind, "nhap"), inArray(ban_hang_stock_docs.status, ["da_nhan", "cho_hang"]))),
  ]);
  const moves = docs.length ? await db.select().from(ban_hang_stock_moves).where(inArray(ban_hang_stock_moves.doc_id, docs.map((d) => d.id))) : [];
  return { suppliers, quotes, docs, moves };
}
export type SourcingData = Awaited<ReturnType<typeof loadSourcing>>;

function history(src: SourcingData) {
  const quoteLead = new Map<string, number>();
  for (const q of src.quotes) if (!quoteLead.has(`${q.supplier_id}|${q.sku}`)) quoteLead.set(`${q.supplier_id}|${q.sku}`, q.lead_days);
  const bySupSku = new Map<string, Hist>();
  const bySup = new Map<string, Hist>();
  const lastSupplierOf = new Map<string, { supplier_id: string; at: number }>();
  const pendingBySku = new Map<string, { code: string; supplier_id: string | null; qty: number; expected_at: Date | null }[]>();
  const empty = (): Hist => ({ ordered: 0, defect: 0, leads: [], onTime: 0, deliveries: 0, lastAt: null, lastUnit: null });
  for (const d of src.docs) {
    const lines = src.moves.filter((m) => m.doc_id === d.id);
    if (d.status === "cho_hang") {
      for (const m of lines) (pendingBySku.get(m.sku) ?? pendingBySku.set(m.sku, []).get(m.sku)!).push({ code: d.code, supplier_id: d.supplier_id, qty: m.qty_ordered, expected_at: d.expected_at });
      continue;
    }
    if (!d.supplier_id || !d.posted_at) continue;
    const lead = d.ordered_at ? Math.round((d.posted_at.getTime() - d.ordered_at.getTime()) / DAY) : null;
    const s = bySup.get(d.supplier_id) ?? bySup.set(d.supplier_id, empty()).get(d.supplier_id)!;
    if (lead != null) {
      s.leads.push(lead);
      s.deliveries++;
      const promised = lines.map((m) => quoteLead.get(`${d.supplier_id}|${m.sku}`)).find((x) => x != null);
      if (promised == null || lead <= promised + 1) s.onTime++;
    }
    for (const m of lines) {
      const k = `${d.supplier_id}|${m.sku}`;
      const h = bySupSku.get(k) ?? bySupSku.set(k, empty()).get(k)!;
      h.ordered += m.qty_ordered;
      h.defect += m.qty_defect;
      s.ordered += m.qty_ordered;
      s.defect += m.qty_defect;
      if (lead != null) h.leads.push(lead);
      const at = d.posted_at.getTime();
      if (!h.lastAt || at > h.lastAt) {
        h.lastAt = at;
        h.lastUnit = m.unit_cost_vnd;
      }
      const last = lastSupplierOf.get(m.sku);
      if (!last || at > last.at) lastSupplierOf.set(m.sku, { supplier_id: d.supplier_id, at });
    }
  }
  return { bySupSku, bySup, lastSupplierOf, pendingBySku };
}

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const r1 = (x: number) => Math.round(x * 10) / 10;

/** Bảng nhà cung cấp kèm chỉ số thực tế (tỉ lệ vỡ, giao đúng hẹn, số lần nhập). */
export function supplierStats(src: SourcingData) {
  const h = history(src);
  return src.suppliers.map((s) => {
    const x = h.bySup.get(s.id);
    const skus = new Set(src.quotes.filter((q) => q.supplier_id === s.id).map((q) => q.sku));
    return {
      id: s.id,
      name: s.name,
      region: s.region,
      contact: s.contact,
      note: s.note,
      products: skus.size,
      deliveries: x?.deliveries ?? 0,
      ordered_units: x?.ordered ?? 0,
      defect_pct: x && x.ordered ? r1((x.defect / x.ordered) * 100) : null,
      avg_lead_days: x ? (avg(x.leads) == null ? null : r1(avg(x.leads)!)) : null,
      on_time_pct: x && x.deliveries ? Math.round((x.onTime / x.deliveries) * 100) : null,
    };
  });
}

/**
 * So sánh nhà cung cấp cho các SKU (mặc định: mọi SKU cần nhập theo dự báo, hoặc một SKU / số lượng chỉ định).
 * feeRate: tỉ lệ phí sàn trung bình để tính lãi mỗi món (mất bao nhiêu khi hết hàng).
 */
export function compareSources(d: ShopData, src: SourcingData, opts: { sku?: string; qty?: number; feeRate?: number; horizonDays?: number } = {}) {
  const inv = inventoryForecast(d, { horizonDays: opts.horizonDays ?? 30 });
  const h = history(src);
  const supName = new Map(src.suppliers.map((s) => [s.id, s.name]));
  const feeRate = opts.feeRate ?? 0.15;
  const latest = new Map<string, (typeof src.quotes)[number]>();
  const prevQuote = new Map<string, (typeof src.quotes)[number]>();
  for (const q of src.quotes) {
    const k = `${q.supplier_id}|${q.sku}`;
    if (!latest.has(k)) latest.set(k, q);
    else if (!prevQuote.has(k)) prevQuote.set(k, q);
  }
  const targets = inv.items.filter((i) => (opts.sku ? i.sku === opts.sku : i.reorder_qty > 0) && [...latest.values()].some((q) => q.sku === i.sku));
  const products = targets.map((i) => {
    const need = Math.max(1, opts.sku && opts.qty ? opts.qty : i.reorder_qty || Math.ceil(i.velocity_per_day * 30));
    const price = i.price_vnd ?? 0;
    const cover = i.days_of_cover ?? (i.stock > 0 ? 999 : 0);
    const pending = (h.pendingBySku.get(i.sku) ?? []).map((p) => ({ ...p, supplier: p.supplier_id ? (supName.get(p.supplier_id) ?? null) : null }));
    const options = [...latest.values()]
      .filter((q) => q.sku === i.sku)
      .map((q) => {
        const hist = h.bySupSku.get(`${q.supplier_id}|${q.sku}`);
        const supHist = h.bySup.get(q.supplier_id);
        const actualDefect = hist && hist.ordered >= MIN_SAMPLE ? (hist.defect / hist.ordered) * 100 : null;
        const defect = Math.min(60, actualDefect ?? q.defect_pct);
        const leadActual = supHist && supHist.leads.length ? avg(supHist.leads)! : null;
        const lead = Math.max(q.lead_days, leadActual ?? q.lead_days);
        const unitIn = q.unit_cost_vnd + q.ship_per_unit_vnd;
        const perGood = unitIn / (1 - defect / 100);
        const orderQty = Math.max(q.moq, Math.ceil(need / (1 - defect / 100)));
        const good = Math.floor(orderQty * (1 - defect / 100));
        const cash = orderQty * unitIn;
        const margin = Math.max(0, price * (1 - feeRate) - perGood);
        const stockoutDays = Math.max(0, lead - cover);
        const lostUnits = Math.round(stockoutDays * i.velocity_per_day);
        const stockoutCost = lostUnits * margin;
        const extra = Math.max(0, good - need);
        const holding = i.velocity_per_day > 0 ? extra * perGood * CAPITAL_PER_MONTH * (extra / i.velocity_per_day / 30) : extra * perGood * CAPITAL_PER_MONTH * 3;
        const total = cash + stockoutCost + holding;
        const pq = prevQuote.get(`${q.supplier_id}|${q.sku}`);
        return {
          supplier_id: q.supplier_id,
          supplier: supName.get(q.supplier_id) ?? "?",
          unit_cost_vnd: q.unit_cost_vnd,
          ship_per_unit_vnd: q.ship_per_unit_vnd,
          moq: q.moq,
          lead_days_quoted: q.lead_days,
          lead_days_actual: leadActual == null ? null : r1(leadActual),
          on_time_pct: supHist && supHist.deliveries ? Math.round((supHist.onTime / supHist.deliveries) * 100) : null,
          defect_pct_quoted: q.defect_pct,
          defect_pct_actual: actualDefect == null ? null : r1(actualDefect),
          defect_pct_used: r1(defect),
          cost_per_good_unit_vnd: Math.round(perGood),
          order_qty: orderQty,
          cash_vnd: Math.round(cash),
          stockout_days: r1(stockoutDays),
          lost_sales_units: lostUnits,
          stockout_cost_vnd: Math.round(stockoutCost),
          moq_holding_cost_vnd: Math.round(holding),
          effective_per_unit_vnd: Math.round(total / need),
          price_change_pct: pq && pq.unit_cost_vnd ? r1(((q.unit_cost_vnd - pq.unit_cost_vnd) / pq.unit_cost_vnd) * 100) : null,
          quoted_at: q.quoted_at,
          note: q.note,
        };
      })
      .sort((a, b) => a.effective_per_unit_vnd - b.effective_per_unit_vnd);
    const best = options[0];
    const last = h.lastSupplierOf.get(i.sku);
    const current = last ? options.find((o) => o.supplier_id === last.supplier_id) : undefined;
    const monthlyUnits = i.velocity_per_day * 30;
    // Rẻ nhất nhưng giao chậm hơn số ngày hàng còn đủ bán → chia đơn: phần gấp từ nơi giao nhanh nhất (đủ bán tới khi hàng rẻ về), còn lại từ nơi rẻ nhất.
    let split: { urgent: { supplier: string; supplier_id: string; qty: number; lead_days: number }; main: { supplier: string; supplier_id: string; qty: number; lead_days: number }; saving_vnd: number } | null = null;
    if (best && best.stockout_days > 0) {
      const fast = [...options].sort((a, b) => (a.lead_days_actual ?? a.lead_days_quoted) - (b.lead_days_actual ?? b.lead_days_quoted))[0];
      const bestLead = best.lead_days_actual ?? best.lead_days_quoted;
      const fastLead = fast.lead_days_actual ?? fast.lead_days_quoted;
      if (fast.supplier_id !== best.supplier_id && fastLead < bestLead) {
        const urgentQty = Math.min(need, Math.max(fast.moq, Math.ceil(i.velocity_per_day * (bestLead - Math.max(cover, fastLead) + 3))));
        const mainQty = Math.max(best.moq, need - urgentQty);
        const splitCost = urgentQty * fast.cost_per_good_unit_vnd + mainQty * best.cost_per_good_unit_vnd + Math.max(0, fastLead - cover) * i.velocity_per_day * Math.max(0, price * (1 - feeRate) - fast.cost_per_good_unit_vnd);
        const allBest = best.effective_per_unit_vnd * need;
        if (splitCost < allBest) split = { urgent: { supplier: fast.supplier, supplier_id: fast.supplier_id, qty: urgentQty, lead_days: fastLead }, main: { supplier: best.supplier, supplier_id: best.supplier_id, qty: mainQty, lead_days: bestLead }, saving_vnd: Math.round(allBest - splitCost) };
      }
    }
    return {
      sku: i.sku,
      name: i.name,
      stock: i.stock,
      velocity_per_day: i.velocity_per_day,
      days_of_cover: i.days_of_cover,
      status: i.status_label,
      status_key: i.status,
      need_qty: need,
      price_vnd: price,
      pending_orders: pending,
      current_supplier: current?.supplier ?? null,
      best_supplier: best?.supplier ?? null,
      /** Tiết kiệm mỗi tháng nếu chuyển toàn bộ từ nhà cung cấp đang lấy sang nơi tốt nhất. */
      monthly_saving_vnd: current && best && current.supplier_id !== best.supplier_id ? Math.round((current.effective_per_unit_vnd - best.effective_per_unit_vnd) * monthlyUnits) : 0,
      split,
      options,
    };
  });
  // Gộp đề xuất theo nhà cung cấp: lấy bao nhiêu món, bao nhiêu tiền.
  const plan = new Map<string, { supplier_id: string; supplier: string; lines: { sku: string; name: string; qty: number; unit_cost_vnd: number }[]; cash_vnd: number }>();
  for (const p of products) {
    const picks = p.split ? [p.split.urgent, p.split.main] : p.options[0] ? [{ supplier_id: p.options[0].supplier_id, supplier: p.options[0].supplier, qty: p.options[0].order_qty }] : [];
    for (const pk of picks) {
      const o = p.options.find((x) => x.supplier_id === pk.supplier_id)!;
      const e = plan.get(pk.supplier_id) ?? plan.set(pk.supplier_id, { supplier_id: pk.supplier_id, supplier: pk.supplier, lines: [], cash_vnd: 0 }).get(pk.supplier_id)!;
      e.lines.push({ sku: p.sku, name: p.name, qty: pk.qty, unit_cost_vnd: o.unit_cost_vnd });
      e.cash_vnd += pk.qty * (o.unit_cost_vnd + o.ship_per_unit_vnd);
    }
  }
  return {
    method: "Giá thực mỗi món bán được = (giá nhập + ship) ÷ (1 − tỉ lệ vỡ; ưu tiên số vỡ thực tế khi đã nhận ≥ 30 món). Cộng tiền lãi mất khi nhà cung cấp giao chậm hơn số ngày tồn kho còn đủ bán, và vốn chôn khi phải đặt dư vì số lượng tối thiểu. Thời gian giao lấy số chậm hơn giữa báo giá và thực tế các lần trước.",
    products,
    plan: [...plan.values()].map((x) => ({ ...x, cash_vnd: Math.round(x.cash_vnd) })).sort((a, b) => b.cash_vnd - a.cash_vnd),
    total_monthly_saving_vnd: products.reduce((s, p) => s + Math.max(0, p.monthly_saving_vnd), 0),
  };
}
