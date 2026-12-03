import { z } from "zod";
import type { ToolDef } from "@/lib/llm";
import { failureKind, hostOf, markHostFailed } from "@/lib/tools/host-health";
import { PageError, readPage } from "@/lib/tools/read-page";
import { retailerOf, REVIEW_DOMAINS } from "@/lib/tools/retailers";
import { SearchError, searchWeb } from "@/lib/tools/search-web";
import { tikiProduct, tikiSearch, type TikiReview } from "@/lib/tools/tiki";
import { Ledger } from "./ledger";
import { matchProduct } from "./match";
import { SubmitInput } from "./verify";

// Công cụ agent gọi (docs/02 mục 7). Mỗi công cụ: schema Zod (sinh JSON Schema cho model),
// hàm chạy trên server, nhãn tiếng Việt cho giao diện. Kết quả trả model luôn là JSON gọn.

export type ToolDeps = {
  ledger: Ledger;
  /** Tên sản phẩm gốc, dùng cho match_product khi agent không ghi và để read_page tự so khớp. */
  productName?: string;
  /** URL sản phẩm gốc: read_page không so khớp trang này với chính nó. */
  originalUrl?: string;
  /** Giá sản phẩm gốc (nếu đọc được), để read_page tính sẵn chênh lệch. */
  originalPrice?: number;
  impl?: Partial<{ readPage: typeof readPage; searchWeb: typeof searchWeb; tikiProduct: typeof tikiProduct; tikiSearch: typeof tikiSearch }>;
  /** Số lượt search_web / read_page còn lại của lượt kiểm (docs/02 mục 3: 4 / 6). Runner tạo. */
  budget?: { search: number; read: number };
  /** Trang đã chặn đọc / quá giờ trong lượt kiểm này (tên miền → lý do): không đọc lại, khỏi mất thêm 7 giây. */
  failedHosts?: Map<string, string>;
};

/** Thời gian chờ một trang: ngắn hơn giới hạn của runner (8 giây) để lỗi "quá giờ" về đúng chỗ và được ghi nhớ. */
export const READ_TIMEOUT_MS = 7_000;

const fmt = (n: number) => n.toLocaleString("de-DE");

/** "rẻ hơn sản phẩm gốc 33.000 đ (-11%)" / "đắt hơn …" / "bằng giá …". Code tính để model khỏi tự trừ số. */
export function compare(price?: number, original?: number): string | undefined {
  if (!price || !original) return undefined;
  const d = price - original;
  if (Math.abs(d) < original * 0.005) return "bằng giá sản phẩm gốc";
  const pct = Math.round((Math.abs(d) / original) * 100);
  return d < 0 ? `rẻ hơn sản phẩm gốc ${fmt(-d)} đ (-${pct}%)` : `đắt hơn sản phẩm gốc ${fmt(d)} đ (+${pct}%)`;
}

const outOfBudget = (what: string): ToolOutput => ({ isError: true, detail: "Hết lượt", content: { error: `Đã dùng hết lượt ${what} của lần kiểm này; hãy nộp kết quả với dữ liệu đang có.` } });

/** Các con số trông như giá ("275.000 ₫", "1.290.000đ") trong chữ trang, để model đọc giá khi trang không có dữ liệu có cấu trúc. */
export function pricesInText(text: string, max = 3): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(/\d{1,3}(?:[.,]\d{3})+\s*(?:₫|đ|vnđ|vnd)/gi)) {
    out.add(m[0].replace(/\s+/g, " "));
    if (out.size >= max) break;
  }
  return [...out];
}

export type ToolOutput = {
  content: unknown;
  detail?: string;
  isError?: boolean;
  /** Dữ liệu cho code (luật dấu hiệu lừa đảo), không gửi cho model. */
  meta?: { description?: string; reviews?: string[]; reviewItems?: TikiReview[] };
};

type Tool<S extends z.ZodType> = {
  name: string;
  description: string;
  schema: S;
  label: (input: z.infer<S>) => string;
  run: (input: z.infer<S>, deps: ToolDeps) => Promise<ToolOutput>;
};

const tool = <S extends z.ZodType>(t: Tool<S>) => t;

const vnd = (n?: number) => (n ? `${n.toLocaleString("de-DE")} đ` : "—");

