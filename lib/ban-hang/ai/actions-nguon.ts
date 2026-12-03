import { z } from "zod";
import { compareSources, loadSourcing, QuoteInput, supplierStats, addQuote, upsertSupplier, type SourcingData } from "../sourcing";
import { cancelDoc, createDoc, listDocs, receiveDoc, stockCard, XUAT_REASONS } from "../warehouse";
import { findProduct, norm, tool, type Tool, type ToolCtx } from "./tools";

// Công cụ của Trợ lý AI cho KHO XUẤT NHẬP và NGUỒN HÀNG. Code tính hết (sourcing.ts so sánh nhà cung cấp, warehouse.ts
// ghi phiếu + giá vốn bình quân); trợ lý chỉ gọi và giải thích. Mọi phiếu trợ lý lập có source "tro_ly" và nút hoàn tác.

function need(ctx: ToolCtx) {
  if (!ctx.db || !ctx.accountId) throw new Error("Công cụ này cần cơ sở dữ liệu của shop.");
  return { db: ctx.db, accountId: ctx.accountId };
}
const money = (n: number | null | undefined) => (n == null ? "—" : `${Math.round(n).toLocaleString("vi-VN")}đ`);
const dayVi = (d: Date | string | null | undefined) => (d ? new Date(d).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit" }) : "—");

function findSupplier(src: SourcingData, q: string) {
  const n = norm(q);
  if (!n) return undefined;
  return src.suppliers.find((s) => norm(s.name) === n) ?? src.suppliers.find((s) => norm(s.name).includes(n) || n.includes(norm(s.name)));
}

/** Đổi danh sách {san_pham, so_luong} của model thành SKU thật; trả lỗi rõ ràng nếu có món không tìm thấy. */
function resolveLines<T extends { san_pham: string }>(ctx: ToolCtx, lines: T[]) {
  const out: (T & { sku: string; name: string })[] = [];
  for (const l of lines) {
    const p = findProduct(ctx.data.products, l.san_pham);
    if (!p) return { error: `Không tìm thấy sản phẩm "${l.san_pham}".`, products: ctx.data.products.slice(0, 40).map((x) => ({ sku: x.sku, name: x.name })) };
    out.push({ ...l, sku: p.sku, name: p.name });
  }
  return { lines: out };
}

const MonInput = z.object({ san_pham: z.string().trim().min(1).max(120), so_luong: z.number().int().min(0).max(1_000_000) });
const MON_DECL = { type: "array", items: { type: "object", properties: { san_pham: { type: "string", description: "SKU hoặc tên" }, so_luong: { type: "integer" } }, required: ["san_pham", "so_luong"] } };

export const NGUON_ACTIONS: Record<string, Tool> = {
  so_sanh_nguon_hang: tool({
    decl: {
      name: "so_sanh_nguon_hang",
      description:
        "So sánh các nhà cung cấp cho từng sản phẩm cần nhập (hoặc một sản phẩm chỉ định, với số lượng định nhập): giá nhập + ship, tỉ lệ vỡ báo giá vs THỰC TẾ từ các lần nhận hàng, thời gian giao hứa vs thực tế, số lượng tối thiểu, GIÁ THỰC MỖI MÓN BÁN ĐƯỢC, tiền lãi mất nếu giao chậm hơn số ngày tồn còn đủ bán, nơi đang lấy vs nơi tốt nhất, tiết kiệm mỗi tháng, đề xuất CHIA ĐƠN (phần gấp lấy nơi giao nhanh) và kế hoạch nhập gộp theo nhà cung cấp. Dùng cho: nên nhập hàng ở đâu, so sánh giá nguồn hàng, nhà cung cấp nào rẻ hơn, có nên đổi nơi lấy hàng.",
      parameters: { type: "object", properties: { san_pham: { type: "string", description: "SKU/tên; bỏ trống = mọi món cần nhập" }, so_luong: { type: "integer", description: "Số món định nhập (chỉ khi có san_pham)" } } },
    },
    schema: z.object({ san_pham: z.string().trim().max(120).optional(), so_luong: z.number().int().min(1).max(100_000).optional() }),
    label: (a) => (a.san_pham ? `So sánh nguồn hàng: ${a.san_pham}` : "So sánh nguồn hàng các món cần nhập"),
    run: async (a, ctx) => {
      const { db, accountId } = need(ctx);
      const src = await loadSourcing(db, accountId);
      if (!src.suppliers.length) return { error: "Shop chưa có nhà cung cấp / báo giá nào. Thêm ở tab Kho & nguồn hàng → Nhà cung cấp & so sánh giá, hoặc nói cho mình báo giá để ghi_bao_gia." };
      const p = a.san_pham ? findProduct(ctx.data.products, a.san_pham) : undefined;
      if (a.san_pham && !p) return { error: `Không tìm thấy sản phẩm "${a.san_pham}".`, products: ctx.data.products.slice(0, 40).map((x) => ({ sku: x.sku, name: x.name })) };
      const r = compareSources(ctx.data, src, { sku: p?.sku, qty: a.so_luong });
      if (p && !r.products.length) return { error: `Chưa có báo giá nào cho ${p.name}.`, suppliers: src.suppliers.map((s) => s.name) };
      ctx.cards.push({
        type: "nguon_hang",
        title: p ? `Nguồn hàng – ${p.name}` : `So sánh nguồn hàng · ${r.products.length} món cần nhập`,
        data: {
          total_monthly_saving_vnd: r.total_monthly_saving_vnd,
          products: r.products.slice(0, 10).map((x) => ({
            sku: x.sku,
            name: x.name,
            stock: x.stock,
            days_of_cover: x.days_of_cover,
            need_qty: x.need_qty,
            current: x.current_supplier,
            best: x.best_supplier,
            monthly_saving_vnd: x.monthly_saving_vnd,
            split: x.split ? `Gấp ${x.split.urgent.qty} món ở ${x.split.urgent.supplier}, còn ${x.split.main.qty} món ở ${x.split.main.supplier}` : null,
            options: x.options.slice(0, 4).map((o) => ({ supplier: o.supplier, per_good_vnd: o.cost_per_good_unit_vnd, effective_vnd: o.effective_per_unit_vnd, defect_pct: o.defect_pct_used, defect_actual: o.defect_pct_actual != null, lead_days: o.lead_days_actual ?? o.lead_days_quoted, stockout_vnd: o.stockout_cost_vnd })),
          })),
          plan: r.plan.map((x) => ({ supplier: x.supplier, items: x.lines.length, units: x.lines.reduce((s, l) => s + l.qty, 0), cash_vnd: x.cash_vnd })),
        },
      });
      return {
        method: r.method,
        total_monthly_saving_vnd: r.total_monthly_saving_vnd,
        products: r.products.slice(0, 10).map((x) => ({
          sku: x.sku,
          name: x.name,
          stock: x.stock,
          ban_moi_ngay: x.velocity_per_day,
          du_ban_ngay: x.days_of_cover,
          can_nhap: x.need_qty,
          gia_ban: x.price_vnd,
          dang_lay_o: x.current_supplier,
          tot_nhat: x.best_supplier,
          tiet_kiem_moi_thang_vnd: x.monthly_saving_vnd,
          dang_cho_ve: x.pending_orders.map((o) => ({ ma: o.code, so_luong: o.qty, ncc: o.supplier, hen: dayVi(o.expected_at) })),
          chia_don: x.split,
          lua_chon: x.options.map((o) => ({
            ncc: o.supplier,
            gia_nhap: o.unit_cost_vnd,
            ship_moi_mon: o.ship_per_unit_vnd,
            vo_bao_gia_pct: o.defect_pct_quoted,
            vo_thuc_te_pct: o.defect_pct_actual,
            giao_hua_ngay: o.lead_days_quoted,
            giao_thuc_te_ngay: o.lead_days_actual,
            dung_hen_pct: o.on_time_pct,
            toi_thieu: o.moq,
            gia_moi_mon_ban_duoc: o.cost_per_good_unit_vnd,
            so_dat: o.order_qty,
            von_dat: o.cash_vnd,
            ngay_dut_hang: o.stockout_days,
            lai_mat_do_dut_hang_vnd: o.stockout_cost_vnd,
            von_chon_do_dat_du_vnd: o.moq_holding_cost_vnd,
            gia_thuc_moi_mon: o.effective_per_unit_vnd,
            gia_doi_pct: o.price_change_pct,
          })),
        })),
        ke_hoach_nhap: r.plan,
      };
    },
  }),

  danh_sach_nha_cung_cap: tool({
    decl: {
      name: "danh_sach_nha_cung_cap",
      description: "Danh sách nhà cung cấp của shop với chỉ số THỰC TẾ từ lịch sử nhận hàng: số lần nhập, tỉ lệ vỡ, thời gian giao trung bình, % đúng hẹn, số mặt hàng có báo giá. Dùng cho: nhà cung cấp nào uy tín, hay giao trễ, hàng vỡ nhiều.",
      parameters: { type: "object", properties: {} },
    },
    schema: z.object({}),
    label: () => "Xem nhà cung cấp",
    run: async (_a, ctx) => {
      const { db, accountId } = need(ctx);
      const src = await loadSourcing(db, accountId);
      return { suppliers: supplierStats(src).map((s) => ({ name: s.name, region: s.region, note: s.note, products: s.products, deliveries: s.deliveries, ordered_units: s.ordered_units, defect_pct: s.defect_pct, avg_lead_days: s.avg_lead_days, on_time_pct: s.on_time_pct })) };
    },
  }),

  xem_phieu_kho: tool({
    decl: {
      name: "xem_phieu_kho",
      description: "Xem các phiếu kho gần đây (nhập/xuất/kiểm kê) hoặc chỉ các đơn đặt hàng đang chờ về. Dùng để lấy mã phiếu trước khi nhận hàng / hủy, hoặc trả lời 'đơn nào chưa về', 'tuần này nhập gì'.",
      parameters: { type: "object", properties: { chi_cho_hang: { type: "boolean", description: "Chỉ đơn đặt đang chờ về" }, san_pham: { type: "string", description: "Lọc một sản phẩm" } } },
    },
    schema: z.object({ chi_cho_hang: z.boolean().optional(), san_pham: z.string().trim().max(120).optional() }),
    label: (a) => (a.chi_cho_hang ? "Xem đơn đặt hàng đang chờ về" : "Xem phiếu kho gần đây"),
    run: async (a, ctx) => {
      const { db, accountId } = need(ctx);
      const p = a.san_pham ? findProduct(ctx.data.products, a.san_pham) : undefined;
      let docs = await listDocs(db, accountId, { limit: 60, sku: p?.sku });
      if (a.chi_cho_hang) docs = docs.filter((d) => d.status === "cho_hang");
      return {
        docs: docs.slice(0, 15).map((d) => ({
          ma: d.code,
          loai: d.kind_label,
          trang_thai: d.status_label,
          ncc: d.supplier,
          ly_do: d.reason_label,
          ngay: dayVi(d.posted_at ?? d.created_at),
          hen_ve: d.status === "cho_hang" ? dayVi(d.expected_at) : undefined,
          tong_tien: d.total_vnd,
          mon: d.lines.map((l) => ({ sku: l.sku, ten: l.name, dat: l.qty_ordered || undefined, vo: l.qty_defect || undefined, thay_doi_ton: l.qty })),
        })),
      };
    },
  }),

  xem_the_kho: tool({
    decl: {
      name: "xem_the_kho",
      description: "Thẻ kho một sản phẩm: tồn đầu kỳ, từng lần nhập (nhà cung cấp, số vỡ, giá), xuất (hỏng, mẫu tặng…), bán trên sàn theo ngày và tồn sau mỗi lần. Dùng khi tồn kho lệch, hỏi lịch sử nhập xuất của một món.",
      parameters: { type: "object", properties: { san_pham: { type: "string" }, days: { type: "integer", description: "Số ngày (mặc định 60)" } }, required: ["san_pham"] },
    },
    schema: z.object({ san_pham: z.string().trim().min(1).max(120), days: z.number().int().min(7).max(90).optional() }),
    label: (a) => `Xem thẻ kho ${a.san_pham}`,
    run: async (a, ctx) => {
      const { db, accountId } = need(ctx);
      const p = findProduct(ctx.data.products, a.san_pham);
      if (!p) return { error: `Không tìm thấy sản phẩm "${a.san_pham}".` };
      const c = await stockCard(db, accountId, p.sku, a.days ?? 60);
      const moves = c.entries.filter((e) => e.ref);
      const sold = c.entries.filter((e) => !e.ref).reduce((s, e) => s + e.out, 0);
      return { sku: c.sku, name: c.name, ton_dau_ky: c.opening, ton_hien_tai: c.stock, gia_von: c.cost_vnd, ban_tren_san: sold, so_ngay: c.days, phieu: moves.slice(-15).map((e) => ({ ngay: dayVi(e.at), dien_giai: e.label, ma: e.ref, nhap: e.in || undefined, xuat: e.out || undefined, ton_sau: e.balance, ghi_chu: e.note ?? undefined })) };
    },
  }),

  lap_don_dat_hang: tool({
    action: true,
    decl: {
      name: "lap_don_dat_hang",
      description:
        "Lập đơn đặt hàng (phiếu nhập CHỜ HÀNG VỀ – chưa cộng tồn) gửi nhà cung cấp. theo_de_xuat=true: lập đơn cho từng nhà cung cấp theo kế hoạch của so_sanh_nguon_hang (có chia đơn). Hoặc chỉ định nha_cung_cap + mon. Giá nhập mặc định = báo giá hiện hành. Có hoàn tác. Khi hàng về dùng nhan_hang.",
      parameters: {
        type: "object",
        properties: {
          theo_de_xuat: { type: "boolean" },
          nha_cung_cap: { type: "string", description: "Tên nhà cung cấp" },
          mon: { type: "array", items: { type: "object", properties: { san_pham: { type: "string" }, so_luong: { type: "integer" }, gia: { type: "integer", description: "Giá nhập mỗi món nếu khác báo giá" } }, required: ["san_pham", "so_luong"] } },
          ghi_chu: { type: "string" },
        },
      },
    },
    schema: z.object({
      theo_de_xuat: z.boolean().optional(),
      nha_cung_cap: z.string().trim().max(120).optional(),
      mon: z.array(z.object({ san_pham: z.string().trim().min(1).max(120), so_luong: z.number().int().min(1).max(1_000_000), gia: z.number().int().min(0).max(10_000_000_000).optional() })).max(50).optional(),
      ghi_chu: z.string().trim().max(300).optional(),
    }),
    label: (a) => (a.theo_de_xuat ? "Lập đơn đặt hàng theo đề xuất" : `Lập đơn đặt hàng${a.nha_cung_cap ? ` – ${a.nha_cung_cap}` : ""}`),
    run: async (a, ctx) => {
      const { db, accountId } = need(ctx);
      const src = await loadSourcing(db, accountId);
      const r = compareSources(ctx.data, src);
      const latest = (supplier_id: string, sku: string) => src.quotes.find((q) => q.supplier_id === supplier_id && q.sku === sku);
      type Order = { supplier_id: string; supplier: string; lead: number; lines: { sku: string; name: string; qty: number; unit: number | null }[] };
      const orders: Order[] = [];
      if (a.theo_de_xuat || !a.mon?.length) {
        if (!r.plan.length) return { error: "Hiện chưa món nào cần nhập theo dự báo (hoặc chưa có báo giá) nên không có gì để đặt." };
        for (const pl of r.plan) {
          const leads = pl.lines.map((l) => latest(pl.supplier_id, l.sku)?.lead_days ?? 7);
          orders.push({ supplier_id: pl.supplier_id, supplier: pl.supplier, lead: Math.max(...leads), lines: pl.lines.map((l) => ({ sku: l.sku, name: l.name, qty: l.qty, unit: l.unit_cost_vnd })) });
        }
      } else {
        const s = a.nha_cung_cap ? findSupplier(src, a.nha_cung_cap) : undefined;
        if (a.nha_cung_cap && !s) return { error: `Không tìm thấy nhà cung cấp "${a.nha_cung_cap}".`, suppliers: src.suppliers.map((x) => x.name) };
        const res = resolveLines(ctx, a.mon);
        if ("error" in res) return res;
        const lines = res.lines.map((l) => ({ sku: l.sku, name: l.name, qty: l.so_luong, unit: l.gia ?? (s ? latest(s.id, l.sku)?.unit_cost_vnd : undefined) ?? ctx.data.products.find((p) => p.sku === l.sku)?.cost_vnd ?? null }));
        const leads = s ? lines.map((l) => latest(s.id, l.sku)?.lead_days ?? 7) : [7];
        orders.push({ supplier_id: s?.id ?? "", supplier: s?.name ?? "chưa ghi nhà cung cấp", lead: Math.max(...leads), lines });
      }
      const made = [];
      for (const o of orders) {
        const doc = await createDoc(db, accountId, { kind: "nhap", pending: true, supplier_id: o.supplier_id || null, lead_days: o.lead, note: a.ghi_chu ?? "Trợ lý lập theo so sánh nguồn hàng", lines: o.lines.map((l) => ({ sku: l.sku, qty: l.qty, unit_cost_vnd: l.unit })) }, { source: "tro_ly" });
        made.push({ ...o, code: doc.code, total: doc.total_vnd });
      }
      ctx.changed = true;
      const now = Date.now();
      ctx.cards.push({
        type: "thay_doi",
        title: `Đã lập ${made.length} đơn đặt hàng · ${money(made.reduce((s, m) => s + m.total, 0))}`,
        data: {
          rows: made.flatMap((m) => m.lines.map((l) => ({ label: `${l.name} – ${m.supplier}`, before: `tồn ${ctx.data.products.find((p) => p.sku === l.sku)?.stock ?? 0}`, after: `đặt ${l.qty} × ${money(l.unit)} (${m.code}, hẹn về ${dayVi(new Date(now + m.lead * 86_400_000))})` }))),
          undo: made.map((m) => ({ method: "POST" as const, path: "/kho/huy", body: { doc: m.code } })),
          note: "Đơn ở trạng thái “Chờ hàng về” trong Kho & nguồn hàng → Phiếu nhập/xuất. Hàng về bấm “Nhận hàng” (ghi số vỡ) hoặc bảo trợ lý “nhận hàng đơn …”.",
        },
      });
      return { created: made.map((m) => ({ ma: m.code, ncc: m.supplier, hen_ve_sau_ngay: m.lead, tong_tien: m.total, mon: m.lines.map((l) => ({ sku: l.sku, so_luong: l.qty, gia: l.unit })) })) };
    },
  }),

  nhan_hang: tool({
    action: true,
    decl: {
      name: "nhan_hang",
      description: "Nhận hàng cho một đơn đặt đang chờ về: ghi số vỡ/lỗi từng món (không vào kho), cộng tồn, tính lại giá vốn bình quân. Không nhớ mã → gọi xem_phieu_kho(chi_cho_hang) trước. Có hoàn tác.",
      parameters: { type: "object", properties: { ma_phieu: { type: "string", description: "Mã phiếu, vd PN-2612-004" }, vo: MON_DECL }, required: ["ma_phieu"] },
    },
    schema: z.object({ ma_phieu: z.string().trim().min(3).max(60), vo: z.array(MonInput).max(50).optional() }),
    label: (a) => `Nhận hàng ${a.ma_phieu.toUpperCase()}`,
    run: async (a, ctx) => {
      const { db, accountId } = need(ctx);
      const res = resolveLines(ctx, a.vo ?? []);
      if ("error" in res) return res;
      const r = await receiveDoc(db, accountId, a.ma_phieu, res.lines.map((l) => ({ sku: l.sku, qty_defect: l.so_luong })));
      ctx.changed = true;
      await ctx.reload?.();
      ctx.cards.push({
        type: "thay_doi",
        title: `Đã nhận hàng ${r.code}`,
        data: {
          rows: r.changes.map((c) => ({ label: `${c.name}${c.qty_defect ? ` (vỡ ${c.qty_defect}/${c.qty_ordered})` : ""}`, before: `tồn ${c.stock_before} · vốn ${money(c.cost_before)}`, after: `tồn ${c.stock_after} · vốn ${money(c.cost_after)}` })),
          undo: [{ method: "POST", path: "/kho/huy", body: { doc: r.code } }],
        },
      });
      return { ma: r.code, mon: r.changes.map((c) => ({ sku: c.sku, ten: c.name, dat: c.qty_ordered, vo: c.qty_defect, vao_kho: c.qty, ton_truoc: c.stock_before, ton_sau: c.stock_after, gia_von_truoc: c.cost_before, gia_von_sau: c.cost_after })) };
    },
  }),

  xuat_kho: tool({
    action: true,
    decl: {
      name: "xuat_kho",
      description: `Lập phiếu xuất kho (trừ tồn) cho hàng không bán qua sàn: ly_do một trong ${Object.keys(XUAT_REASONS).join(" | ")} (${Object.values(XUAT_REASONS).join(", ")}). Có hoàn tác.`,
      parameters: { type: "object", properties: { ly_do: { type: "string", enum: Object.keys(XUAT_REASONS) }, mon: MON_DECL, ghi_chu: { type: "string" } }, required: ["ly_do", "mon"] },
    },
    schema: z.object({ ly_do: z.enum(Object.keys(XUAT_REASONS) as [keyof typeof XUAT_REASONS, ...(keyof typeof XUAT_REASONS)[]]), mon: z.array(MonInput).min(1).max(50), ghi_chu: z.string().trim().max(300).optional() }),
    label: (a) => `Xuất kho – ${XUAT_REASONS[a.ly_do]}`,
    run: async (a, ctx) => {
      const { db, accountId } = need(ctx);
      const res = resolveLines(ctx, a.mon);
      if ("error" in res) return res;
      const r = await createDoc(db, accountId, { kind: "xuat", reason: a.ly_do, note: a.ghi_chu ?? null, lines: res.lines.map((l) => ({ sku: l.sku, qty: l.so_luong })) }, { source: "tro_ly" });
      ctx.changed = true;
      await ctx.reload?.();
      ctx.cards.push({ type: "thay_doi", title: `Đã xuất kho ${r.code} – ${XUAT_REASONS[a.ly_do]}`, data: { rows: r.changes.map((c) => ({ label: c.name, before: `tồn ${c.stock_before}`, after: `tồn ${c.stock_after}` })), undo: [{ method: "POST", path: "/kho/huy", body: { doc: r.code } }] } });
      return { ma: r.code, gia_tri_von: r.total_vnd, mon: r.changes.map((c) => ({ sku: c.sku, ton_truoc: c.stock_before, ton_sau: c.stock_after })) };
    },
  }),

  kiem_ke: tool({
    action: true,
    decl: {
      name: "kiem_ke",
      description: "Chốt kiểm kê: đặt tồn kho đúng bằng số đếm thực tế của từng món (ghi phiếu KK, chênh lệch hiện trên thẻ kho). so_luong = số ĐẾM ĐƯỢC. Có hoàn tác.",
      parameters: { type: "object", properties: { mon: MON_DECL, ghi_chu: { type: "string" } }, required: ["mon"] },
    },
    schema: z.object({ mon: z.array(MonInput).min(1).max(100), ghi_chu: z.string().trim().max(300).optional() }),
    label: (a) => `Kiểm kê ${a.mon.length} sản phẩm`,
    run: async (a, ctx) => {
      const { db, accountId } = need(ctx);
      const res = resolveLines(ctx, a.mon);
      if ("error" in res) return res;
      const r = await createDoc(db, accountId, { kind: "kiem_ke", note: a.ghi_chu ?? null, lines: res.lines.map((l) => ({ sku: l.sku, qty: l.so_luong })) }, { source: "tro_ly" });
      ctx.changed = true;
      await ctx.reload?.();
      ctx.cards.push({ type: "thay_doi", title: `Đã kiểm kê ${r.code}`, data: { rows: r.changes.map((c) => ({ label: c.name, before: `sổ ${c.stock_before}`, after: `đếm ${c.stock_after} (${c.qty >= 0 ? "+" : ""}${c.qty})` })), undo: [{ method: "POST", path: "/kho/huy", body: { doc: r.code } }] } });
      return { ma: r.code, chenh_lech: r.changes.map((c) => ({ sku: c.sku, so_sach: c.stock_before, dem: c.stock_after, lech: c.qty, gia_tri_lech_vnd: c.qty * (c.cost_before ?? 0) })) };
    },
  }),

  huy_phieu_kho: tool({
    action: true,
    decl: { name: "huy_phieu_kho", description: "Hủy đơn đặt đang chờ hoặc hoàn tác một phiếu kho đã vào sổ (trả tồn + giá vốn như trước).", parameters: { type: "object", properties: { ma_phieu: { type: "string" } }, required: ["ma_phieu"] } },
    schema: z.object({ ma_phieu: z.string().trim().min(3).max(60) }),
    label: (a) => `Hủy phiếu ${a.ma_phieu.toUpperCase()}`,
    run: async (a, ctx) => {
      const { db, accountId } = need(ctx);
      const r = await cancelDoc(db, accountId, a.ma_phieu);
      ctx.changed = true;
      await ctx.reload?.();
      return { ma: r.code, da_huy_tu_truoc: r.already };
    },
  }),

  ghi_bao_gia: tool({
    action: true,
    decl: {
      name: "ghi_bao_gia",
      description: "Ghi báo giá mới của một nhà cung cấp cho một sản phẩm (báo giá cũ giữ làm lịch sử giá). Nhà cung cấp chưa có thì tạo mới (cần tên, nên có khu vực). Dùng khi người bán nói 'xưởng X báo giá Y'.",
      parameters: {
        type: "object",
        properties: {
          nha_cung_cap: { type: "string" },
          khu_vuc: { type: "string", description: "Chỉ khi tạo nhà cung cấp mới" },
          san_pham: { type: "string" },
          gia: { type: "integer", description: "Giá nhập mỗi món (VND)" },
          ship_moi_mon: { type: "integer" },
          toi_thieu: { type: "integer", description: "Số lượng đặt tối thiểu" },
          giao_sau_ngay: { type: "integer" },
          vo_pct: { type: "number", description: "Tỉ lệ vỡ/lỗi cam kết (%)" },
          ghi_chu: { type: "string" },
        },
        required: ["nha_cung_cap", "san_pham", "gia", "giao_sau_ngay"],
      },
    },
    schema: z.object({
      nha_cung_cap: z.string().trim().min(2).max(120),
      khu_vuc: z.string().trim().max(160).optional(),
      san_pham: z.string().trim().min(1).max(120),
      gia: z.number().int().min(1).max(10_000_000_000),
      ship_moi_mon: z.number().int().min(0).max(100_000_000).optional(),
      toi_thieu: z.number().int().min(1).max(1_000_000).optional(),
      giao_sau_ngay: z.number().int().min(0).max(180),
      vo_pct: z.number().min(0).max(60).optional(),
      ghi_chu: z.string().trim().max(300).optional(),
    }),
    label: (a) => `Ghi báo giá ${a.nha_cung_cap}`,
    run: async (a, ctx) => {
      const { db, accountId } = need(ctx);
      const p = findProduct(ctx.data.products, a.san_pham);
      if (!p) return { error: `Không tìm thấy sản phẩm "${a.san_pham}".` };
      const src = await loadSourcing(db, accountId);
      const s = findSupplier(src, a.nha_cung_cap) ?? (await upsertSupplier(db, accountId, { name: a.nha_cung_cap, region: a.khu_vuc ?? null }));
      const prev = src.quotes.find((q) => q.supplier_id === s.id && q.sku === p.sku);
      const q = QuoteInput.parse({ supplier_id: s.id, sku: p.sku, unit_cost_vnd: a.gia, ship_per_unit_vnd: a.ship_moi_mon ?? 0, moq: a.toi_thieu ?? 1, lead_days: a.giao_sau_ngay, defect_pct: a.vo_pct ?? 0, note: a.ghi_chu ?? null });
      await addQuote(db, accountId, q);
      ctx.changed = true;
      ctx.cards.push({ type: "thay_doi", title: `Đã ghi báo giá – ${s.name}`, data: { rows: [{ label: p.name, before: prev ? `${money(prev.unit_cost_vnd)} · giao ${prev.lead_days} ngày` : "chưa có báo giá", after: `${money(a.gia)} + ship ${money(q.ship_per_unit_vnd)} · tối thiểu ${q.moq} · giao ${q.lead_days} ngày · vỡ ${q.defect_pct}%` }], undo: [] } });
      return { saved: true, ncc: s.name, sku: p.sku, gia_cu: prev?.unit_cost_vnd ?? null, note: "Gọi so_sanh_nguon_hang với san_pham này để xem báo giá mới có lợi hơn không." };
    },
  }),
};
