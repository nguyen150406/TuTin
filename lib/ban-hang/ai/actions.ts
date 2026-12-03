import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { ban_hang_listings } from "@/lib/db/schema";
import type { Product } from "../analytics";
import { BhError } from "../auth";
import { IMAGE_DATA_RE, isDemoImage, productImage } from "../catalog";
import { CHANNELS, CHANNEL_KEYS, type Channel } from "../channels";
import { analyzeFile, commitImport, KIND_LABEL, KINDS } from "../importer";
import { generateListing, type ListingDraft } from "../listing";
import { LISTING_CHANNELS, type ListingChannel } from "../listing-rules";
import { defaultPeriod, explainRecon, reconcile } from "../reconcile";
import { FeeInput, loadFeeForm, saveFees, SaveListingInput, saveListing, upsertProduct, type FeeForm } from "../store";
import { autoRebalance } from "../stock-alloc";
import { generateScript } from "../video";
import { noAi } from "./gemini";
import { findProduct, norm, tool, type Attachment, type Card, type Tool, type ToolCtx, type Undo } from "./tools";

// Công cụ LÀM VIỆC của agent người bán: người bán ra lệnh bằng lời (kèm ảnh / file nếu có), agent tự soạn và lưu niêm yết,
// sửa giá / tồn kho, làm video, nhập file sàn, xuất file đăng hàng loạt, soạn thư khiếu nại, khai biểu phí.
// - Mọi thao tác chỉ chạm dữ liệu của shop đang đăng nhập (ctx.accountId) và đi qua cùng bộ kiểm như khi làm tay.
// - Thay đổi dữ liệu luôn trả thẻ "thay_doi" ghi trước/sau và cách hoàn tác (client gọi lại API với giá trị cũ).
// - TuTin không kết nối API của sàn: agent KHÔNG đăng thẳng lên sàn; bước cuối là file đăng hàng loạt để người bán tải lên.

const money = z.number().int().min(0).max(10_000_000_000);
const vnd = (n: number | null | undefined) => (n == null ? "—" : `${Math.round(n).toLocaleString("vi-VN")}đ`);
const dataUrl = (a: Extract<Attachment, { kind: "image" }>) => `data:${a.mimeType};base64,${a.data}`;
const images = (ctx: ToolCtx) => (ctx.attachments ?? []).filter((a): a is Extract<Attachment, { kind: "image" }> => a.kind === "image");
const files = (ctx: ToolCtx) => (ctx.attachments ?? []).filter((a): a is Extract<Attachment, { kind: "file" }> => a.kind === "file");
const IMAGE_SAVE_MAX = 400_000;

function need(ctx: ToolCtx) {
  if (!ctx.db || !ctx.accountId) throw new Error("Công cụ làm việc cần cơ sở dữ liệu của shop.");
  return { db: ctx.db, accountId: ctx.accountId, ai: ctx.ai ?? noAi };
}

type ListingRow = typeof ban_hang_listings.$inferSelect;
async function listings(ctx: ToolCtx): Promise<ListingRow[]> {
  const { db, accountId } = need(ctx);
  return db.select().from(ban_hang_listings).where(eq(ban_hang_listings.account_id, accountId)).orderBy(desc(ban_hang_listings.updated_at)).limit(200);
}
function matchListing(rows: ListingRow[], q: string) {
  const n = norm(q);
  return rows.find((r) => norm(r.sku) === n) ?? rows.find((r) => norm(r.title).includes(n) || norm(String((r.draft as { product_type?: string }).product_type ?? "")).includes(n));
}

const prodText = (p: Pick<Product, "price_vnd" | "cost_vnd" | "stock"> & { name?: string }) => [`giá ${vnd(p.price_vnd)}`, `vốn ${vnd(p.cost_vnd)}`, `tồn ${p.stock ?? "—"}`].join(" · ");
const feeText = (f: FeeForm) =>
  [`hoa hồng ${f.commission_pct ?? "—"}%`, `thanh toán ${f.payment_pct ?? "—"}%${f.payment_fixed_vnd ? ` + ${vnd(f.payment_fixed_vnd)}` : ""}`, `dịch vụ ${f.service_pct ?? "—"}%${f.service_cap_vnd ? ` (tối đa ${vnd(f.service_cap_vnd)})` : ""}`, f.seller_pays_shipping ? "shop chịu ship" : "shop không chịu ship"].join(" · ");

