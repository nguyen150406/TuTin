import { z } from "zod";
import { ALLOC_CHANNELS, moveText, type AllocPlan } from "../allocation";
import { CHANNELS } from "../channels";
import { createPayment, momoConfig } from "../momo";
import { withQr } from "../momo-qr";
import { AllocSettingsInput, applyPlan, currentPlan, loadAllocSettings, saveAllocSettings } from "../stock-alloc";
import { BhError } from "../auth";
import { findProduct, tool, type Tool, type ToolCtx } from "./tools";

// Công cụ của Trợ lý AI cho phần chia tồn kho giữa các sàn và thu tiền qua MoMo. Code tính mọi con số (allocation.ts,
// momo.ts); công cụ chỉ gọi, ghi thẻ "thay_doi" có hoàn tác hoặc thẻ thanh toán MoMo.

const qtyText = (r: Record<string, number>) =>
  Object.entries(r)
    .map(([c, q]) => `${CHANNELS[c as keyof typeof CHANNELS]?.name ?? c} ${q}`)
    .join(" · ") || "chưa chia";

function need(ctx: ToolCtx) {
  if (!ctx.db || !ctx.accountId) throw new Error("Công cụ này cần cơ sở dữ liệu của shop.");
  return { db: ctx.db, accountId: ctx.accountId };
}

const brief = (plan: AllocPlan, limit: number) => ({
  channels: plan.channels.map((c) => c.name),
  method: plan.method,
  summary: plan.summary,
  items: plan.items.slice(0, limit).map((i) => ({
    sku: i.sku,
    name: i.name,
    stock: i.stock,
    reserve: i.reserve,
    can_chia_lai: i.change,
    reason: i.reason,
    moves: i.moves.map(moveText),
    channels: i.channels.map((c) => ({ san: c.name, ban_moi_ngay: c.velocity, con_tren_san: c.current, de_xuat: c.target, du_ban_ngay: c.cover_before, sau_khi_chia_du_ngay: c.cover_after, khoa: c.locked })),
  })),
});