export const tikiProductTool = tool({
  name: "tiki_product",
  description: "Thông tin một sản phẩm Tiki theo mã: giá, điểm, người bán, nhãn chính hãng, đã bán, vài review có ngày.",
  schema: z.object({ product_id: z.string().regex(/^\d+$/) }),
  label: () => "Đọc thông tin trên Tiki",
  run: async ({ product_id }, deps) => {
    const p = await (deps.impl?.tikiProduct ?? tikiProduct)(product_id);
    deps.ledger.addOffer({
      url: p.url,
      name: p.name,
      price_vnd: p.price_vnd,
      rating: p.rating,
      review_count: p.review_count,
      sold: p.sold,
      seller: p.seller?.name,
      // Tier 3 cần điểm + số đánh giá của SHOP (docs/02 mục 7.2); API Tiki chỉ cho số của sản phẩm → chưa xếp tier 3.
      tier: p.seller?.official ? 1 : 4,
      authentic: p.authentic,
      source: "tiki",
    });
    deps.ledger.addImages(p.url, p.images);
    // Bằng chứng TryOn: tên + thông số + mô tả (bảng size thường ở đây). Không đưa vào ledger.pages để không đổi luật chứng minh giá.
    deps.ledger.addEvidence(p.url, [p.name, ...(p.specs ?? []), p.description ?? ""].filter(Boolean).join("\n"));
    return {
      detail: `${vnd(p.price_vnd)} · ${p.rating ?? "?"}★ · ${p.seller?.name ?? ""}`,
      content: {
        url: p.url,
        name: p.name,
        price_vnd: p.price_vnd,
        list_price_vnd: p.list_price_vnd,
        rating: p.rating,
        review_count: p.review_count,
        sold: p.sold,
        seller: p.seller,
        authentic_badge: p.authentic,
        in_stock: p.in_stock,
        review_days: p.review_days,
        // Cho phần điểm mạnh / điểm cần lưu ý (insight): thông số + đoạn đầu mô tả của người bán.
        specs: p.specs?.slice(0, 12),
        description: p.description ? p.description.slice(0, 500) : undefined,
        reviews: p.reviews.slice(0, 8).map((r) => ({ rating: r.rating, date: r.date.slice(0, 10), purchased: r.purchased, text: r.content.slice(0, 150) })),
      },
      meta: { description: p.description, reviews: p.reviews.map((r) => r.content), reviewItems: p.reviews },
    };
  },
});

export const tikiSearchTool = tool({
  name: "tiki_search",
  description: "Tìm sản phẩm trên Tiki theo tên. Trả tối đa 5 kết quả có giá, điểm, mã sản phẩm.",
  schema: z.object({ keyword: z.string().min(2).max(120) }),
  label: () => "Tìm trên Tiki",
  run: async ({ keyword }, deps) => {
    const items = await (deps.impl?.tikiSearch ?? tikiSearch)(keyword);
    for (const it of items) {
      // Không ghi đè dữ liệu đầy đủ của tiki_product (có người bán, tier).
      if (it.price_vnd && !deps.ledger.offer(it.url)) deps.ledger.addOffer({ url: it.url, name: it.name, price_vnd: it.price_vnd, rating: it.rating, review_count: it.review_count, source: "tiki_search" });
      else deps.ledger.addUrl(it.url, it.name);
    }
    return { detail: `${items.length} kết quả`, content: items };
  },
});

/** Câu tìm review độc lập: tên món + "đánh giá" (khác tìm giá: thêm chữ "giá" làm mất kết quả, thêm "đánh giá" thì ra bài review). */
export function reviewQuery(query: string): string {
  return /đánh giá|review|trải nghiệm/i.test(query) ? query : `${query} đánh giá`;
}

export const searchWebTool = tool({
  name: "search_web",
  description:
    "Tìm trang bán hàng của nhà bán lẻ lớn / trang hãng (mặc định) hoặc review độc lập (scope=review). query chỉ ghi TÊN SẢN PHẨM, không thêm chữ 'giá'. Kết quả chỉ có tiêu đề + đoạn trích: muốn lấy giá phải read_page.",
  schema: z.object({ query: z.string().min(2).max(200), scope: z.enum(["ban_le", "review"]).optional() }),
  label: (i) => (i.scope === "review" ? "Tìm review độc lập" : "Tìm giá ở nhà bán lẻ lớn"),
  run: async ({ query, scope }, deps) => {
    if (deps.budget) {
      if (deps.budget.search <= 0) return outOfBudget("tìm kiếm");
      deps.budget.search--;
    }
    const hits = await (deps.impl?.searchWeb ?? searchWeb)(scope === "review" ? reviewQuery(query) : query, scope === "review" ? { domains: REVIEW_DOMAINS } : {});
    for (const h of hits) deps.ledger.addUrl(h.url, h.title);
    return {
      detail: hits.length ? `${hits.length} trang: ${[...new Set(hits.map((h) => h.seller ?? h.domain))].join(", ")}` : "Không thấy trang phù hợp",
      content: hits.map((h) => ({ url: h.url, title: h.title, seller: h.seller ?? h.domain, tier: h.tier, snippet: h.snippet.slice(0, 200) })),
    };
  },
});

