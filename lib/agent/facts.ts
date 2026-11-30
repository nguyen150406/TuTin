import { LIMITS, type CheckResult, type Confidence, type Reason, type Source } from "@/lib/schema/check";
import { Ledger, type StructuredOffer } from "./ledger";
import type { VerifyNote } from "./verify";

// Bổ sung kết quả bằng dữ liệu code đã kiểm (chạy sau verify, chỉ cho thẩm định):
// 1. "Nơi mua uy tín": mọi nơi tier 1–3 bán đúng món có giá, kể cả nơi model quên ghi.
// 2. Lý do dựng từ số liệu (giá ở các nơi, điểm đánh giá) khi model viết chưa đủ 3 lý do.
// 3. Hiệu chỉnh: "Nên mua" phải có ít nhất một nơi uy tín bán đúng món có giá; độ tin cậy theo số nguồn.

const TRUST: Record<1 | 2 | 3, string> = { 1: "Trang hãng hoặc gian hàng chính hãng", 2: "Nhà bán lẻ lớn", 3: "Shop nhiều đánh giá tốt" };
const vnd = (n: number) => `${n.toLocaleString("de-DE")} đ`;
const star = (n: number) => `${n.toLocaleString("vi-VN", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}★`;
const RANK: Record<Confidence, number> = { thap: 0, vua: 1, cao: 2 };