export const KHO_ACTIONS: Record<string, Tool> = {
  xem_chia_ton_kho: tool({
    decl: {
      name: "xem_chia_ton_kho",
      description: "Xem hạn mức tồn kho từng sàn của mỗi sản phẩm: số còn mở bán trên từng sàn, tốc độ bán, đủ bán bao nhiêu ngày, đề xuất chia lại và lý do. Dùng cho: sàn nào sắp hết hàng trong khi sàn khác còn nhiều, có nên chuyển hàng giữa các sàn, tồn kho từng sàn.",
      parameters: { type: "object", properties: { chi_can_chia: { type: "boolean", description: "Chỉ các sản phẩm cần chia lại (mặc định true)" } } },
    },
    schema: z.object({ chi_can_chia: z.boolean().optional() }),
    label: () => "Xem chia tồn kho giữa các sàn",
    run: async (a, ctx) => {
      const { db, accountId } = need(ctx);
      const plan = await currentPlan(db, accountId, { data: ctx.data });
      const only = a.chi_can_chia ?? true;
      const p = only ? { ...plan, items: plan.items.filter((i) => i.change) } : plan;
      return { ...brief(p, 12), auto: plan.settings.auto };
    },
  }),

  chia_lai_ton_kho: tool({
    action: true,
    decl: {
      name: "chia_lai_ton_kho",
      description: "Chia lại hạn mức tồn kho giữa các sàn ngay bây giờ theo tốc độ bán (code tính, ghi nhật ký, có hoàn tác). Bỏ trống san_pham = mọi sản phẩm cần chia lại. Sau đó người bán tải file cập nhật tồn lên từng sàn.",
      parameters: { type: "object", properties: { san_pham: { type: "array", items: { type: "string" }, description: "SKU hoặc tên; bỏ trống = tất cả sản phẩm cần chia lại" } } },
    },
    schema: z.object({ san_pham: z.array(z.string().trim().min(1).max(120)).max(100).optional() }),
    label: (a) => (a.san_pham?.length ? `Chia lại tồn kho ${a.san_pham.length} sản phẩm` : "Chia lại tồn kho giữa các sàn"),
    run: async (a, ctx) => {
      const { db, accountId } = need(ctx);
      const skus = a.san_pham?.length ? a.san_pham.map((q) => findProduct(ctx.data.products, q)?.sku).filter((x): x is string => Boolean(x)) : undefined;
      if (a.san_pham?.length && !skus?.length) return { error: "Không tìm thấy sản phẩm nào khớp.", products: ctx.data.products.slice(0, 30).map((p) => p.sku) };
      const plan = await currentPlan(db, accountId, { data: ctx.data });
      const run = await applyPlan(db, accountId, plan, "tro_ly", { skus });
      if (!run) return { changed: false, note: "Các sàn đang đủ hàng tương đương nhau – chưa cần chia lại.", ...brief({ ...plan, items: plan.items.slice(0, 5) }, 5) };
      ctx.changed = true;
      ctx.cards.push({
        type: "thay_doi",
        title: `Đã chia lại tồn kho ${run.changes.length} sản phẩm (${run.moved_units} món)`,
        data: {
          rows: run.changes.slice(0, 20).map((c) => ({ label: `${c.name} (${c.sku})`, before: qtyText(c.before), after: qtyText(c.after) })),
          undo: [{ method: "POST", path: "/phan-bo/hoan-tac", body: { run_id: run.id } }],
          note: "Đưa số mới lên sàn: tab Tồn kho & nhập hàng → Chia tồn kho giữa các sàn → tải file cho từng sàn (hoặc điền vào file mẫu của sàn).",
        },
      });
      const chs = [...new Set(run.changes.flatMap((c) => Object.keys(c.after)))].filter((c): c is (typeof ALLOC_CHANNELS)[number] => (ALLOC_CHANNELS as readonly string[]).includes(c));
      for (const ch of chs) ctx.cards.push({ type: "tai_file", title: `Tồn kho mới trên ${CHANNELS[ch].name}`, data: { url: `/api/ban-hang/phan-bo/xuat?kenh=${ch}`, label: "Tải file Excel", note: `Mở trang quản lý người bán ${CHANNELS[ch].name} → cập nhật hàng loạt → sửa cột tồn kho theo file này.` } });
      return { changed: true, skus: run.changes.length, moved_units: run.moved_units, changes: run.changes.slice(0, 10).map((c) => ({ sku: c.sku, name: c.name, truoc: qtyText(c.before), sau: qtyText(c.after), ly_do: c.reason })) };
    },
  }),

  cai_dat_chia_ton_kho: tool({
    action: true,
    decl: {
      name: "cai_dat_chia_ton_kho",
      description: "Đổi cài đặt trợ lý chia tồn kho: bật/tắt tự chia lại, % giữ lại trong kho, tối thiểu mỗi sàn, khóa/mở khóa sản phẩm hoặc sàn (trợ lý không đụng tới phần bị khóa). Chỉ truyền trường cần đổi.",
      parameters: {
        type: "object",
        properties: {
          tu_dong: { type: "boolean" },
          giu_lai_pct: { type: "integer", description: "% tồn kho giữ lại (0–50)" },
          toi_thieu_moi_san: { type: "integer", description: "Số món tối thiểu mỗi sàn (0–50)" },
          khoa_san_pham: { type: "array", items: { type: "string" }, description: "SKU/tên cần khóa" },
          mo_khoa_san_pham: { type: "array", items: { type: "string" } },
          khoa_san: { type: "array", items: { type: "string", enum: [...ALLOC_CHANNELS] } },
          mo_khoa_san: { type: "array", items: { type: "string", enum: [...ALLOC_CHANNELS] } },
        },
      },
    },
    schema: z.object({
      tu_dong: z.boolean().optional(),
      giu_lai_pct: z.number().int().min(0).max(50).optional(),
      toi_thieu_moi_san: z.number().int().min(0).max(50).optional(),
      khoa_san_pham: z.array(z.string().trim().min(1).max(120)).max(50).optional(),
      mo_khoa_san_pham: z.array(z.string().trim().min(1).max(120)).max(50).optional(),
      khoa_san: z.array(z.enum(ALLOC_CHANNELS)).max(4).optional(),
      mo_khoa_san: z.array(z.enum(ALLOC_CHANNELS)).max(4).optional(),
    }),
    label: () => "Đổi cài đặt chia tồn kho",
    run: async (a, ctx) => {
      const { db, accountId } = need(ctx);
      const prev = await loadAllocSettings(db, accountId);
      const sku = (q: string) => findProduct(ctx.data.products, q)?.sku;
      const lockSku = new Set(prev.locked_skus);
      for (const q of a.khoa_san_pham ?? []) {
        const s = sku(q);
        if (s) lockSku.add(s);
      }
      for (const q of a.mo_khoa_san_pham ?? []) lockSku.delete(sku(q) ?? q);
      const lockCh = new Set(prev.locked_channels);
      for (const c of a.khoa_san ?? []) lockCh.add(c);
      for (const c of a.mo_khoa_san ?? []) lockCh.delete(c);
      const next = AllocSettingsInput.parse({ auto: a.tu_dong ?? prev.auto, reserve_pct: a.giu_lai_pct ?? prev.reserve_pct, min_per_channel: a.toi_thieu_moi_san ?? prev.min_per_channel, locked_skus: [...lockSku], locked_channels: [...lockCh] });
      const saved = await saveAllocSettings(db, accountId, next);
      ctx.changed = true;
      const text = (s: typeof saved) => `${s.auto ? "tự động" : "chỉ đề xuất"} · giữ ${s.reserve_pct}% · tối thiểu ${s.min_per_channel}/sàn${s.locked_skus.length ? ` · khóa ${s.locked_skus.length} SP` : ""}${s.locked_channels.length ? ` · khóa ${s.locked_channels.map((c) => CHANNELS[c].name).join(", ")}` : ""}`;
      ctx.cards.push({ type: "thay_doi", title: "Đã đổi cài đặt chia tồn kho", data: { rows: [{ label: "Trợ lý chia tồn kho", before: text(prev), after: text(saved) }], undo: [{ method: "PUT", path: "/phan-bo/cai-dat", body: prev }] } });
      return { settings: saved };
    },
  }),

  tao_thanh_toan_momo: tool({
    action: true,
    decl: {
      name: "tao_thanh_toan_momo",
      description: "Tạo mã QR / link thanh toán MoMo cho một đơn bán ngoài sàn (Facebook, Zalo, tại chỗ). Khách trả xong đơn tự vào kênh QR MoMo và trừ tồn kho. Giá mặc định là giá bán của sản phẩm trong shop.",
      parameters: {
        type: "object",
        properties: {
          mon: {
            type: "array",
            items: { type: "object", properties: { san_pham: { type: "string", description: "SKU hoặc tên" }, so_luong: { type: "integer" }, gia: { type: "integer", description: "Giá một món nếu người bán nói giá khác (VND)" } }, required: ["san_pham", "so_luong"] },
          },
          ghi_chu: { type: "string", description: "Tên khách / ghi chú ngắn" },
        },
        required: ["mon"],
      },
    },
    schema: z.object({
      mon: z.array(z.object({ san_pham: z.string().trim().min(1).max(120), so_luong: z.number().int().min(1).max(999), gia: z.number().int().min(0).max(50_000_000).optional() })).min(1).max(20),
      ghi_chu: z.string().trim().max(120).optional(),
    }),
    label: () => "Tạo thanh toán MoMo",
    run: async (a, ctx) => {
      const { db, accountId } = need(ctx);
      const cfg = momoConfig();
      if (!cfg) return { error: "Máy chủ chưa cấu hình khóa MoMo nên chưa tạo được thanh toán." };
      const items = [];
      for (const m of a.mon) {
        const p = findProduct(ctx.data.products, m.san_pham);
        if (!p) return { error: `Không tìm thấy sản phẩm "${m.san_pham}".`, products: ctx.data.products.slice(0, 30).map((x) => ({ sku: x.sku, name: x.name })) };
        items.push({ sku: p.sku, quantity: m.so_luong, unit_price_vnd: m.gia });
      }
      try {
        const p = await createPayment(db, { id: accountId, shop_name: ctx.shopName ?? "Shop" }, { items, note: a.ghi_chu }, { cfg, appUrl: ctx.appUrl ?? "http://localhost:3000" });
        ctx.cards.push({ type: "momo", title: `Thanh toán MoMo ${p.amount_vnd.toLocaleString("vi-VN")}đ`, data: { payment: await withQr(p) } });
        return { created: true, order_id: p.order_id, amount_vnd: p.amount_vnd, items: p.items, env: p.env, note: "Thẻ thanh toán (QR + link) hiện bên dưới; trạng thái tự cập nhật khi khách trả." };
      } catch (e) {
        if (e instanceof BhError) return { error: e.message };
        throw e;
      }
    },
  }),
};
