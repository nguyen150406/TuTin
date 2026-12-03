import { z } from "zod";
import type { Db } from "@/lib/db";
import { channelFees, inventoryForecast, overview, productPerformance, revenueDiagnosis, type Product, type ShopData } from "../analytics";
import { CHANNELS, CHANNEL_KEYS } from "../channels";
import type { ListingDraft } from "../listing";
import type { Issue } from "../listing-rules";
import { defaultPeriod, reconcile, type Payout } from "../reconcile";
import type { MomoPaymentView } from "../momo-qr";
import type { Script } from "../video";
import type { AiProvider, FunctionDecl } from "./gemini";

// Công cụ của Trợ lý AI người bán. Công cụ ĐỌC (file này) chỉ đọc dữ liệu của CHÍNH shop đang đăng nhập và trả số liệu
// do code tính; model không tự tính mà gọi công cụ rồi diễn giải. Công cụ LÀM VIỆC (soạn/lưu niêm yết, sửa giá, video…)
// nằm ở actions.ts, dùng cùng khung khai báo này. Kết quả rút gọn để tiết kiệm token.

type ChannelRow = { channel: string; name: string; revenue_vnd: number; fees_vnd: number; fee_rate_pct: number | null; net_vnd: number; profit_vnd: number | null };
/** Một thao tác hoàn tác: client gọi lại API với giá trị cũ. */
export type Undo = { method: "POST" | "PUT" | "DELETE"; path: string; body?: unknown };
export type Card =
  | { type: "kenh"; title: string; data: ChannelRow[] }
  | { type: "kho"; title: string; data: ReturnType<typeof inventoryForecast>["items"] }
  | { type: "san_pham"; title: string; data: ReturnType<typeof productPerformance>["items"] }
  | { type: "chan_doan"; title: string; data: ReturnType<typeof revenueDiagnosis> }
  | { type: "niem_yet"; title: string; data: { draft: ListingDraft; issues: Issue[]; mode: string; image: string | null; saved: { sku: string } | null } }
  | { type: "thay_doi"; title: string; data: { rows: { label: string; before: string; after: string }[]; undo: Undo[]; saved_listing?: string; note?: string } }
  | { type: "video"; title: string; data: { script: Script; issues: Issue[]; mode: string; photos: string[]; format: "9:16" | "1:1"; file: string; sku?: string | null; product?: string } }
  | { type: "tai_file"; title: string; data: { url: string; label: string; note?: string } }
  | { type: "khieu_nai"; title: string; data: { mode: string; summary: string; disputes: { channel: string; subject: string; body: string }[] } }
  | { type: "momo"; title: string; data: { payment: MomoPaymentView } }
  | { type: "nguon_hang"; title: string; data: NguonCardData };

/** Thẻ so sánh nguồn hàng rút gọn (bảng đầy đủ ở tab Kho & nguồn hàng). */
export type NguonCardData = {
  total_monthly_saving_vnd: number;
  products: { sku: string; name: string; stock: number; days_of_cover: number | null; need_qty: number; current: string | null; best: string | null; monthly_saving_vnd: number; split: string | null; options: { supplier: string; per_good_vnd: number; effective_vnd: number; defect_pct: number; defect_actual: boolean; lead_days: number; stockout_vnd: number }[] }[];
  plan: { supplier: string; items: number; units: number; cash_vnd: number }[];
};

/** Tệp người bán gửi kèm lệnh: ảnh (base64, đã thu nhỏ ở trình duyệt) hoặc file CSV/Excel từ sàn. */
export type Attachment = { kind: "image"; name: string; mimeType: "image/jpeg" | "image/png" | "image/webp"; data: string } | { kind: "file"; name: string; content: string; encoding: "text" | "base64" };

export type ToolCtx = {
  data: ShopData;
  cards: Card[];
  /** Nhãn mọi công cụ đã chạy (đọc + làm). */
  used: string[];
  /** Nhãn các việc đã làm (thay đổi dữ liệu / tạo nội dung). */
  done?: string[];
  payouts?: Payout[];
  // ---- chỉ có khi chạy trong API (công cụ làm việc cần)
  db?: Db;
  accountId?: string;
  appUrl?: string;
  shopName?: string;
  ai?: AiProvider;
  attachments?: Attachment[];
  /** Bản nháp niêm yết đang làm dở (trong lượt này hoặc client gửi lại từ lượt trước). */
  state?: { draft?: ListingDraft; draftImage?: string | null };
  /** Có thay đổi dữ liệu shop → giao diện tải lại các tab. */
  changed?: boolean;
  /** Tải lại số liệu sau khi nhập file. */
  reload?: () => Promise<void>;
};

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