function hostLabel(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

function sellerLabel(o: StructuredOffer): string {
  if (o.source === "tiki") return o.seller && !/^tiki/i.test(o.seller) ? `${o.seller} trên Tiki` : "Tiki";
  return o.seller ?? hostLabel(o.url);
}

/** Id nguồn của một URL trong sổ; chưa có trong danh sách nguồn thì thêm (giờ đọc do server ghi). */
function sourceId(result: CheckResult, ledger: Ledger, o: StructuredOffer): string | undefined {
  const k = Ledger.key(o.url);
  const hit = result.sources.find((s) => Ledger.key(s.url) === k);
  if (hit) return hit.id;
  const at = ledger.fetchedAt(o.url);
  if (!at) return undefined;
  let id = `s${result.sources.length + 1}`;
  while (result.sources.some((s) => s.id === id)) id = `${id}b`;
  const kind: Source["kind"] = o.source === "tiki" ? "san" : o.tier === 1 ? "hang" : "nha_ban_le";
  result.sources.push({ id, title: o.name ?? sellerLabel(o), url: o.url, kind, fetched_at: at });
  return id;
}

/** Nơi bán đúng món (so khớp chắc chắn) có giá, không tính trang sản phẩm gốc. */
function sameProduct(ledger: Ledger, productUrl?: string): StructuredOffer[] {
  const orig = productUrl ? Ledger.key(productUrl) : undefined;
  return [...ledger.offers.values()].filter((o) => o.price_vnd && ledger.match(o.url) === "chac_chan" && Ledger.key(o.url) !== orig);
}

export function strengthen(result: CheckResult, ledger: Ledger): VerifyNote[] {
  const notes: VerifyNote[] = [];
  const p = result.product;
  const same = sameProduct(ledger, p.url);

  // 1. Nơi mua uy tín (hoặc rẻ hơn giá gốc).
  for (const o of same) {
    if (!o.tier || o.tier > 3 || !o.price_vnd) continue;
    if (p.price && o.price_vnd >= p.price.vnd) continue;
    if (result.cheaper.some((c) => Ledger.key(c.url) === Ledger.key(o.url))) continue;
    const sid = sourceId(result, ledger, o);
    if (!sid) continue;
    result.cheaper.push({ seller: sellerLabel(o), tier: o.tier as 1 | 2 | 3, price: { vnd: o.price_vnd }, url: o.url, trust_reason: TRUST[o.tier as 1 | 2 | 3], source_id: sid });
  }
  result.cheaper.sort((a, b) => a.price.vnd - b.price.vnd || a.tier - b.tier);
  result.cheaper = result.cheaper.slice(0, LIMITS.cheaperMax);

  // 2. Lý do từ số liệu.
  const cited = new Set(result.reasons.flatMap((r) => r.source_ids));
  const add = (r: Reason) => {
    if (result.reasons.length >= LIMITS.reasonsMax) return;
    if (r.source_ids.every((id) => cited.has(id))) return; // model đã nói từ đúng nguồn này
    result.reasons.push(r);
    r.source_ids.forEach((id) => cited.add(id));
  };
  if (!p.price && result.cheaper.length > 0) {
    const list = result.cheaper;
    const lo = list[0];
    const hi = list[list.length - 1];
    if (list.length === 1) add({ text: `${lo.seller} (${lo.trust_reason.toLowerCase()}) đang bán đúng món này giá ${vnd(lo.price.vnd)}.`, source_ids: [lo.source_id] });
    else if (hi.price.vnd - lo.price.vnd < lo.price.vnd * 0.02) add({ text: `${list.length} nơi uy tín đều bán đúng món này khoảng ${vnd(lo.price.vnd)}: giá đang ổn định.`, source_ids: list.map((c) => c.source_id) });
    else
      add({
        text: `So ${list.length} nơi uy tín: rẻ nhất ${vnd(lo.price.vnd)} ở ${lo.seller}, đắt nhất ${vnd(hi.price.vnd)} ở ${hi.seller} (chênh ${vnd(hi.price.vnd - lo.price.vnd)}).`,
        source_ids: [lo.source_id, hi.source_id],
      });
  }
  // Điểm đánh giá của đúng món ở nơi có nhiều đánh giá nhất (không lặp điểm đã hiện ở đầu thẻ).
  if (!p.rating) {
    const rated = same.filter((o) => o.rating && (o.review_count ?? 0) >= 20).sort((a, b) => (b.review_count ?? 0) - (a.review_count ?? 0))[0];
    const sid = rated && sourceId(result, ledger, rated);
    if (rated && sid) {
      const where = rated.source === "tiki" ? "Tiki" : sellerLabel(rated);
      const sold = rated.sold && rated.sold >= 50 ? `, đã bán ${rated.sold.toLocaleString("de-DE")}` : "";
      const text =
        rated.rating! >= 4
          ? `Trên ${where}, món này được ${star(rated.rating!)} từ ${rated.review_count!.toLocaleString("de-DE")} đánh giá${sold}.`
          : `Trên ${where}, món này chỉ được ${star(rated.rating!)} từ ${rated.review_count!.toLocaleString("de-DE")} đánh giá: khá thấp.`;
      add({ text, source_ids: [sid] });
    }
  }

  // 3. Hiệu chỉnh kết luận và độ tin cậy.
  const severe = result.scam_signals.some((s) => s.severity === "nang");
  // Mỹ phẩm không có mã mẫu nên so khớp tối đa "khá chắc": vẫn tính là có nơi uy tín bán (không vào danh sách nơi mua).
  const likely = [...ledger.offers.values()].some((o) => o.price_vnd && o.tier && o.tier <= 2 && ledger.match(o.url) === "kha_chac");
  if (result.verdict === "nen_mua" && !p.price && result.cheaper.length === 0 && !likely) {
    notes.push({ rule: "ket_luan", detail: "Nên mua nhưng chưa có nơi uy tín nào bán đúng món có giá → can_nhac" });
    result.verdict = "can_nhac";
    result.headline = "Chưa thấy nơi uy tín bán đúng món này để so giá, bạn nên xem thêm";
  }
  if (!severe && result.verdict !== "chua_du_du_lieu") {
    const hosts = new Set(result.sources.map((s) => hostLabel(s.url))).size;
    const priced = (p.price ? 1 : 0) + new Set(same.map((o) => hostLabel(o.url))).size;
    const cap: Confidence = hosts >= 3 && priced >= 2 ? "cao" : hosts >= 2 ? "vua" : "thap";
    if (RANK[result.confidence] > RANK[cap]) {
      notes.push({ rule: "tin_cay", detail: `Hạ độ tin cậy ${result.confidence} → ${cap} (${hosts} nguồn, ${priced} giá đúng món)` });
      result.confidence = cap;
    }
  }
  return notes;
}
