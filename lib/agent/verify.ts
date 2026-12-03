import { z } from "zod";
import { Alternative, Category, Cheaper, CheckResult, Confidence, LIMITS, Platform, Product, ProductInsight, Reason, ScamSignal, ShopCheck, Source, VERDICT_LABEL, type ShopType } from "@/lib/schema/check";
import { Ledger } from "./ledger";
import { normalize } from "./match";
import { SCREENSHOT_URL } from "./screenshot";
import { stripVi, type RuleSignal } from "./scam-rules";

// Lớp chặn bịa (SAA-24, spec 03/12 mục 4.1). Chạy sau khi agent gọi submit_result. Không quyết định nội dung kết luận:
// chỉ bỏ / sửa chỗ không khớp sổ bằng chứng (URL, giá, số sao, số đánh giá, nhãn Mall, loại shop), rồi để agent viết lại một lần.

/** Nhãn agent gắn cho một đánh giá Tiki đã đánh số (F1). Chỉ cần liệt kê đánh giá đáng ngờ. */
export const ReviewLabel = z.object({ id: z.string().min(1), dang_ngo: z.boolean().default(true), ly_do: z.string().max(160).optional() });

/**
 * Đầu vào submit_result: như CheckResult nhưng server tự điền mode, partial, fetched_at.
 * Mảng có thể rỗng thì cho bỏ trống (mặc định []): model hay quên, và Groq từ chối cả lời gọi nếu thiếu trường bắt buộc.
 */
export const SubmitInput = CheckResult.omit({ mode: true, partial: true, sources: true, seller_questions: true, shop: true, review_insight: true }).extend({
  // Sàn do server biết từ link; loại hàng không rõ thì "khac".
  product: Product.extend({ platform: Platform.optional(), category: Category.default("khac") }),
  // Model hay quên reasons / sources / confidence → Groq từ chối cả lời gọi (thấy trên bản thật 30/11). Thiếu thì verify tự hạ kết luận.
  reasons: z.array(Reason).default([]),
  sources: z.array(Source.omit({ fetched_at: true })).default([]),
  confidence: Confidence.default("thap"),
  scam_signals: z.array(ScamSignal).default([]),
  cheaper: z.array(Cheaper).default([]),
  alternatives: z.array(Alternative).default([]),
  // Điểm trên sàn, điểm sau lọc, số đánh giá đáng ngờ do code tính (verify.ts, review-check.ts): model chỉ tóm tắt review độc lập.
  review_insight: z.object({ independent_summary: z.string().optional(), source_ids: z.array(z.string().min(1)).default([]) }).optional(),
  insight: ProductInsight.extend({ pros: z.array(Reason).default([]), cons: z.array(Reason).default([]) }).optional(),
  // F7: loại người bán của món gốc, lý do có nguồn.
  shop: ShopCheck.optional(),
  // F1: nhãn cho các đánh giá trong reviews_to_label. Bỏ trống = agent không gắn nhãn (code dùng gợi ý); [] = không có đánh giá đáng ngờ.
  review_labels: z.array(ReviewLabel).optional(),
  // Câu hỏi nên hỏi shop trước khi mua (agent viết theo đúng món).
  seller_questions: z.array(z.string().min(5)).default([]),
});
export type SubmitInput = z.infer<typeof SubmitInput>;

