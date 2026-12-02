import { z } from "zod";
import { channelFees, inventoryForecast, overview, productPerformance, revenueDiagnosis, type ShopData } from "../analytics";
import { CHANNELS, CHANNEL_KEYS } from "../channels";
import type { FunctionDecl } from "./gemini";

// Công cụ của Trợ lý AI người bán. Mỗi công cụ chỉ đọc dữ liệu của CHÍNH shop đang đăng nhập (ShopData đã lọc theo tài khoản)
// và trả số liệu do code tính. Model không tự tính: nó gọi công cụ rồi diễn giải. Kết quả rút gọn để tiết kiệm token.

export type Card = { type: "kenh" | "kho" | "san_pham" | "chan_doan"; title: string; data: unknown };
export type ToolCtx = { data: ShopData; cards: Card[]; used: string[] };

const days = z.number().int().min(7).max(90).optional();
const channel = z.enum(CHANNEL_KEYS).optional();
const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .trim();
const D = (description: string) => ({ type: "integer", description });
const CH = { type: "string", enum: [...CHANNEL_KEYS], description: "Lọc một sàn: shopee | tiktok | lazada | tiki | khac" };

type Tool = { decl: FunctionDecl; label: (a: any) => string; schema: z.ZodType; run: (a: any, ctx: ToolCtx) => unknown };