export const readPageTool = tool({
  name: "read_page",
  description: "Đọc một trang (URL phải do công cụ khác trả về hoặc người dùng đưa). Trả giá/điểm có cấu trúc nếu có, chữ trên trang, và kết quả so khớp với sản phẩm gốc (match) + chênh lệch giá (vs_original). Không đọc được Shopee/TikTok.",
  schema: z.object({ url: z.url() }),
  label: (i) => `Đọc trang ${retailerOf(i.url)?.name ?? new URL(i.url).hostname.replace(/^www\./, "")}`,
  run: async ({ url }, deps) => {
    if (!deps.ledger.has(url)) return { isError: true, content: { error: "URL này chưa xuất hiện trong kết quả công cụ; hãy tìm trước bằng search_web." } };
    const failed = deps.failedHosts?.get(hostOf(url));
    if (failed) return { isError: true, detail: failed, content: { error: `Trang ${hostOf(url)} vừa ${failed}. Đừng đọc lại trang này; chọn nơi bán khác trong kết quả tìm kiếm.` } };
    if (deps.budget) {
      if (deps.budget.read <= 0) return outOfBudget("đọc trang");
      deps.budget.read--;
    }
    let r;
    try {
      r = await (deps.impl?.readPage ?? readPage)(url, { timeoutMs: READ_TIMEOUT_MS });
    } catch (e) {
      const kind = failureKind(e);
      if (kind) {
        markHostFailed(url, kind);
        deps.failedHosts?.set(hostOf(url), kind === "bi_chan" ? "chặn đọc tự động" : "quá giờ không phản hồi");
      }
      throw e;
    }
    deps.ledger.addPage(url, r.text);
    if (r.url !== url) deps.ledger.addPage(r.url, r.text);
    if (r.long_text) deps.ledger.addEvidence(url, r.long_text);
    deps.ledger.addImages(url, r.images);
    const retailer = retailerOf(r.url);
    if (r.product) {
      deps.ledger.addOffer({ url, name: r.product.name, price_vnd: r.product.price_vnd, max_price_vnd: r.product.max_price_vnd, rating: r.product.rating, review_count: r.product.review_count, seller: retailer?.name, tier: retailer?.tier, source: "read_page" });
    } else if (retailer) {
      deps.ledger.addOffer({ url, seller: retailer.name, tier: retailer.tier, source: "read_page" });
    }
    // Trang của nơi bán khác: so khớp luôn bằng code (khỏi tốn một lượt match_product).
    const isOriginal = deps.originalUrl !== undefined && Ledger.key(url) === Ledger.key(deps.originalUrl);
    const candidate = r.product?.name ?? r.title;
    const m = deps.productName && candidate && !isOriginal ? matchProduct(deps.productName, candidate) : undefined;
    if (m) deps.ledger.addMatch(url, m.verdict);
    const prices = r.product?.price_vnd ? undefined : pricesInText(r.text);
    return {
      detail: r.product?.price_vnd ? `${vnd(r.product.price_vnd)}${r.product.rating ? ` · ${r.product.rating}★` : ""}` : prices?.length ? `Giá trên trang: ${prices[0]}` : "Không thấy giá",
      content: {
        url: r.url,
        title: r.title,
        seller: retailer?.name,
        tier: retailer?.tier,
        product: r.product,
        match: m?.verdict,
        match_reason: m?.reason,
        vs_original: isOriginal ? undefined : compare(r.product?.price_vnd, deps.originalPrice),
        // Có giá có cấu trúc thì chỉ cần đoạn ngắn; không có thì đưa nhiều chữ hơn để model tự đọc giá.
        text: r.text.slice(0, r.product?.price_vnd ? 600 : 2000),
        prices_in_text: prices,
      },
    };
  },
});

export const matchProductTool = tool({
  name: "match_product",
  description: "Kiểm tra một sản phẩm ở nơi khác có đúng CÙNG MÓN với sản phẩm gốc không (mẫu, phiên bản, dung tích, combo). read_page đã tự so khớp; chỉ gọi khi cần so với tên khác.",
  schema: z.object({ candidate_url: z.url(), candidate_name: z.string().min(2), original_name: z.string().min(2).optional() }),
  label: () => "So khớp đúng món",
  run: async ({ candidate_url, candidate_name, original_name }, deps) => {
    // Tên lấy từ dữ liệu server đã đọc nếu có; tên model tự ghi chỉ dùng để trả lời, không ghi vào sổ
    // (tránh model chép tên gốc vào candidate_name để "qua" bước so khớp).
    const original = deps.productName ?? original_name ?? "";
    const serverName = deps.ledger.offer(candidate_url)?.name ?? deps.ledger.urls.get(Ledger.key(candidate_url))?.title;
    const m = matchProduct(original, serverName ?? candidate_name);
    if (serverName) deps.ledger.addMatch(candidate_url, m.verdict);
    const label = { chac_chan: "Cùng món", kha_chac: "Có thể cùng món", khac_mon: "Khác món" }[m.verdict];
    return { detail: label, content: { verdict: m.verdict, reason: m.reason } };
  },
});