const isHttpUrl = (u: unknown): u is string => {
  if (typeof u !== "string" || !/^https?:\/\//i.test(u)) return false;
  try {
    new URL(u);
    return true;
  } catch {
    return false;
  }
};

/**
 * Dọn đầu vào submit_result trước khi kiểm Zod: model hay ghi `url: ""` cho một nguồn, làm hỏng cả lần nộp
 * (thấy trên bản thật 30/11). Mục bắt buộc có URL (sources, cheaper) mà URL hỏng thì bỏ mục; URL không bắt buộc thì bỏ trường.
 * Lý do / dấu hiệu trỏ tới nguồn bị bỏ sẽ được verify xử lý như mọi nguồn không có thật.
 */
export function sanitizeSubmit(raw: unknown): unknown {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return raw;
  const o = { ...(raw as Record<string, unknown>) };
  const keepWithUrl = (k: string, ok: (u: unknown) => boolean = isHttpUrl) => {
    if (Array.isArray(o[k])) o[k] = (o[k] as unknown[]).filter((x) => !x || typeof x !== "object" || ok((x as { url?: unknown }).url));
  };
  // Nguồn "Ảnh bạn gửi" (F4) không phải http nhưng có trong sổ: giữ, verify vẫn kiểm như mọi nguồn.
  keepWithUrl("sources", (u) => isHttpUrl(u) || u === SCREENSHOT_URL);
  keepWithUrl("cheaper");
  if (Array.isArray(o.alternatives)) {
    o.alternatives = (o.alternatives as unknown[]).map((a) => {
      if (!a || typeof a !== "object" || !("url" in a) || isHttpUrl((a as { url?: unknown }).url)) return a;
      const rest = { ...(a as Record<string, unknown>) };
      delete rest.url;
      return rest;
    });
  }
  if (o.product && typeof o.product === "object") {
    const p = { ...(o.product as Record<string, unknown>) };
    if ("url" in p && !isHttpUrl(p.url)) delete p.url;
    if (Array.isArray(p.image_urls)) p.image_urls = p.image_urls.filter(isHttpUrl);
    o.product = p;
  }
  return o;
}

export type VerifyNote = { rule: string; detail: string };

const TIER_WORDS: Record<string, string> = { "1": "gian hàng chính hãng", "2": "nhà bán lẻ lớn", "3": "shop đánh giá cao", "4": "shop thường" };

/**
 * Chữ người dùng đọc: model đôi khi lọt từ kỹ thuật ("tier 4") và giá kiểu Mỹ ("2,495,000 ₫") dù prompt đã dặn
 * (thấy trên bản thật 30/11). Sửa bằng code: "(tier 4)" bỏ, "tier 2" → "nhà bán lẻ lớn", giá → "2.495.000 đ".
 */
export function plainText(s: string): string {
  return s
    .replace(/\s*\((?:mức |tier\s*)[1-4]\)/gi, "")
    .replace(/\btier\s*([1-4])\b/gi, (_, n: string) => TIER_WORDS[n])
    .replace(/\b(\d{1,3}(?:,\d{3})+)(?=\s*(?:₫|đ|Đ|vn[dđĐ]))/gi, (m) => m.replace(/,/g, "."))
    .replace(/(\d)\s*₫/g, "$1 đ")
    // Điểm sao kiểu Việt: "4.8★" → "4,8★"; bỏ chữ kỹ thuật "rating".
    .replace(/(\d)\.(\d)\s*★/g, "$1,$2★")
    .replace(/\brating\s*/gi, "điểm ")
    .replace(/\s{2,}/g, " ")
    .trim();
}


export type VerifyOpts = {
  partial?: boolean;
  platform?: Platform;
  productUrl?: string;
  /** URL dữ liệu có cấu trúc của món gốc khi khác link người dùng dán (Tiki API trả URL chuẩn khác). */
  offerUrl?: string;
  nameOnly?: boolean;
  productImages?: string[];
  /** Số đánh giá đã đưa agent gắn nhãn (F1): câu "3 đánh giá chê…" đếm trong số này là hợp lệ. */
  reviewsRead?: number;
  /** Gợi ý dấu hiệu lừa đảo code thấy (scam-rules.ts). Chỉ mức nặng mà agent bỏ qua mới bị gắn lại. */
  hints?: RuleSignal[];
  /** Không có trang gốc (kiểm từ ảnh, F4): dấu hiệu nặng agent bỏ qua gắn lại với nguồn này. */
  hintSource?: { url: string; title: string; kind: Source["kind"] };
};

const TIER_TRUST: Record<1 | 2 | 3, string> = { 1: "Trang hãng hoặc gian hàng chính hãng", 2: "Nhà bán lẻ lớn", 3: "Shop nhiều đánh giá tốt" };
const star = (n: number) => `${n.toLocaleString("vi-VN", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}★`;
const clipChars = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

export function verify(input: SubmitInput, ledger: Ledger, opts: VerifyOpts = {}): { result: CheckResult; notes: VerifyNote[] } {
  const notes: VerifyNote[] = [];
  const note = (rule: string, detail: string) => notes.push({ rule, detail });

  // Bước 2 – nguồn: chỉ giữ URL công cụ đã trả về; fetched_at do server ghi.
  const sources = input.sources
    .filter((s) => {
      const ok = ledger.has(s.url);
      if (!ok) note("nguon", `Bỏ nguồn không do công cụ trả về: ${s.url}`);
      return ok;
    })
    .map((s) => ({ ...s, fetched_at: ledger.fetchedAt(s.url)! }));
  const validIds = new Set(sources.map((s) => s.id));
  const keepIds = (ids: string[]) => ids.filter((id) => validIds.has(id));
  const urlOf = (id: string) => sources.find((s) => s.id === id)?.url;
  /** Id nguồn của một URL đã đọc; chưa có trong danh sách thì thêm (giờ đọc do server ghi). */
  const ensureSource = (url: string, title: string, kind: Source["kind"] = "san"): string | undefined => {
    const hit = sources.find((s) => Ledger.key(s.url) === Ledger.key(url));
    if (hit) return hit.id;
    const at = ledger.fetchedAt(url);
    if (!at) return undefined;
    const src: Source = { id: `s${sources.length + 1}`, title, url, kind, fetched_at: at };
    while (validIds.has(src.id)) src.id = `${src.id}b`;
    sources.unshift(src);
    validIds.add(src.id);
    return src.id;
  };

  // Sàn và URL sản phẩm gốc do server biết từ link: không để model đổi.
  const product = { ...input.product, platform: opts.platform ?? input.product.platform ?? "khac", url: opts.productUrl ?? input.product.url };
  if (opts.nameOnly) {
    // Gõ tên: không có "món gốc". Model hay lấy một nơi bán làm món gốc → nơi đó biến mất khỏi danh sách nơi mua (thấy 01/12).
    delete product.url;
    delete product.price;
  }
  // Giá sản phẩm gốc: phải chứng minh được bằng URL sản phẩm.
  if (product.price && !(product.url && (ledger.priceProven(product.url, product.price.vnd) || (opts.offerUrl && ledger.priceProven(opts.offerUrl, product.price.vnd))))) {
    note("gia", `Bỏ giá sản phẩm ${product.price.vnd} vì không có trong dữ liệu đã đọc`);
    delete product.price;
  }
  if (product.url && !ledger.has(product.url)) delete product.url;
  const offerUrl = product.url ? (opts.offerUrl ?? product.url) : undefined;
  const offer = offerUrl ? ledger.offer(offerUrl) : undefined;
  // Điểm, số đánh giá, đã bán của món gốc: chỉ lấy từ dữ liệu công cụ, không lấy số model ghi.
  product.rating = offer?.rating;
  product.rating_count = offer?.review_count;
  product.sold = offer?.sold;
  // Ảnh sản phẩm (TryOn, docs/02 mục 14.3): chỉ ảnh công cụ đã trả về cho trang gốc, không lấy URL model viết.
  if (opts.productImages?.length) product.image_urls = opts.productImages;
  else delete product.image_urls;
  if (offerUrl) {
    if (offer?.tier) product.seller_tier = offer.tier;
  } else {
    // Gõ tên, không có trang gốc: không có "người bán" của món gốc (model hay điền nơi bán vừa tìm được).
    delete product.seller_name;
    delete product.seller_tier;
  }
  const proofOf = (id: string) => {
    const u = urlOf(id);
    return Boolean(u && (mallProof(ledger, u) || (offerUrl && product.url && Ledger.key(u) === Ledger.key(product.url) && mallProof(ledger, offerUrl))));
  };

  // Bước 3, 4 – chỗ rẻ hơn: URL có trong sổ, giá chứng minh được, so khớp chắc chắn, tier ≤ 3 do server tính, rẻ hơn giá gốc.
  const cheaper: Cheaper[] = [];
  for (const c of input.cheaper) {
    if (!ledger.has(c.url)) {
      note("re_hon", `Bỏ ${c.url}: URL không do công cụ trả về`);
      continue;
    }
    if (!ledger.priceProven(c.url, c.price.vnd)) {
      note("re_hon", `Bỏ ${c.url}: giá ${c.price.vnd} không có trong dữ liệu đã đọc`);
      continue;
    }
    if (ledger.match(c.url) !== "chac_chan") {
      note("re_hon", `Bỏ ${c.url}: chưa so khớp chắc chắn là cùng món`);
      continue;
    }
    const tier = ledger.offer(c.url)?.tier;
    if (!tier || tier > 3) {
      note("re_hon", `Bỏ ${c.url}: không xác định được người bán uy tín`);
      continue;
    }
    if (product.price && c.price.vnd >= product.price.vnd) {
      note("re_hon", `Bỏ ${c.url}: không rẻ hơn giá gốc`);
      continue;
    }
    const sid = sources.find((s) => Ledger.key(s.url) === Ledger.key(c.url))?.id ?? c.source_id;
    if (!validIds.has(sid)) {
      note("re_hon", `Bỏ ${c.url}: thiếu nguồn`);
      continue;
    }
    // Nhãn Mall trong "vì sao tin được" phải có bằng chứng; không có thì dùng nhãn theo mức tin cậy server tính.
    let trust = plainText(c.trust_reason);
    if (claimsMall(trust) && !mallProof(ledger, c.url)) {
      note("nhan_sua", `Đổi "${trust}" thành "${TIER_TRUST[tier as 1 | 2 | 3]}": không có bằng chứng gian hàng chính hãng`);
      trust = TIER_TRUST[tier as 1 | 2 | 3];
    }
    cheaper.push({ ...c, tier: tier as 1 | 2 | 3, source_id: sid, trust_reason: trust });
  }
  cheaper.sort((a, b) => a.tier - b.tier || a.price.vnd - b.price.vnd);

  // Bước 5 – lý do, dấu hiệu, món thay thế: bỏ mục không còn nguồn hợp lệ.
  // Câu có số tiền / số sao / số đánh giá thì số đó phải có trong nguồn câu ấy trỏ tới; câu nhận "Mall" phải có bằng chứng.
  const checked = (where: string) => (r: { text: string; source_ids: string[] }) => {
    const bad = unprovenPrices(r.text, r.source_ids, sources, ledger, product.price?.vnd);
    if (bad.length) {
      note("gia", `Bỏ ${where} có giá ${bad.join(", ")} không có trong nguồn: ${r.text.slice(0, 80)}`);
      return false;
    }
    const stats = unprovenStats(r.text, r.source_ids, sources, ledger, opts.reviewsRead);
    if (stats.length) {
      note("sao", `Bỏ ${where} có ${stats.join(", ")} không khớp nguồn: ${r.text.slice(0, 80)}`);
      return false;
    }
    if (claimsMall(r.text) && !r.source_ids.some(proofOf)) {
      note("mall", `Bỏ ${where} nhận gian hàng chính hãng / Mall không có bằng chứng: ${r.text.slice(0, 80)}`);
      return false;
    }
    return true;
  };
  const withSources = <T extends { source_ids: string[] }>(list: T[]) => list.map((r) => ({ ...r, source_ids: keepIds(r.source_ids) })).filter((r) => r.source_ids.length > 0);
  const reasons = withSources(input.reasons).filter(checked("lý do"));
  const insight = input.insight
    ? {
        pros: withSources(input.insight.pros).filter(checked("điểm mạnh")).slice(0, LIMITS.insightItemsMax).map((r) => ({ ...r, text: plainText(r.text) })),
        cons: withSources(input.insight.cons).filter(checked("điểm cần lưu ý")).slice(0, LIMITS.insightItemsMax).map((r) => ({ ...r, text: plainText(r.text) })),
        best_for: input.insight.best_for ? [...plainText(input.insight.best_for)].slice(0, LIMITS.bestForMaxChars).join("") || undefined : undefined,
      }
    : undefined;
  const scam_signals: ScamSignal[] = input.scam_signals.map((s) => ({ ...s, source_ids: keepIds(s.source_ids) })).filter((s) => s.source_ids.length > 0);
  // Thực phẩm chức năng / thuốc: không gợi ý món khác (không phải việc của TuTin khuyên dùng sản phẩm sức khỏe).
  const health = isHealthProduct(input.product.name);
  if (health && input.alternatives.length) note("thay_the", "Bỏ món thay thế cho sản phẩm sức khỏe");
  const alternatives = (health ? [] : input.alternatives)
    .map((a) => ({ ...a, source_ids: keepIds(a.source_ids), url: a.url && ledger.has(a.url) ? a.url : undefined }))
    .filter((a) => a.source_ids.length > 0)
    .map((a) => (a.price && !(a.url && ledger.priceProven(a.url, a.price.vnd)) ? { ...a, price: undefined } : a));

  // Gợi ý mức nặng (hứa chữa bệnh, kéo chuyển khoản ngoài sàn) mà agent bỏ qua: vẫn gắn, nguồn là trang gốc (sàn an toàn).
  // Gợi ý mức vừa / nhẹ chỉ là gợi ý: agent quyết có dùng hay không.
  const hintSrc = offerUrl ? { url: product.url ?? offerUrl, title: product.name, kind: "san" as const } : opts.hintSource;
  if (hintSrc) {
    for (const h of opts.hints ?? []) {
      if (h.severity !== "nang" || scam_signals.some((s) => s.code === h.code)) continue;
      const sid = ensureSource(hintSrc.url, hintSrc.title, hintSrc.kind);
      if (!sid) continue;
      scam_signals.push({ ...h, source_ids: [sid] });
      note("goi_y", `Agent bỏ qua dấu hiệu nặng hệ thống thấy: ${h.evidence}`);
    }
  }

  // F7 – loại shop: Mall / gian hàng chính hãng phải có bằng chứng (Tiki Trading, nhãn chính hãng Tiki, chữ trên trang);
  // nhà bán lẻ lớn phải nằm trong danh sách retailers.ts (tier 1–2 do server tính).
  let shop: ShopCheck | undefined;
  if (input.shop && offerUrl) {
    let type: ShopType = input.shop.type;
    let reason = plainText(input.shop.reason);
    const tier = offer?.tier;
    if (type === "mall_chinh_hang" && !mallProof(ledger, offerUrl) && !(product.url && mallProof(ledger, product.url))) {
      type = tier === 2 ? "nha_ban_le_lon" : "khong_ro";
      reason = type === "nha_ban_le_lon" ? "Nhà bán lẻ lớn TuTin theo dõi; chưa thấy bằng chứng gian hàng chính hãng" : "Chưa thấy bằng chứng gian hàng chính hãng trong dữ liệu TuTin đọc";
      note("mall", `Hạ loại shop: không có bằng chứng gian hàng chính hãng (${input.shop.reason.slice(0, 60)})`);
    } else if (type === "nha_ban_le_lon" && !(tier && tier <= 2)) {
      type = "khong_ro";
      reason = "Người bán không nằm trong danh sách nhà bán lẻ lớn TuTin theo dõi";
      note("mall", "Hạ loại shop: không phải nhà bán lẻ lớn");
    }
    let ids = keepIds(input.shop.source_ids);
    if (!ids.length) {
      const sid = ensureSource(product.url ?? offerUrl, product.name);
      ids = sid ? [sid] : [];
    }
    shop = { type, reason: clipChars(reason, 160), source_ids: ids };
  }

  // Điểm trên sàn do code viết từ dữ liệu có cấu trúc; model chỉ tóm tắt review độc lập.
  const on_platform = offer?.rating && offer.review_count ? `${star(offer.rating)} / ${offer.review_count.toLocaleString("de-DE")} đánh giá` : undefined;
  // "Review độc lập" phải trỏ tới bài review / báo, không phải trang bán (model hay tóm tắt đánh giá Tiki rồi gọi là độc lập).
  const summaryIds = keepIds(input.review_insight?.source_ids ?? []).filter((id) => {
    const src = sources.find((x) => x.id === id);
    return Boolean(src && (src.kind === "review_doc_lap" || src.kind === "bao") && !ledger.offer(src.url));
  });
  const independent_summary = input.review_insight?.independent_summary && summaryIds.length ? plainText(input.review_insight.independent_summary) : undefined;
  const platformId = on_platform && offerUrl ? ensureSource(product.url ?? offerUrl, product.name) : undefined;
  const reviewIds = [...new Set([...(independent_summary ? summaryIds : []), ...(platformId ? [platformId] : [])])];
  const review_insight = reviewIds.length ? { on_platform: platformId ? on_platform : undefined, independent_summary, source_ids: reviewIds } : undefined;

  // Câu hỏi cho shop: không được chứa link hay số tiền (câu hỏi không có nguồn nên không được mang dữ kiện).
  const seller_questions = input.seller_questions
    .map((q) => clipChars(plainText(q), 220))
    .filter((q) => !/https?:\/\/|www\./i.test(q) && !new RegExp(MONEY.source, "iu").test(q))
    .slice(0, 3);

  // Bước 6 – kết luận.
  let verdict = input.verdict;
  const severe = scam_signals.some((s) => s.severity === "nang");
  if (severe && verdict === "nen_mua") {
    note("ket_luan", "Có dấu hiệu nặng: hạ nen_mua → can_nhac");
    verdict = "can_nhac";
  }
  if (reasons.length === 0 && !severe && verdict !== "chua_du_du_lieu") {
    note("ket_luan", "Không còn lý do có nguồn → chua_du_du_lieu");
    verdict = "chua_du_du_lieu";
  }
  let headline = clipWords(plainText(input.headline), LIMITS.headlineMaxChars);
  // Gõ tên / ảnh chụp (không có trang gốc): "Nên mua" mà không còn nơi mua nào đã kiểm (cùng món, giá có nguồn) thì phiếu
  // không có nút mua, chỉ có "Gửi người thân" (bản thật 03/12: "Đáng mua ở Tiki Trading" cho món agent tự tìm, chưa so khớp).
  if (verdict === "nen_mua" && !product.url && cheaper.length === 0) {
    note("ket_luan", "Gõ tên: nen_mua mà cheaper rỗng (không có nơi uy tín bán đúng món đã kiểm) → can_nhac");
    verdict = "can_nhac";
    headline = "Chưa xác minh được nơi bán uy tín đúng món này, xem lý do bên dưới";
  }

  // Headline không có nguồn riêng: số tiền / sao / nhãn Mall phải khớp một nguồn nào đó; không thì thay câu trung tính.
  const allIds = sources.map((s) => s.id);
  const headBad = [
    ...unprovenPrices(headline, allIds, sources, ledger, product.price?.vnd).map((v) => `giá ${v}`),
    ...unprovenStats(headline, allIds, sources, ledger, opts.reviewsRead),
    ...(claimsMall(headline) && !allIds.some(proofOf) ? ["nhãn Mall"] : []),
  ];
  if (headBad.length) {
    note(headBad.includes("nhãn Mall") ? "mall" : "sao", `Headline có ${headBad.join(", ")} không có bằng chứng: ${headline}`);
    headline = `${VERDICT_LABEL[verdict]} – xem lý do bên dưới`;
  }

  const partial = opts.partial ?? false;
  const result = CheckResult.parse({
    mode: "tham_dinh",
    partial,
    product,
    verdict,
    headline,
    reasons: reasons.slice(0, LIMITS.reasonsMax).map((r) => ({ ...r, text: plainText(r.text) })),
    scam_signals: scam_signals.map((x) => ({ ...x, evidence: plainText(x.evidence) })),
    review_insight,
    insight: insight && (insight.pros.length || insight.cons.length) ? insight : undefined,
    cheaper: cheaper.slice(0, LIMITS.cheaperMax),
    alternatives: alternatives.slice(0, LIMITS.alternativesMax).map((a) => ({ ...a, why_better: plainText(a.why_better) })),
    seller_questions: seller_questions.length ? seller_questions : undefined,
    shop,
    sources,
    confidence: partial || verdict === "chua_du_du_lieu" ? "thap" : input.confidence,
  });
  return { result, notes };
}

// ---- Nhãn Mall / gian hàng chính hãng (F7) ----
// Từ "mạnh" mới tính là nhận Mall. "Chính hãng" đứng một mình không tính: tên shop nào cũng ghi.
const MALL_TERMS = /\b(shopee mall|lazmall|mall|official store|gian hang chinh hang|nha phan phoi chinh thuc|dai ly uy quyen)\b/g;
// Câu phủ định / tự nhận ngay trước từ khóa (trong cùng vế câu): "không phải gian hàng chính hãng", "tự ghi 'Mall'".
const NOT_A_CLAIM = /\b(khong|chua|tu nhan|tu ghi|ghi la|nhan la|tu xung)\b[^.;!?,]{0,20}$/;

/** Câu có nhận là Mall / gian hàng chính hãng không (bỏ câu phủ định và câu nói shop tự nhận). */
export function claimsMall(text: string): boolean {
  const t = stripVi(text).toLowerCase();
  for (const m of t.matchAll(MALL_TERMS)) {
    if (!NOT_A_CLAIM.test(t.slice(Math.max(0, m.index - 30), m.index))) return true;
  }
  return false;
}

// Chữ "Mall / LazMall / Official Store" trên trang chỉ là bằng chứng khi trang thuộc sàn (sàn cấp nhãn, spec F7 "Sàn khác").
// Web riêng tự ghi "đại lý ủy quyền" trên trang của chính nó thì không tính: shop lừa hay ghi vậy.
const MARKETPLACE = /(^|\.)(lazada\.vn|shopee\.vn|tiki\.vn|tiktok\.com|sendo\.vn)$/;
const onMarketplace = (url: string) => {
  try {
    return MARKETPLACE.test(new URL(url).hostname.toLowerCase());
  } catch {
    return false;
  }
};

/** Sổ có bằng chứng gian hàng chính hãng cho URL này: Tiki Trading / trang hãng (tier 1), nhãn chính hãng Tiki, hoặc chữ trên trang của sàn. */
export function mallProof(ledger: Ledger, url: string): boolean {
  const o = ledger.offer(url);
  if (o?.tier === 1 || o?.authentic) return true;
  if (!onMarketplace(url)) return false;
  const text = ledger.pages.get(Ledger.key(url));
  return Boolean(text && claimsMall(text));
}

// Nhóm hàng sức khỏe (từ seller-questions.ts cũ). Mỹ phẩm xét trước: "kem dưỡng collagen" là mỹ phẩm.
const COSMETIC = /\b(kem (duong|chong nang|tri|nen|mat)|serum|toner|sua rua mat|tay trang|son (moi|kem|duong|li|thoi)|mat na|nuoc hoa|my pham|duong da|duong am|tinh chat|dau goi|sua tam)\b/;
const HEALTH = /\b(vien uong|thuc pham (bao ve|chuc nang)|tpcn|vitamin|collagen|omega|canxi|bo gan|giam can|sua (bot|cong thuc|tang chieu cao)|men vi sinh|thao duoc|dong trung|nhan sam|hong sam|tinh dau ca|glucosamine|thuc pham bo sung|tri (benh|dut diem))\b/;

export function isHealthProduct(name: string): boolean {
  const n = normalize(name);
  return !COSMETIC.test(n) && HEALTH.test(n);
}

// ---- Số sao / số đánh giá trong chữ ----
const STAR = /(\d)[,.](\d)\s*(?:★|⭐|sao\b)/gu;
const COUNT = /(\d{1,3}(?:\.\d{3})+|\d+)\s*(?:lượt\s+)?(?:đánh giá|review|nhận xét)/giu;

/**
 * Số sao ("4,8★") và số đánh giá ("2.300 đánh giá") trong câu không khớp dữ liệu của nguồn câu đó trỏ tới.
 * Số đánh giá nhỏ hơn hoặc bằng số đánh giá TuTin đã đọc ("3 đánh giá chê pin") là đếm một phần → hợp lệ.
 */
export function unprovenStats(text: string, ids: string[], sources: { id: string; url: string }[], ledger: Ledger, reviewsRead = 0): string[] {
  const offers = ids
    .map((id) => sources.find((s) => s.id === id)?.url)
    .map((u) => (u ? ledger.offer(u) : undefined))
    .filter((o): o is NonNullable<typeof o> => Boolean(o));
  const out: string[] = [];
  for (const m of text.matchAll(STAR)) {
    const v = Number(`${m[1]}.${m[2]}`);
    if (!offers.some((o) => o.rating !== undefined && Math.abs(o.rating - v) <= 0.051)) out.push(`${m[1]},${m[2]}★`);
  }
  for (const m of text.matchAll(COUNT)) {
    const n = Number(m[1].replace(/\./g, ""));
    if (reviewsRead > 0 && n <= reviewsRead) continue;
    if (!offers.some((o) => o.review_count !== undefined && Math.abs(o.review_count - n) <= Math.max(1, o.review_count * 0.02))) out.push(`${m[1]} đánh giá`);
  }
  return out;
}

const MONEY = /(\d{1,3}(?:\.\d{3})+)\s*(?:đ|₫|đồng|vnđ|vnd)(?![\p{L}])/giu;

/** Số tiền trong câu (dạng "2.490.000 đ") không chứng minh được bằng nguồn câu đó trỏ tới. */
export function unprovenPrices(text: string, ids: string[], sources: { id: string; url: string }[], ledger: Ledger, productPrice?: number): number[] {
  const urls = ids.map((id) => sources.find((s) => s.id === id)?.url).filter((u): u is string => Boolean(u));
  const known: number[] = productPrice ? [productPrice] : [];
  for (const u of urls) {
    const o = ledger.offer(u);
    if (o?.price_vnd) known.push(o.price_vnd);
    if (o?.max_price_vnd) known.push(o.max_price_vnd);
  }
  const out: number[] = [];
  for (const m of text.matchAll(MONEY)) {
    const v = Number(m[1].replace(/\./g, ""));
    if (urls.some((u) => ledger.priceProven(u, v))) continue;
    if (known.some((k) => Math.abs(k - v) <= k * 0.01)) continue;
    // Chênh lệch giữa hai giá đã biết ("rẻ hơn 200.000 đ").
    if (known.some((a) => known.some((b) => a > b && Math.abs(a - b - v) <= Math.max(1_000, v * 0.01)))) continue;
    out.push(v);
  }
  return out;
}

/** Cắt chữ ở ranh giới từ, thêm "…" (không cắt giữa chữ: "rẻ nhất trong cá" – thấy 01/12). */
export function clipWords(s: string, max: number): string {
  const chars = [...s];
  if (chars.length <= max) return s;
  const cut = chars.slice(0, max - 1).join("");
  const i = cut.lastIndexOf(" ");
  return `${(i > max * 0.6 ? cut.slice(0, i) : cut).replace(/[\s,.:;–-]+$/, "")}…`;
}