export const TOOLS: Record<string, Tool> = {
  tong_quan_shop: {
    decl: {
      name: "tong_quan_shop",
      description: "Tổng quan kinh doanh gộp mọi sàn trong N ngày so với N ngày trước: doanh thu, đơn, thực nhận sau phí sàn, lãi gộp, tỉ lệ hủy/trả; và bảng từng sàn (doanh thu, tỉ trọng, % thay đổi, phí, lãi). Dùng khi hỏi tình hình chung, so sánh các sàn, sàn nào bán tốt.",
      parameters: { type: "object", properties: { days: D("Số ngày của kỳ (mặc định 30)") } },
    },
    label: (a) => `Tổng quan ${a.days ?? 30} ngày, so sánh các sàn`,
    schema: z.object({ days }),
    run: (a, ctx) => {
      const o = overview(ctx.data, a.days ?? 30);
      ctx.cards.push({ type: "kenh", title: `Các sàn – ${o.days} ngày`, data: o.channels });
      const { daily, ...rest } = o;
      const peak = [...daily].sort((x, y) => y.total - x.total)[0];
      return { ...rest, peak_day: peak ? { date: peak.date, revenue_vnd: peak.total } : null };
    },
  },
  hieu_qua_san_pham: {
    decl: {
      name: "hieu_qua_san_pham",
      description: "Bảng hiệu quả sản phẩm (có thể lọc một sàn): số món bán, doanh thu, lãi gộp, biên lãi, % tăng trưởng nửa sau so với nửa đầu kỳ, tỉ lệ trả hàng, số bán theo từng sàn. Dùng cho: bán chạy, lãi nhiều/ít, sản phẩm tăng/giảm, trả hàng nhiều.",
      parameters: {
        type: "object",
        properties: {
          days: D("Số ngày (mặc định 30)"),
          channel: CH,
          sort: { type: "string", enum: ["revenue", "units", "profit", "return_rate", "growth"], description: "Sắp xếp theo" },
          limit: D("Số dòng (mặc định 8, tối đa 20)"),
        },
      },
    },
    label: (a) => `Hiệu quả sản phẩm ${a.days ?? 30} ngày${a.channel ? ` trên ${CHANNELS[a.channel as keyof typeof CHANNELS].name}` : ""}`,
    schema: z.object({ days, channel, sort: z.enum(["revenue", "units", "profit", "return_rate", "growth"]).optional(), limit: z.number().int().min(1).max(20).optional() }),
    run: (a, ctx) => {
      const r = productPerformance(ctx.data, { days: a.days ?? 30, channel: a.channel, sort: a.sort, limit: a.limit ?? 8 });
      ctx.cards.push({ type: "san_pham", title: `Sản phẩm – ${r.days} ngày${a.channel ? ` · ${CHANNELS[a.channel as keyof typeof CHANNELS].name}` : ""}`, data: r.items });
      return {
        days: r.days,
        channel: r.channel,
        total_products: r.total,
        items: r.items.map((i) => ({ sku: i.sku, name: i.name, units: i.units, revenue_vnd: i.revenue_vnd, profit_vnd: i.profit_vnd, margin_pct: i.margin_pct, growth_pct: i.growth_pct, return_rate_pct: i.return_rate_pct, stock: i.stock, by_channel: i.by_channel })),
      };
    },
  },
  du_bao_nhap_hang: {
    decl: {
      name: "du_bao_nhap_hang",
      description: "Dự báo tồn kho và nhập hàng gộp mọi sàn: tốc độ bán/ngày, số ngày còn đủ hàng, xu hướng 28 ngày, sàn bán chính, SỐ LƯỢNG CẦN NHẬP và vốn nhập. Dùng cho: sắp hết hàng, cần nhập gì/bao nhiêu, tồn nhiều, bán chậm, vốn nhập hàng.",
      parameters: {
        type: "object",
        properties: {
          horizon_days: D("Muốn đủ hàng bán trong bao nhiêu ngày (mặc định 30)"),
          lead_time_days: D("Thời gian chờ hàng về (mặc định 7)"),
          scope: { type: "string", enum: ["can_nhap", "ton_nhieu", "tat_ca"], description: "can_nhap = hết/sắp hết/nên nhập; ton_nhieu = tồn nhiều/không bán được; tat_ca" },
        },
      },
    },
    label: (a) => `Dự báo nhập hàng ${a.horizon_days ?? 30} ngày (chờ hàng ${a.lead_time_days ?? 7} ngày)`,
    schema: z.object({ horizon_days: z.number().int().min(7).max(120).optional(), lead_time_days: z.number().int().min(0).max(60).optional(), scope: z.enum(["can_nhap", "ton_nhieu", "tat_ca"]).optional() }),
    run: (a, ctx) => {
      const r = inventoryForecast(ctx.data, { horizonDays: a.horizon_days ?? 30, leadTimeDays: a.lead_time_days ?? 7 });
      const scope = a.scope ?? "can_nhap";
      const items = scope === "tat_ca" ? r.items : scope === "ton_nhieu" ? r.items.filter((i) => ["ton_nhieu", "khong_ban"].includes(i.status)) : r.items.filter((i) => ["het_hang", "sap_het", "can_nhap"].includes(i.status));
      ctx.cards.push({ type: "kho", title: scope === "ton_nhieu" ? "Tồn nhiều / bán chậm" : `Cần nhập để đủ bán ${r.horizon_days} ngày`, data: items.slice(0, 12) });
      return {
        method: r.method,
        horizon_days: r.horizon_days,
        lead_time_days: r.lead_time_days,
        totals: r.totals,
        scope,
        items: items.slice(0, 12).map((i) => ({ sku: i.sku, name: i.name, status: i.status_label, stock: i.stock, velocity_per_day: i.velocity_per_day, days_of_cover: i.days_of_cover, trend_28d_pct: i.trend_pct, main_channel: i.main_channel, reorder_qty: i.reorder_qty, reorder_cost_vnd: i.reorder_cost_vnd, stock_value_vnd: i.stock_value_vnd })),
      };
    },
  },
  phi_va_hoa_hong: {
    decl: {
      name: "phi_va_hoa_hong",
      description: "Phí sàn từng sàn trong N ngày: hoa hồng, phí thanh toán, phí dịch vụ, phí ship người bán chịu, tổng phí, % phí trên doanh thu, thực nhận, lãi gộp, và biểu phí người bán đã khai. Dùng cho: sàn nào thu phí cao, hoa hồng bao nhiêu, bán sàn nào lời hơn.",
      parameters: { type: "object", properties: { days: D("Số ngày (mặc định 30)") } },
    },
    label: (a) => `Phí và hoa hồng từng sàn ${a.days ?? 30} ngày`,
    schema: z.object({ days }),
    run: (a, ctx) => {
      const r = channelFees(ctx.data, a.days ?? 30);
      ctx.cards.push({ type: "kenh", title: `Phí sàn – ${r.days} ngày`, data: r.channels });
      return r;
    },
  },
  chan_doan_doanh_thu: {
    decl: {
      name: "chan_doan_doanh_thu",
      description: "Giải thích vì sao doanh thu thay đổi giữa N ngày gần nhất và N ngày trước: đóng góp của từng sàn, các cặp sản phẩm × sàn giảm/tăng nhiều nhất, sản phẩm trả hàng nhiều. Dùng cho: vì sao giảm/tăng, nguyên nhân, nên tập trung vào đâu.",
      parameters: { type: "object", properties: { days: D("Số ngày của mỗi kỳ (mặc định 30)") } },
    },
    label: (a) => `Chẩn đoán thay đổi doanh thu ${a.days ?? 30} ngày`,
    schema: z.object({ days }),
    run: (a, ctx) => {
      const r = revenueDiagnosis(ctx.data, a.days ?? 30);
      ctx.cards.push({ type: "chan_doan", title: `Thay đổi doanh thu – ${r.days} ngày`, data: r });
      return r;
    },
  },
  chi_tiet_san_pham: {
    decl: {
      name: "chi_tiet_san_pham",
      description: "Chi tiết MỘT sản phẩm (tìm theo SKU hoặc một phần tên): bán theo từng sàn, doanh thu, lãi, trả hàng, xu hướng, tồn kho và số cần nhập.",
      parameters: { type: "object", properties: { query: { type: "string", description: "SKU hoặc tên sản phẩm" }, days: D("Số ngày (mặc định 30)") }, required: ["query"] },
    },
    label: (a) => `Chi tiết sản phẩm “${a.query}”`,
    schema: z.object({ query: z.string().min(1).max(120), days }),
    run: (a, ctx) => {
      const q = norm(a.query);
      const p = ctx.data.products.find((x) => norm(x.sku) === q) ?? ctx.data.products.find((x) => norm(x.name).includes(q) || q.includes(norm(x.name)));
      if (!p) return { found: false, note: "Không tìm thấy sản phẩm này trong dữ liệu shop.", products: ctx.data.products.map((x) => ({ sku: x.sku, name: x.name })) };
      const perf = productPerformance(ctx.data, { days: a.days ?? 30, limit: 500 }).items.find((i) => i.sku === p.sku);
      const inv = inventoryForecast(ctx.data).items.find((i) => i.sku === p.sku);
      return { found: true, product: p, performance: perf ?? null, inventory: inv ?? null };
    },
  },
};

export const TOOL_DECLS: FunctionDecl[] = Object.values(TOOLS).map((t) => t.decl);

/** Chạy một lời gọi công cụ của model: kiểm tham số bằng Zod; lỗi trả về cho model sửa. */
export function runTool(name: string, args: unknown, ctx: ToolCtx): { ok: true; result: unknown } | { ok: false; error: string } {
  const t = TOOLS[name];
  if (!t) return { ok: false, error: `Không có công cụ ${name}` };
  const p = t.schema.safeParse(args ?? {});
  if (!p.success) return { ok: false, error: `Tham số sai: ${p.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}` };
  ctx.used.push(t.label(p.data));
  return { ok: true, result: t.run(p.data, ctx) };
}