export const submitResultTool = tool({
  name: "submit_result",
  description: "Gọi CUỐI CÙNG để nộp kết quả. Mọi url trong sources/cheaper phải là URL công cụ đã trả về; mọi giá phải lấy từ công cụ.",
  schema: SubmitInput,
  label: () => "Tổng hợp kết luận",
  run: async () => ({ content: { ok: true } }),
});

/**
 * Hỏi lại người dùng (spec 03/12 mục 4.1): chỉ dùng ở lượt "lọc tên" khi người dùng gõ tên không kèm link.
 * Không nằm trong TOOLS của lượt kiểm tra chính: hỏi sau khi đã gom dữ liệu thì phí 10–15 giây.
 */
export const askUserTool = tool({
  name: "ask_user",
  description: "Hỏi lại người dùng MỘT câu khi tên sản phẩm quá chung chung (nhiều mẫu khác nhau). quick_replies: tối đa 3 tên mẫu cụ thể chép từ kết quả Tiki.",
  schema: z.object({ question: z.string().min(5).max(200), quick_replies: z.array(z.string().min(1).max(80)).max(4).default([]) }),
  label: () => "Hỏi lại bạn",
  run: async () => ({ content: { ok: true } }),
});

/** Lượt "lọc tên": người dùng gõ một LOẠI hàng ("áo nam") → chuyển sang tư vấn 3 lựa chọn thay vì kiểm một món ngẫu nhiên. */
export const suggestOptionsTool = tool({
  name: "goi_y_lua_chon",
  description: "Gọi khi người dùng chỉ gõ một loại hàng chung (không hãng, không mẫu), ví dụ \"áo nam\", \"nồi chiên không dầu\": TuTin sẽ tư vấn vài lựa chọn đáng mua.",
  schema: z.object({}),
  label: () => "Chuyển sang tư vấn",
  run: async () => ({ content: { ok: true } }),
});

export const TOOLS = [tikiProductTool, tikiSearchTool, searchWebTool, readPageTool, matchProductTool, submitResultTool] as const;
export type AgentTool = (typeof TOOLS)[number];

export function toolDefs(list: readonly { name: string; description: string; schema: z.ZodType }[] = TOOLS): ToolDef[] {
  return list.map((t) => ({
    name: t.name,
    description: t.description,
    parameters: dropFormats(allowNullOptional(z.toJSONSchema(t.schema, { target: "draft-7", io: "input" }))) as Record<string, unknown>,
  }));
}

/**
 * Bỏ `format` (uri, date-time…) khỏi schema gửi model: Groq kiểm format ở server và từ chối CẢ lời gọi
 * khi model lỡ ghi `url: ""`. Zod vẫn kiểm ở runner, và sanitizeSubmit bỏ riêng mục có URL hỏng.
 */
export function dropFormats(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(dropFormats);
  if (!schema || typeof schema !== "object") return schema;
  return Object.fromEntries(Object.entries(schema).filter(([k, v]) => !(k === "format" && typeof v === "string")).map(([k, v]) => [k, dropFormats(v)]));
}

/**
 * Trường không bắt buộc được phép null trong JSON Schema gửi model: model hay ghi `"rating": null`
 * và Groq từ chối cả lời gọi nếu schema không cho null. Runner bỏ các giá trị null (stripNulls) trước khi kiểm Zod.
 */
export function allowNullOptional(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(allowNullOptional);
  if (!schema || typeof schema !== "object") return schema;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(schema)) out[k] = allowNullOptional(v);
  if (out.type === "object" && out.properties && typeof out.properties === "object") {
    const required = new Set(Array.isArray(out.required) ? (out.required as string[]) : []);
    const props: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(out.properties as Record<string, unknown>)) props[k] = required.has(k) ? v : { anyOf: [v, { type: "null" }] };
    out.properties = props;
  }
  return out;
}

/** Bỏ mọi giá trị null (coi như không ghi) để khớp schema Zod (optional, không nullable). */
export function stripNulls(v: unknown): unknown {
  if (Array.isArray(v)) return v.filter((x) => x !== null).map(stripNulls);
  if (!v || typeof v !== "object") return v;
  return Object.fromEntries(Object.entries(v).filter(([, x]) => x !== null).map(([k, x]) => [k, stripNulls(x)]));
}

export function findTool(name: string): AgentTool | undefined {
  return TOOLS.find((t) => t.name === name);
}

export function toolErrorMessage(e: unknown): string {
  if (e instanceof PageError || e instanceof SearchError) return e.message;
  return e instanceof Error ? e.message : String(e);
}