export type Tool = { decl: FunctionDecl; label: (a: unknown) => string; schema: z.ZodType; action?: boolean; run: (a: unknown, ctx: ToolCtx) => unknown };
/** Khai báo công cụ có kiểu tham số suy từ schema Zod (runTool luôn kiểm tham số bằng schema trước khi gọi). action = công cụ làm việc. */
export const tool = <S extends z.ZodType>(t: { decl: FunctionDecl; schema: S; action?: boolean; label: (a: z.infer<S>) => string; run: (a: z.infer<S>, ctx: ToolCtx) => unknown }): Tool => t as unknown as Tool;

/** Tìm sản phẩm theo SKU (đúng) hoặc một phần tên. */
export function findProduct(products: Product[], query: string): Product | undefined {
  const q = norm(query);
  if (!q) return undefined;
  return products.find((x) => norm(x.sku) === q) ?? products.find((x) => norm(x.name) === q) ?? products.find((x) => norm(x.name).includes(q) || q.includes(norm(x.name)));
}
export { norm };

export const TOOLS: Record<string, Tool> = {
  tong_quan_shop: tool({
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
  }),
  hieu_qua_san_pham: tool({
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
  }),
  du_bao_nhap_hang: tool({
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
  }),
  phi_va_hoa_hong: tool({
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
  }),
  chan_doan_doanh_thu: tool({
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
  }),
  doi_soat: tool({
    decl: {
      name: "doi_soat",
      description: "Đối soát tiền các sàn trả (file quyết toán đã nhập) với đơn hàng và biểu phí: sàn nào trả thiếu/còn nợ bao nhiêu, đơn chưa được trả, phí thu dư, đơn hủy/trả vẫn bị thu phí, trả trùng. Dùng cho: sàn trả thiếu, tiền về thiếu, bị trừ sai phí, đối soát.",
      parameters: { type: "object", properties: {} },
    },
    label: () => "Đối soát tiền sàn trả (đơn đặt 45–8 ngày trước)",
    schema: z.object({}).passthrough(),
    run: (_a, ctx) => {
      if (!ctx.payouts?.length) return { note: "Shop chưa nhập file quyết toán nào – hướng dẫn chủ shop vào tab Nhập dữ liệu, chọn loại 'Quyết toán'." };
      const r = reconcile(ctx.data, ctx.payouts, defaultPeriod(ctx.data.now));
      return { period: r.period.label, total: r.total, channels: r.channels, top_issues: r.issues.slice(0, 15).map((i) => ({ channel: i.channel_name, type: i.title, order_code: i.order_code, amount_vnd: i.amount_vnd, explanation: i.explanation })) };
    },
  }),
  chi_tiet_san_pham: tool({
    decl: {
      name: "chi_tiet_san_pham",
      description: "Chi tiết MỘT sản phẩm (tìm theo SKU hoặc một phần tên): bán theo từng sàn, doanh thu, lãi, trả hàng, xu hướng, tồn kho và số cần nhập.",
      parameters: { type: "object", properties: { query: { type: "string", description: "SKU hoặc tên sản phẩm" }, days: D("Số ngày (mặc định 30)") }, required: ["query"] },
    },
    label: (a) => `Chi tiết sản phẩm “${a.query}”`,
    schema: z.object({ query: z.string().min(1).max(120), days }),
    run: (a, ctx) => {
      const p = findProduct(ctx.data.products, a.query);
      if (!p) return { found: false, note: "Không tìm thấy sản phẩm này trong dữ liệu shop.", products: ctx.data.products.map((x) => ({ sku: x.sku, name: x.name })) };
      const perf = productPerformance(ctx.data, { days: a.days ?? 30, limit: 500 }).items.find((i) => i.sku === p.sku);
      const inv = inventoryForecast(ctx.data).items.find((i) => i.sku === p.sku);
      return { found: true, product: p, performance: perf ?? null, inventory: inv ?? null };
    },
  }),
};

export const TOOL_DECLS: FunctionDecl[] = Object.values(TOOLS).map((t) => t.decl);

/** Chạy một lời gọi công cụ của model: kiểm tham số bằng Zod; lỗi (kể cả lỗi khi chạy) trả về cho model sửa, không làm sập lượt. */
export async function runTool(name: string, args: unknown, ctx: ToolCtx, registry: Record<string, Tool> = TOOLS): Promise<{ ok: true; result: unknown } | { ok: false; error: string }> {
  const t = registry[name];
  if (!t) return { ok: false, error: `Không có công cụ ${name}` };
  const p = t.schema.safeParse(args ?? {});
  if (!p.success) return { ok: false, error: `Tham số sai: ${p.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}` };
  try {
    const result = await t.run(p.data, ctx);
    const failed = result && typeof result === "object" && "error" in result;
    if (!failed) {
      ctx.used.push(t.label(p.data));
      if (t.action) (ctx.done ??= []).push(t.label(p.data));
    }
    return { ok: true, result };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.warn(JSON.stringify({ msg: "ban_hang_tool_failed", tool: name, error: msg }));
    return { ok: false, error: (e as { status?: number })?.status ? msg : `Công cụ ${name} gặp lỗi khi chạy.` };
  }
}