export const ACTIONS: Record<string, Tool> = {
  soan_niem_yet: tool({
    action: true,
    decl: {
      name: "soan_niem_yet",
      description:
        "Soạn niêm yết sản phẩm hoàn chỉnh (tiêu đề, mô tả, thuộc tính, từ khóa) và bản riêng từng sàn từ ẢNH người bán gửi kèm và/hoặc thông tin họ nói. Chưa lưu – gọi luu_niem_yet để lưu. Dùng khi người bán muốn đăng / tạo / viết nội dung cho sản phẩm.",
      parameters: {
        type: "object",
        properties: {
          ten: { type: "string", description: "Tên / loại sản phẩm nếu người bán nói" },
          thuong_hieu: { type: "string" },
          gia_vnd: { type: "integer", description: "Giá bán người bán nói (đồng)" },
          ghi_chu: { type: "string", description: "Thông tin thêm người bán nói: chất liệu, kích thước, quà tặng…" },
          san: { type: "array", items: { type: "string", enum: [...LISTING_CHANNELS] }, description: "Các sàn cần bản riêng (mặc định shopee, tiktok)" },
          anh: { type: "integer", description: "Dùng ảnh đính kèm thứ mấy (1 = ảnh đầu, mặc định 1)" },
        },
      },
    },
    schema: z.object({ ten: z.string().trim().max(150).optional(), thuong_hieu: z.string().trim().max(80).optional(), gia_vnd: money.optional(), ghi_chu: z.string().trim().max(800).optional(), san: z.array(z.enum(LISTING_CHANNELS)).min(1).max(4).optional(), anh: z.number().int().min(1).max(8).optional() }),
    label: (a) => `Soạn niêm yết${a.ten ? ` “${a.ten}”` : ""}`,
    run: async (a, ctx) => {
      const { ai } = need(ctx);
      const img = images(ctx)[(a.anh ?? 1) - 1] ?? null;
      if (!img && !a.ten) return { error: "Cần ảnh sản phẩm (đính kèm) hoặc tên sản phẩm để soạn niêm yết – hãy hỏi người bán." };
      const channels = [...new Set(a.san ?? (["shopee", "tiktok"] as ListingChannel[]))];
      const r = await generateListing({ image: img ? { mimeType: img.mimeType, data: img.data } : null, hints: { name: a.ten, brand: a.thuong_hieu, price_vnd: a.gia_vnd, notes: a.ghi_chu }, channels }, ai);
      ctx.state ??= {};
      ctx.state.draft = r.draft;
      ctx.state.draftImage = img ? dataUrl(img) : null;
      const issues = Object.values(r.checks).flatMap((c) => c.issues.filter((i) => i.severity !== "LOW"));
      ctx.cards.push({ type: "niem_yet", title: `Bản nháp niêm yết – ${r.draft.product_type || a.ten || "sản phẩm"}`, data: { draft: r.draft, issues, mode: r.mode, image: ctx.state.draftImage, saved: null } });
      return {
        mode: r.mode === "ai" ? "AI soạn" : "mẫu tự động (AI không chạy – nội dung rất sơ sài)",
        recognized: r.draft.recognized,
        product_type: r.draft.product_type,
        brand: r.draft.brand,
        sku_suggestion: r.draft.sku_suggestion,
        highlights: r.draft.highlights,
        titles: Object.fromEntries(Object.entries(r.draft.channels).map(([c, v]) => [c, v?.title])),
        needs_confirmation: r.draft.needs_confirmation,
        content_issues: issues.map((i) => `${i.explanation}${i.terms.length ? ` (${i.terms.join(", ")})` : ""}`),
        price_vnd: r.draft.price_vnd ?? null,
      };
    },
  }),

  luu_niem_yet: tool({
    action: true,
    decl: {
      name: "luu_niem_yet",
      description: "Lưu bản nháp niêm yết vừa soạn vào danh sách niêm yết của shop và tạo/cập nhật sản phẩm cùng SKU (giá, tồn kho, giá vốn). Chỉ gọi sau soan_niem_yet (hoặc khi đang có bản nháp chưa lưu).",
      parameters: {
        type: "object",
        properties: { sku: { type: "string", description: "Mã SKU (mặc định dùng SKU gợi ý)" }, gia_vnd: { type: "integer" }, ton_kho: { type: "integer" }, gia_von_vnd: { type: "integer", description: "Chỉ khi người bán nói giá vốn; không biết thì bỏ trống" } },
      },
    },
    schema: z.object({ sku: z.string().trim().min(1).max(60).optional(), gia_vnd: money.optional(), ton_kho: z.number().int().min(0).max(10_000_000).optional(), gia_von_vnd: money.optional() }),
    label: (a) => `Lưu niêm yết${a.sku ? ` ${a.sku}` : ""}`,
    run: async (a, ctx) => {
      const { db, accountId } = need(ctx);
      const d: ListingDraft | undefined = ctx.state?.draft;
      if (!d) return { error: "Chưa có bản nháp niêm yết – gọi soan_niem_yet trước." };
      if (!d.recognized && !d.product_type) return { error: "Bản nháp chưa nhận ra sản phẩm – hỏi người bán tên sản phẩm rồi soạn lại." };
      const sku = String(a.sku || d.sku_suggestion || "SP-MOI").toUpperCase().replace(/\s+/g, "-").slice(0, 60);
      const image = ctx.state?.draftImage && ctx.state.draftImage.length <= IMAGE_SAVE_MAX ? ctx.state.draftImage : null;
      // Giá vốn 0 coi như chưa có: model hay tự điền 0 khi người bán không nói.
      const parsed = SaveListingInput.safeParse({ sku, price_vnd: a.gia_vnd ?? d.price_vnd ?? null, cost_vnd: a.gia_von_vnd || null, stock: a.ton_kho ?? null, image, draft: d });
      if (!parsed.success) return { error: `Bản nháp chưa đủ để lưu: ${parsed.error.issues[0]?.path.join(".")} ${parsed.error.issues[0]?.message}` };
      const existed = matchListing(await listings(ctx), sku);
      const before = existed && norm(existed.sku) === norm(sku) ? existed : null;
      try {
        const r = await saveListing(db, accountId, parsed.data);
        const p = parsed.data;
        const prod = ctx.data.products.find((x) => x.sku === sku);
        if (prod) Object.assign(prod, { name: d.product_type || r.title, price_vnd: p.price_vnd ?? prod.price_vnd, cost_vnd: p.cost_vnd ?? prod.cost_vnd, stock: p.stock ?? prod.stock });
        else ctx.data.products.push({ sku, name: d.product_type || r.title, category: d.category || null, price_vnd: p.price_vnd, cost_vnd: p.cost_vnd ?? null, stock: p.stock });
        const draftCard = ctx.cards.find((c): c is Extract<Card, { type: "niem_yet" }> => c.type === "niem_yet" && c.data.draft === d);
        if (draftCard) draftCard.data.saved = { sku };
        ctx.changed = true;
        const undo: Undo[] = !before && r.id ? [{ method: "DELETE", path: `/niem-yet?id=${r.id}` }] : [];
        ctx.cards.push({
          type: "thay_doi",
          title: `Đã lưu niêm yết ${sku}`,
          data: { rows: [{ label: `${r.title} (${sku})`, before: before ? `đã có: “${before.title.slice(0, 60)}”` : "chưa có", after: prodText({ price_vnd: p.price_vnd, cost_vnd: p.cost_vnd ?? null, stock: p.stock }) }], undo, saved_listing: sku, note: image ? undefined : ctx.state?.draftImage ? "Ảnh quá lớn nên chưa lưu kèm." : undefined },
        });
        return { ok: true, sku, title: r.title, overwritten: Boolean(before), image_saved: Boolean(image), price_vnd: p.price_vnd, stock: p.stock };
      } catch (e) {
        if (e instanceof BhError) return { error: e.message };
        throw e;
      }
    },
  }),

  cap_nhat_san_pham: tool({
    action: true,
    decl: {
      name: "cap_nhat_san_pham",
      description:
        "Sửa giá bán, giá vốn, tồn kho (đặt số mới hoặc cộng/trừ khi vừa nhập hàng / xuất hàng), đổi tên cho MỘT hoặc NHIỀU sản phẩm; thêm sản phẩm mới khi chưa có (cần ten_moi). Tăng/giảm giá theo % thì tự tính số mới từ giá hiện tại lấy bằng công cụ đọc, làm tròn đến 1.000đ.",
      parameters: {
        type: "object",
        properties: {
          thay_doi: {
            type: "array",
            items: {
              type: "object",
              properties: {
                san_pham: { type: "string", description: "SKU hoặc tên sản phẩm" },
                gia_ban_vnd: { type: "integer" },
                gia_von_vnd: { type: "integer" },
                ton_kho: { type: "integer", description: "Số tồn kho mới" },
                them_ton_kho: { type: "integer", description: "Cộng thêm (số âm để trừ) vào tồn hiện tại" },
                ten_moi: { type: "string", description: "Tên mới, hoặc tên sản phẩm khi thêm mới" },
              },
              required: ["san_pham"],
            },
          },
        },
        required: ["thay_doi"],
      },
    },
    schema: z.object({
      thay_doi: z
        .array(z.object({ san_pham: z.string().trim().min(1).max(120), gia_ban_vnd: money.optional(), gia_von_vnd: money.optional(), ton_kho: z.number().int().min(0).max(10_000_000).optional(), them_ton_kho: z.number().int().min(-10_000_000).max(10_000_000).optional(), ten_moi: z.string().trim().min(2).max(300).optional() }))
        .min(1)
        .max(40),
    }),
    label: (a) => (a.thay_doi.length === 1 ? `Cập nhật sản phẩm ${a.thay_doi[0].san_pham}` : `Cập nhật ${a.thay_doi.length} sản phẩm`),
    run: async (a, ctx) => {
      const { db, accountId } = need(ctx);
      const rows: { label: string; before: string; after: string }[] = [];
      const undo: Undo[] = [];
      const updated: unknown[] = [];
      const notFound: string[] = [];
      for (const c of a.thay_doi) {
        const p = findProduct(ctx.data.products, c.san_pham);
        if (!p && !c.ten_moi) {
          notFound.push(c.san_pham);
          continue;
        }
        const prev = p ? { ...p } : null;
        const base = p ?? { sku: c.san_pham.toUpperCase().replace(/\s+/g, "-").slice(0, 60), name: c.ten_moi!, category: null, cost_vnd: null, price_vnd: null, stock: null };
        const stock = c.ton_kho ?? (c.them_ton_kho != null ? Math.max(0, (base.stock ?? 0) + c.them_ton_kho) : base.stock);
        const next = { ...base, name: c.ten_moi ?? base.name, price_vnd: c.gia_ban_vnd ?? base.price_vnd, cost_vnd: c.gia_von_vnd ?? base.cost_vnd, stock };
        await upsertProduct(db, accountId, next);
        if (p) Object.assign(p, next);
        else ctx.data.products.push(next);
        rows.push({ label: `${next.name} (${next.sku})`, before: prev ? prodText(prev) : "chưa có (thêm mới)", after: prodText(next) });
        if (prev) undo.push({ method: "POST", path: "/san-pham", body: { sku: prev.sku, name: prev.name, category: prev.category, cost_vnd: prev.cost_vnd, price_vnd: prev.price_vnd, stock: prev.stock } });
        updated.push({ sku: next.sku, name: next.name, created: !prev, before: prev && { price_vnd: prev.price_vnd, cost_vnd: prev.cost_vnd, stock: prev.stock }, after: { price_vnd: next.price_vnd, cost_vnd: next.cost_vnd, stock: next.stock } });
      }
      if (!rows.length) return { error: `Không tìm thấy sản phẩm: ${notFound.join(", ")}. Hỏi lại người bán hoặc dùng hieu_qua_san_pham để xem danh sách.` };
      ctx.changed = true;
      ctx.cards.push({ type: "thay_doi", title: rows.length === 1 ? "Đã cập nhật sản phẩm" : `Đã cập nhật ${rows.length} sản phẩm`, data: { rows, undo, note: notFound.length ? `Không tìm thấy: ${notFound.join(", ")}` : undefined } });
      return { updated, not_found: notFound };
    },
  }),

  tao_video: tool({
    action: true,
    decl: {
      name: "tao_video",
      description:
        "Làm video quảng cáo AI (TikTok / Reels / Shopee Video) cho một sản phẩm THẬT của shop: AI làm phân cảnh (chữ, lời đọc, góc máy, chuyển cảnh, nhạc), rồi thẻ video tự chạy quy trình: dựng ảnh từng cảnh từ ảnh sản phẩm thật (Gemini tạo ảnh), lồng tiếng tiếng Việt (Gemini TTS), soạn nhạc nền, ghép phụ đề và xuất MP4 có tiếng. Sản phẩm lấy theo SKU/tên đã lưu, hoặc bản nháp niêm yết vừa soạn.",
      parameters: {
        type: "object",
        properties: {
          san_pham: { type: "string", description: "SKU hoặc tên sản phẩm (bỏ trống = bản nháp vừa soạn)" },
          yeu_cau: { type: "string", description: "Giọng điệu / nội dung / giọng đọc người bán muốn: vui nhộn, sang trọng, quà Tết, giọng nam trầm…" },
          thoi_luong: { type: "integer", description: "Số giây: 15 (mặc định) hoặc 30" }, // Gemini chỉ nhận enum dạng chuỗi
          khung: { type: "string", enum: ["9:16", "1:1"], description: "9:16 dọc (mặc định) hoặc 1:1 vuông" },
        },
      },
    },
    schema: z.object({ san_pham: z.string().trim().max(120).optional(), yeu_cau: z.string().trim().max(600).optional(), thoi_luong: z.union([z.literal(15), z.literal(30)]).optional(), khung: z.enum(["9:16", "1:1"]).optional() }),
    label: (a) => `Làm video${a.san_pham ? ` cho “${a.san_pham}”` : ""}`,
    run: async (a, ctx) => {
      const { ai } = need(ctx);
      let product: { name: string; price_vnd: number | null; highlights: string[]; description: string } | null = null;
      let photos: string[] = [];
      let file = "san-pham";
      let sku: string | null = null;
      if (a.san_pham) {
        const l = matchListing(await listings(ctx), a.san_pham);
        if (l) {
          const d = l.draft as Partial<ListingDraft>;
          product = { name: String(d.product_type || l.title).slice(0, 150), price_vnd: l.price_vnd, highlights: (Array.isArray(d.highlights) ? d.highlights : []).map(String).slice(0, 6), description: String(d.short_description ?? "").slice(0, 1500) };
          if (l.image) photos.push(l.image);
          file = l.sku;
          sku = l.sku;
        } else {
          const p = findProduct(ctx.data.products, a.san_pham);
          if (p) {
            product = { name: p.name, price_vnd: p.price_vnd, highlights: [p.category].filter((x): x is string => Boolean(x)), description: "" };
            file = p.sku;
            sku = p.sku;
          }
        }
        if (!product) return { error: `Không tìm thấy sản phẩm “${a.san_pham}”.` };
      } else if (ctx.state?.draft) {
        const d = ctx.state.draft;
        product = { name: String(d.product_type || "Sản phẩm").slice(0, 150), price_vnd: typeof d.price_vnd === "number" ? d.price_vnd : null, highlights: (Array.isArray(d.highlights) ? d.highlights : []).map(String).slice(0, 6), description: String(d.short_description ?? "").slice(0, 1500) };
        if (ctx.state.draftImage) photos.push(ctx.state.draftImage);
        file = String(d.sku_suggestion || "san-pham");
      } else return { error: "Chưa rõ làm video cho sản phẩm nào – hỏi người bán (hoặc dùng danh_sach_niem_yet)." };
      // Ảnh sản phẩm đã lưu (ảnh tải lên hoặc ảnh có sẵn của shop mẫu) – link ngoài thì bỏ (không vẽ được lên canvas).
      if (sku && !photos.length && ctx.db && ctx.accountId) {
        const own = await productImage(ctx.db, ctx.accountId, sku);
        if (own && (IMAGE_DATA_RE.test(own) || isDemoImage(own))) photos.push(own);
      }
      for (const img of images(ctx)) if (!photos.includes(dataUrl(img))) photos.push(dataUrl(img));
      photos = photos.slice(0, 6);
      const format = a.khung ?? "9:16";
      const r = await generateScript({ product: { ...product, price_vnd: product.price_vnd ?? undefined }, request: a.yeu_cau ?? "", duration: a.thoi_luong ?? 15, format, shop_name: ctx.shopName }, ai);
      ctx.cards.push({ type: "video", title: `Video ${r.script.scenes.reduce((s, x) => s + x.seconds, 0)} giây – ${product.name}`, data: { script: r.script, issues: r.issues, mode: r.mode, photos, format, file: file.toLowerCase(), sku, product: product.name } });
      return {
        mode: r.mode === "ai" ? "AI viết kịch bản" : "kịch bản mẫu (AI không chạy)",
        scenes: r.script.scenes.map((s) => ({ chu: s.headline, loi_doc: s.voice, goc_may: s.shot })),
        nhac: r.script.music,
        giong: r.script.voice_style,
        caption: r.script.caption,
        hashtags: r.script.hashtags,
        photos: photos.length,
        note: photos.length ? "Thẻ video bên dưới tự chạy: ảnh cảnh AI (nếu khóa Gemini đã bật thanh toán, không thì dùng ảnh thật) → lồng tiếng → nhạc nền → xuất MP4 có tiếng; người bán giữ tab mở rồi bấm tải." : "Không có ảnh sản phẩm – AI vẫn dựng ảnh cảnh theo mô tả nếu được, không thì nền màu + chữ; nhắc người bán gửi ảnh thật để AI giữ đúng sản phẩm.",
        content_issues: r.issues.map((i) => i.explanation),
      };
    },
  }),

  danh_sach_niem_yet: tool({
    decl: { name: "danh_sach_niem_yet", description: "Danh sách niêm yết đã lưu của shop (SKU, tiêu đề, giá, tồn, có ảnh không, các sàn đã có bản riêng). Dùng để biết sản phẩm nào đã có nội dung, trước khi làm video hay xuất file.", parameters: { type: "object", properties: {} } },
    schema: z.object({}).passthrough(),
    label: () => "Danh sách niêm yết đã lưu",
    run: async (_a, ctx) => {
      const rows = await listings(ctx);
      return { total: rows.length, items: rows.slice(0, 60).map((r) => ({ sku: r.sku, title: r.title, price_vnd: r.price_vnd, stock: r.stock, has_image: Boolean(r.image), channels: Object.keys((r.draft as { channels?: object }).channels ?? {}) })) };
    },
  }),

  xuat_file_dang_hang_loat: tool({
    action: true,
    decl: {
      name: "xuat_file_dang_hang_loat",
      description: "Tạo file Excel đăng hàng loạt cho MỘT sàn từ các niêm yết đã lưu (tất cả hoặc vài sản phẩm). Người bán tải file rồi tải lên trang đăng hàng loạt của sàn – TuTin không tự đăng lên sàn.",
      parameters: { type: "object", properties: { san: { type: "string", enum: [...LISTING_CHANNELS] }, san_pham: { type: "array", items: { type: "string" }, description: "SKU/tên; bỏ trống = mọi niêm yết" } }, required: ["san"] },
    },
    schema: z.object({ san: z.enum(LISTING_CHANNELS), san_pham: z.array(z.string().trim().min(1).max(120)).max(100).optional() }),
    label: (a) => `Xuất file đăng hàng loạt ${CHANNELS[a.san].name}`,
    run: async (a, ctx) => {
      const rows = await listings(ctx);
      if (!rows.length) return { error: "Shop chưa lưu niêm yết nào – soạn và lưu niêm yết trước." };
      const picked = a.san_pham?.length ? [...new Set(a.san_pham.map((q) => matchListing(rows, q)).filter((x): x is ListingRow => Boolean(x)))] : rows;
      if (!picked.length) return { error: "Không khớp niêm yết nào với các sản phẩm đã nêu.", available: rows.slice(0, 30).map((r) => r.sku) };
      const ids = a.san_pham?.length ? `&ids=${picked.map((r) => r.id).join(",")}` : "";
      ctx.cards.push({ type: "tai_file", title: `File đăng hàng loạt ${CHANNELS[a.san].name}`, data: { url: `/api/ban-hang/niem-yet/xuat?kenh=${a.san}${ids}`, label: `Tải file Excel (${picked.length} sản phẩm)`, note: `Mở trang quản lý người bán ${CHANNELS[a.san].name} → Đăng hàng loạt → tải mẫu của sàn, dán các cột từ file này vào rồi tải lên.` } });
      return { count: picked.length, skus: picked.map((r) => r.sku).slice(0, 30) };
    },
  }),

  soan_thu_khieu_nai: tool({
    action: true,
    decl: { name: "soan_thu_khieu_nai", description: "Đối soát tiền sàn trả rồi soạn sẵn thư khiếu nại gửi bộ phận hỗ trợ người bán của từng sàn đang trả thiếu (mã đơn, lỗi, số tiền đề nghị hoàn).", parameters: { type: "object", properties: { san: { type: "string", enum: [...CHANNEL_KEYS], description: "Chỉ một sàn (bỏ trống = mọi sàn trả thiếu)" } } } },
    schema: z.object({ san: z.enum(CHANNEL_KEYS).optional() }),
    label: (a) => `Soạn thư khiếu nại${a.san ? ` ${CHANNELS[a.san].name}` : ""}`,
    run: async (a, ctx) => {
      const { ai } = need(ctx);
      if (!ctx.payouts?.length) return { error: "Shop chưa nhập file quyết toán – cần nhập file quyết toán (gửi kèm file và yêu cầu nhập, loại quyet_toan) trước khi đối soát." };
      const r = reconcile(ctx.data, ctx.payouts, defaultPeriod(ctx.data.now));
      const ex = await explainRecon(r, ctx.shopName ?? "Shop", ai);
      const disputes = ex.disputes.filter((d) => !a.san || d.channel === a.san);
      if (!disputes.length) return { owed_vnd: r.total.owed_vnd, note: a.san ? `${CHANNELS[a.san].name} không có khoản nào cần đòi trong kỳ ${r.period.label}.` : `Không sàn nào trả thiếu trong kỳ ${r.period.label}.` };
      ctx.cards.push({ type: "khieu_nai", title: `Thư khiếu nại – đơn đặt ${r.period.label}`, data: { mode: ex.mode, summary: ex.summary, disputes } });
      return { period: r.period.label, owed_vnd: r.total.owed_vnd, letters: disputes.map((d) => ({ channel: d.channel, subject: d.subject })) };
    },
  }),

  cap_nhat_bieu_phi: tool({
    action: true,
    decl: {
      name: "cap_nhat_bieu_phi",
      description: "Khai / sửa biểu phí của một sàn theo hợp đồng của shop (phần trăm, vd 12.5 = 12,5%). Chỉ trường được nêu mới đổi. Dùng để tính phí và đối soát chính xác hơn.",
      parameters: {
        type: "object",
        properties: {
          san: { type: "string", enum: [...CHANNEL_KEYS] },
          hoa_hong_pct: { type: "number" },
          phi_thanh_toan_pct: { type: "number" },
          phi_thanh_toan_co_dinh_vnd: { type: "integer" },
          phi_dich_vu_pct: { type: "number" },
          tran_phi_dich_vu_vnd: { type: "integer" },
          shop_chiu_phi_ship: { type: "boolean" },
        },
        required: ["san"],
      },
    },
    schema: z.object({ san: z.enum(CHANNEL_KEYS), hoa_hong_pct: z.number().min(0).max(60).optional(), phi_thanh_toan_pct: z.number().min(0).max(60).optional(), phi_thanh_toan_co_dinh_vnd: z.number().int().min(0).max(1_000_000).optional(), phi_dich_vu_pct: z.number().min(0).max(60).optional(), tran_phi_dich_vu_vnd: z.number().int().min(0).max(10_000_000).optional(), shop_chiu_phi_ship: z.boolean().optional() }),
    label: (a) => `Cập nhật biểu phí ${CHANNELS[a.san].name}`,
    run: async (a, ctx) => {
      const { db, accountId } = need(ctx);
      const prev = await loadFeeForm(db, accountId, a.san);
      const next = FeeInput.parse({
        channel: a.san,
        commission_pct: a.hoa_hong_pct ?? prev.commission_pct,
        payment_pct: a.phi_thanh_toan_pct ?? prev.payment_pct,
        payment_fixed_vnd: a.phi_thanh_toan_co_dinh_vnd ?? prev.payment_fixed_vnd,
        service_pct: a.phi_dich_vu_pct ?? prev.service_pct,
        service_cap_vnd: a.tran_phi_dich_vu_vnd ?? prev.service_cap_vnd,
        seller_pays_shipping: a.shop_chiu_phi_ship ?? prev.seller_pays_shipping,
      });
      await saveFees(db, accountId, next);
      ctx.data.fees[a.san] = { commission_pct: next.commission_pct == null ? null : next.commission_pct / 100, payment_pct: next.payment_pct == null ? null : next.payment_pct / 100, payment_fixed_vnd: next.payment_fixed_vnd, service_pct: next.service_pct == null ? null : next.service_pct / 100, service_cap_vnd: next.service_cap_vnd, seller_pays_shipping: next.seller_pays_shipping };
      ctx.changed = true;
      ctx.cards.push({ type: "thay_doi", title: `Đã cập nhật biểu phí ${CHANNELS[a.san].name}`, data: { rows: [{ label: CHANNELS[a.san].name, before: feeText(prev), after: feeText(next) }], undo: [{ method: "PUT", path: "/bieu-phi", body: prev }] } });
      return { channel: a.san, before: prev, after: next };
    },
  }),

  nhap_file: tool({
    action: true,
    decl: {
      name: "nhap_file",
      description: "Nhập file CSV/Excel người bán gửi kèm (xuất từ trang quản lý của sàn): đơn hàng, quyết toán (tiền sàn trả) hoặc sản phẩm/tồn kho. Tự nhận cột; nếu không chắc thì KHÔNG lưu và báo người bán mở tab Nhập dữ liệu. Cần biết sàn và loại file – đoán từ tên file/lời người bán, không rõ thì hỏi.",
      parameters: { type: "object", properties: { san: { type: "string", enum: [...CHANNEL_KEYS] }, loai: { type: "string", enum: [...KINDS], description: "don_hang | quyet_toan | san_pham" }, tep: { type: "integer", description: "File đính kèm thứ mấy (mặc định 1)" } }, required: ["san", "loai"] },
    },
    schema: z.object({ san: z.enum(CHANNEL_KEYS), loai: z.enum(KINDS), tep: z.number().int().min(1).max(8).optional() }),
    label: (a) => `Nhập file ${KIND_LABEL[a.loai].toLowerCase()} ${CHANNELS[a.san].name}`,
    run: async (a, ctx) => {
      const { db, accountId, ai } = need(ctx);
      const f = files(ctx)[(a.tep ?? 1) - 1];
      if (!f) return { error: "Người bán chưa gửi kèm file CSV/Excel nào." };
      let preview;
      try {
        preview = await analyzeFile(a.loai, f, ai);
      } catch (e) {
        if (e instanceof BhError) return { error: e.message };
        throw e;
      }
      if (preview.missing_required.length || preview.quality < 0.6)
        return { saved: false, file: f.name, quality: preview.quality, missing_columns: preview.missing_required, note: "Chưa chắc cách đọc cột nên chưa lưu. Hướng dẫn người bán mở tab Nhập dữ liệu để chọn cột bằng tay." };
      const r = await commitImport(db, accountId, { channel: a.san, kind: a.loai, fileName: f.name, preview });
      ctx.changed = true;
      await ctx.reload?.();
      ctx.cards.push({ type: "thay_doi", title: `Đã nhập file ${f.name}`, data: { rows: [{ label: `${KIND_LABEL[a.loai]} · ${CHANNELS[a.san].name}`, before: `${preview.total_rows} dòng trong file`, after: `đã lưu ${r.saved} dòng${r.skipped ? `, bỏ qua ${r.skipped}` : ""} (${Math.round(preview.quality * 100)}% dòng hợp lệ)` }], undo: [{ method: "DELETE", path: `/nhap?id=${r.import_id}` }] } });
      // Có đơn mới / tồn kho mới → trợ lý chia lại tồn kho giữa các sàn (nếu người bán bật tự động).
      const run = a.loai !== "quyet_toan" && r.saved ? await autoRebalance(db, accountId, "tu_dong").catch(() => null) : null;
      if (run)
        ctx.cards.push({ type: "thay_doi", title: `Trợ lý đã tự chia lại tồn kho ${run.changes.length} sản phẩm`, data: { rows: run.changes.slice(0, 12).map((c) => ({ label: `${c.name} (${c.sku})`, before: Object.entries(c.before).map(([k, v]) => `${CHANNELS[k as Channel]?.name ?? k} ${v}`).join(" · ") || "chưa chia", after: Object.entries(c.after).map(([k, v]) => `${CHANNELS[k as Channel]?.name ?? k} ${v}`).join(" · ") })), undo: [{ method: "POST", path: "/phan-bo/hoan-tac", body: { run_id: run.id } }] } });
      return { saved: r.saved, skipped: r.skipped, quality: preview.quality, mapping_source: preview.mapping_source, rebalanced: run ? { skus: run.changes.length, moved_units: run.moved_units } : null };
    },
  }),
};
