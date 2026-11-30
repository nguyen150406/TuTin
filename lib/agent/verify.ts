import { z } from "zod";
import { Alternative, Category, Cheaper, CheckResult, Confidence, LIMITS, Platform, Product, ProductInsight, Reason, ReviewInsight, ScamSignal, Source } from "@/lib/schema/check";
import { Ledger } from "./ledger";
import type { RuleSignal } from "./scam-rules";
import { questionGroup } from "./seller-questions";

// Bước tự kiểm chứng bằng code (SAA-24, docs/02 mục 6). Chạy sau khi agent gọi submit_result.

/**
 * Đầu vào submit_result: như CheckResult nhưng server tự điền mode, partial, fetched_at.
 * Mảng có thể rỗng thì cho bỏ trống (mặc định []): model hay quên, và Groq từ chối cả lời gọi nếu thiếu trường bắt buộc.
 */
// seller_questions do code soạn (seller-questions.ts), không để model viết → không gửi trong schema.
export const SubmitInput = CheckResult.omit({ mode: true, partial: true, sources: true, seller_questions: true }).extend({
  // Sàn do server biết từ link; loại hàng không rõ thì "khac".
  product: Product.extend({ platform: Platform.optional(), category: Category.default("khac") }),
  // Model hay quên reasons / sources / confidence → Groq từ chối cả lời gọi (thấy trên bản thật 30/11). Thiếu thì verify tự hạ kết luận.
  reasons: z.array(Reason).default([]),
  sources: z.array(Source.omit({ fetched_at: true })).default([]),
  confidence: Confidence.default("thap"),
  scam_signals: z.array(ScamSignal).default([]),
  cheaper: z.array(Cheaper).default([]),
  alternatives: z.array(Alternative).default([]),
  // Điểm sau khi bỏ review đáng ngờ và câu soi review do code tính (review-check.ts, SAA-29).
  review_insight: ReviewInsight.omit({ adjusted_rating: true, checked: true }).optional(),
  insight: ProductInsight.extend({ pros: z.array(Reason).default([]), cons: z.array(Reason).default([]) }).optional(),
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
  const keepWithUrl = (k: string) => {
    if (Array.isArray(o[k])) o[k] = (o[k] as unknown[]).filter((x) => !x || typeof x !== "object" || isHttpUrl((x as { url?: unknown }).url));
  };
  keepWithUrl("sources");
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

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export function verify(input: SubmitInput, ledger: Ledger, opts: { partial?: boolean; platform?: Platform; productUrl?: string; nameOnly?: boolean; ruleSignals?: RuleSignal[]; productImages?: string[] } = {}): { result: CheckResult; notes: VerifyNote[] } {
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

  // Giá sản phẩm gốc: phải chứng minh được bằng URL sản phẩm.
  // Sàn và URL sản phẩm gốc do server biết từ link: không để model đổi.
  const product = { ...input.product, platform: opts.platform ?? input.product.platform ?? "khac", url: opts.productUrl ?? input.product.url };
  if (opts.nameOnly) {
    // Gõ tên: không có "món gốc". Model hay lấy một nơi bán làm món gốc → nơi đó biến mất khỏi danh sách nơi mua (thấy 01/12).
    delete product.url;
    delete product.price;
    delete product.rating;
    delete product.rating_count;
  }
  if (product.price && !(product.url && ledger.priceProven(product.url, product.price.vnd))) {
    note("gia", `Bỏ giá sản phẩm ${product.price.vnd} vì không có trong dữ liệu đã đọc`);
    delete product.price;
  }
  if (product.url && !ledger.has(product.url)) delete product.url;
  // Ảnh sản phẩm (TryOn, docs/02 mục 14.3): chỉ ảnh công cụ đã trả về cho trang gốc, không lấy URL model viết.
  if (opts.productImages?.length) product.image_urls = opts.productImages;
  else delete product.image_urls;
  if (product.url) {
    const tier = ledger.offer(product.url)?.tier;
    if (tier) product.seller_tier = tier;
  } else {
    // Gõ tên, không có trang gốc: không có "người bán" của món gốc (model hay điền nơi bán vừa tìm được).
    delete product.seller_name;
    delete product.seller_tier;
  }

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
    cheaper.push({ ...c, tier: tier as 1 | 2 | 3, source_id: sid });
  }
  cheaper.sort((a, b) => a.tier - b.tier || a.price.vnd - b.price.vnd);

  // Bước 5 – lý do, dấu hiệu, món thay thế: bỏ mục không còn nguồn hợp lệ.
  // Câu có số tiền thì số đó phải có trong nguồn câu ấy trỏ tới (hoặc là chênh lệch giữa hai giá đã biết).
  const priced = (where: string) => (r: { text: string; source_ids: string[] }) => {
    const bad = unprovenPrices(r.text, r.source_ids, sources, ledger, product.price?.vnd);
    if (bad.length) note("gia", `Bỏ ${where} có giá ${bad.join(", ")} không có trong nguồn: ${r.text.slice(0, 80)}`);
    return bad.length === 0;
  };
  const withSources = <T extends { source_ids: string[] }>(list: T[]) => list.map((r) => ({ ...r, source_ids: keepIds(r.source_ids) })).filter((r) => r.source_ids.length > 0);
  const reasons = withSources(input.reasons).filter(priced("lý do"));
  const insight = input.insight
    ? {
        pros: withSources(input.insight.pros).filter(priced("điểm mạnh")).slice(0, LIMITS.insightItemsMax).map((r) => ({ ...r, text: plainText(r.text) })),
        cons: withSources(input.insight.cons).filter(priced("điểm cần lưu ý")).slice(0, LIMITS.insightItemsMax).map((r) => ({ ...r, text: plainText(r.text) })),
        best_for: input.insight.best_for ? [...plainText(input.insight.best_for)].slice(0, LIMITS.bestForMaxChars).join("") || undefined : undefined,
      }
    : undefined;
  const scam_signals: ScamSignal[] = input.scam_signals.map((s) => ({ ...s, source_ids: keepIds(s.source_ids) })).filter((s) => s.source_ids.length > 0);
  // Thực phẩm chức năng / thuốc: không gợi ý món khác (không phải việc của TuTin khuyên dùng sản phẩm sức khỏe).
  const health = questionGroup(input.product.name, input.product.category) === "suc_khoe";
  if (health && input.alternatives.length) note("thay_the", "Bỏ món thay thế cho sản phẩm sức khỏe");
  const alternatives = (health ? [] : input.alternatives)
    .map((a) => ({ ...a, source_ids: keepIds(a.source_ids), url: a.url && ledger.has(a.url) ? a.url : undefined }))
    .filter((a) => a.source_ids.length > 0)
    .map((a) => (a.price && !(a.url && ledger.priceProven(a.url, a.price.vnd)) ? { ...a, price: undefined } : a));
  const review_insight = input.review_insight ? { ...input.review_insight, source_ids: keepIds(input.review_insight.source_ids) } : undefined;

  // Bước 7 – giá thấp bất thường: ≥ 3 giá đã kiểm chứng ở tier 1–2 của cùng món, giá gốc < 50% trung vị.
  const refPrices = [...ledger.offers.values()].filter(
    (o) => o.price_vnd && o.tier && o.tier <= 2 && ledger.match(o.url) === "chac_chan" && (!product.url || Ledger.key(o.url) !== Ledger.key(product.url)),
  );
  if (product.price && refPrices.length >= 3 && !scam_signals.some((s) => s.code === "gia_thap_bat_thuong")) {
    const med = median(refPrices.map((o) => o.price_vnd!));
    if (product.price.vnd < med * 0.5) {
      const ref = sources.find((s) => refPrices.some((o) => Ledger.key(o.url) === Ledger.key(s.url)));
      if (ref) {
        scam_signals.push({
          code: "gia_thap_bat_thuong",
          severity: "vua",
          evidence: `Giá ${product.price.vnd.toLocaleString("de-DE")} đ thấp hơn 50% giá trung vị ${Math.round(med).toLocaleString("de-DE")} đ ở nhà bán lẻ lớn`,
          source_ids: [ref.id],
        });
      }
    }
  }

  // Dấu hiệu code bắt bằng luật (SAA-30): luôn có trong kết quả, nguồn là trang sản phẩm gốc.
  if (opts.ruleSignals?.length && product.url) {
    let src = sources.find((s) => Ledger.key(s.url) === Ledger.key(product.url!));
    if (!src && ledger.fetchedAt(product.url)) {
      src = { id: `s${sources.length + 1}`, title: product.name, url: product.url, kind: "san", fetched_at: ledger.fetchedAt(product.url)! };
      while (sources.some((s) => s.id === src!.id)) src.id = `${src.id}b`;
      sources.unshift(src);
    }
    if (src) {
      for (const r of opts.ruleSignals) {
        const i = scam_signals.findIndex((s) => s.code === r.code);
        if (i >= 0) {
          // Giữ mức nặng hơn giữa luật và model.
          const rank = { nhe: 0, vua: 1, nang: 2 } as const;
          const severity = rank[r.severity] > rank[scam_signals[i].severity] ? r.severity : scam_signals[i].severity;
          scam_signals[i] = { ...scam_signals[i], severity, source_ids: [...new Set([...scam_signals[i].source_ids, src.id])] };
        } else scam_signals.push({ ...r, source_ids: [src.id] });
      }
    }
  }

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

  const partial = opts.partial ?? false;
  const headline = clipWords(plainText(input.headline), LIMITS.headlineMaxChars);
  const result = CheckResult.parse({
    mode: "tham_dinh",
    partial,
    product,
    verdict,
    headline,
    reasons: reasons.slice(0, LIMITS.reasonsMax).map((r) => ({ ...r, text: plainText(r.text) })),
    scam_signals: scam_signals.map((x) => ({ ...x, evidence: plainText(x.evidence) })),
    review_insight: review_insight && review_insight.source_ids.length ? review_insight : undefined,
    insight: insight && (insight.pros.length || insight.cons.length) ? insight : undefined,
    cheaper: cheaper.slice(0, LIMITS.cheaperMax).map((c) => ({ ...c, trust_reason: plainText(c.trust_reason) })),
    alternatives: alternatives.slice(0, LIMITS.alternativesMax).map((a) => ({ ...a, why_better: plainText(a.why_better) })),
    sources,
    confidence: partial || verdict === "chua_du_du_lieu" ? "thap" : input.confidence,
  });
  return { result, notes };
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
