import { describe, expect, it } from "vitest";
import type { CheckResult } from "@/lib/schema/check";
import type { TikiReview } from "@/lib/tools/tiki";
import { Ledger } from "./ledger";
import { attachReviewCheck, reviewItems, reviewSummaryText, summarizeReviews } from "./review-check";

const rv = (rating: number, content: string, purchased = true, date = "2026-11-01T08:00:00.000Z"): TikiReview => ({ rating, content, purchased, date });
const days = (n: number) => `2026-10-${String(n).padStart(2, "0")}T08:00:00.000Z`;
const TIKI = "https://tiki.vn/tai-nghe-p1.html";

const CLEAN5 = [5, 4, 5, 3, 4].map((r, i) => rv(r, `Đánh giá số ${i} nói về pin, âm thanh và cách đóng gói khá chi tiết`, true, days(i + 1)));

describe("reviewItems (F1): đánh số đánh giá, kèm gợi ý của code", () => {
  it("id r1…, chỉ nhận điểm 1–5, cắt chữ 200 ký tự", () => {
    const items = reviewItems([rv(5, "a".repeat(300)), rv(0, "không có điểm"), rv(4, "Âm bass ổn")]);
    expect(items.map((i) => i.id)).toEqual(["r1", "r2"]);
    expect(items[0].text).toHaveLength(200);
    expect(items[1]).toMatchObject({ rating: 4, purchased: true, hints: [] });
  });

  it("gợi ý: lặp nguyên văn, 5★ chung chung, chưa mua", () => {
    const items = reviewItems([
      rv(5, "Sản phẩm tuyệt vời, rất đáng tiền nhé mọi người", true, days(1)),
      rv(5, "Sản phẩm tuyệt vời, rất đáng tiền nhé mọi người!", true, days(2)),
      rv(5, "Tốt", true, days(3)),
      rv(4, "Nghe hay, kết nối nhanh với điện thoại", false, days(4)),
      rv(3, "Pin tụt nhanh hơn quảng cáo", true, days(5)),
    ]);
    expect(items.map((i) => i.hints)).toEqual([["lap_lai"], ["lap_lai"], ["chung_chung"], ["chua_mua"], []]);
  });

  it("chỉ chấm sao, không viết gì → không có gợi ý (người mua thật hay làm vậy); ví dụ đáng ngờ vẫn có chữ trích (bản thật 03/12)", () => {
    const items = reviewItems([rv(5, ""), rv(5, "  "), ...CLEAN5.slice(0, 3)]);
    expect(items[0].hints).toEqual([]);
    expect(items[1].hints).toEqual([]);
    const s = summarizeReviews(items, [{ id: "r1", dang_ngo: true, ly_do: "Không có nội dung" }])!;
    expect(s.flagged[0].quote).toBe("(chỉ chấm sao, không viết gì)");
  });

  it("gợi ý dồn ngày: ≥ 5 đánh giá và ≥ 30% số đã đọc cùng một ngày", () => {
    const same = Array.from({ length: 5 }, (_, i) => rv(5, `Hàng chuẩn, shop tư vấn nhiệt tình lần ${i} cảm ơn shop`, true, "2026-11-11T09:00:00.000Z"));
    const other = [rv(3, "Dùng được, không có gì đặc biệt", true, days(1)), rv(4, "Đóng gói cẩn thận, giao hơi chậm", true, days(2))];
    const items = reviewItems([...same, ...other]);
    expect(items.filter((i) => i.hints.includes("don_ngay"))).toHaveLength(5);
  });
});

describe("summarizeReviews (F1): điểm sau lọc tính từ nhãn của agent", () => {
  const items = reviewItems([
    rv(5, "Tuyệt vời, rất đáng tiền nhé mọi người", true, days(1)),
    rv(5, "Tuyệt vời, rất đáng tiền nhé mọi người", true, days(2)),
    rv(4, "Âm bass ổn, mic gọi điện hơi nhỏ", true, days(3)),
    rv(4, "Pin đủ dùng cả ngày, đeo lâu hơi mỏi", true, days(4)),
    rv(5, "Kết nối nhanh, nghe nhạc rõ, giá hợp lý", true, days(5)),
  ]);

  it("chỉ nhận id có thật; chữ trích do code chép, lý do lấy của agent", () => {
    const s = summarizeReviews(items, [
      { id: "r1", dang_ngo: true, ly_do: "Lặp nguyên văn với đánh giá khác" },
      { id: "r2", dang_ngo: true, ly_do: "Lặp nguyên văn" },
      { id: "r99", dang_ngo: true, ly_do: "id bịa" },
      { id: "r3", dang_ngo: false },
    ])!;
    expect(s).toMatchObject({ read: 5, suspicious: 2, avg_all: 4.6, adjusted_rating: 4.3, by: "agent" });
    expect(s.flagged).toEqual([
      { quote: "Tuyệt vời, rất đáng tiền nhé mọi người", why: "Lặp nguyên văn với đánh giá khác" },
      { quote: "Tuyệt vời, rất đáng tiền nhé mọi người", why: "Lặp nguyên văn" },
    ]);
  });

  it("agent không gắn nhãn → dùng gợi ý của code", () => {
    const s = summarizeReviews(items)!;
    expect(s).toMatchObject({ suspicious: 2, adjusted_rating: 4.3, by: "goi_y" });
    expect(s.flagged[0].why).toBe("Lặp lại nguyên văn");
  });

  it("agent gắn nhãn rỗng = không có đánh giá đáng ngờ", () => {
    expect(summarizeReviews(items, [])).toMatchObject({ suspicious: 0, adjusted_rating: 4.6, flagged: [], by: "agent" });
  });

  it("dưới 5 đánh giá → không tính", () => {
    expect(summarizeReviews(items.slice(0, 4))).toBeUndefined();
  });

  it("còn dưới 3 đánh giá sạch → không có điểm sau lọc; tối đa 3 ví dụ", () => {
    const labels = items.map((i) => ({ id: i.id, dang_ngo: true, ly_do: "x" }));
    const s = summarizeReviews(items, labels)!;
    expect(s.adjusted_rating).toBeUndefined();
    expect(s.flagged).toHaveLength(3);
  });
});

describe("reviewSummaryText", () => {
  it("có đánh giá đáng ngờ", () => {
    expect(reviewSummaryText({ read: 5, suspicious: 2, avg_all: 4.6, adjusted_rating: 4.3, flagged: [], by: "agent" })).toBe("Đọc 5 đánh giá trên Tiki · 2 đáng ngờ · bỏ ra thì 5 đánh giá này từ 4,6★ còn 4,3★");
  });
  // Điểm trung bình của mẫu đã đọc (tối đa 20 đánh giá nổi bật) khác điểm sàn (vd 4,3★ so với 4,8★ – bản thật 03/12).
  // Không đặt số của mẫu cạnh điểm sàn mà không nói rõ, kẻo người dùng tưởng lọc làm tụt điểm.
  it("không có đánh giá đáng ngờ: không in điểm của mẫu", () => {
    expect(reviewSummaryText({ read: 5, suspicious: 0, avg_all: 4.6, adjusted_rating: 4.6, flagged: [], by: "agent" })).toBe("Đọc 5 đánh giá trên Tiki · chưa thấy đánh giá đáng ngờ");
  });
  it("bỏ đánh giá đáng ngờ mà điểm không đổi (bản thật 03/12: \"từ 4,3★ còn 4,3★\") → nói điểm vẫn vậy", () => {
    expect(reviewSummaryText({ read: 20, suspicious: 1, avg_all: 4.32, adjusted_rating: 4.28, flagged: [], by: "agent" })).toBe("Đọc 20 đánh giá trên Tiki · 1 đáng ngờ · bỏ ra thì điểm của 20 đánh giá này vẫn 4,3★");
  });
  it("không đủ đánh giá sạch để tính điểm mới", () => {
    expect(reviewSummaryText({ read: 5, suspicious: 4, avg_all: 4.6, flagged: [], by: "agent" })).toBe("Đọc 5 đánh giá trên Tiki · 4 đáng ngờ");
  });
});

describe("attachReviewCheck", () => {
  const AT = "2026-12-03T00:00:00.000Z";
  const base = (): CheckResult => ({
    mode: "tham_dinh",
    partial: false,
    product: { name: "Tai nghe", platform: "tiki", category: "khac" },
    verdict: "nen_mua",
    headline: "Đáng mua",
    reasons: [],
    scam_signals: [],
    review_insight: { independent_summary: "Khen: pin lâu.", source_ids: ["s1"] },
    cheaper: [],
    alternatives: [],
    sources: [{ id: "s1", title: "Tinh tế", url: "https://tinhte.vn/x", kind: "review_doc_lap", fetched_at: AT }],
    confidence: "vua",
  });
  const ledger = () => {
    const l = new Ledger();
    l.addUrl(TIKI, "Tiki", AT);
    return l;
  };

  it("≥ 5 đánh giá: số liệu + câu tóm tắt, nguồn là trang Tiki, giữ tóm tắt review độc lập", () => {
    const r = base();
    attachReviewCheck(r, reviewItems(CLEAN5), [], TIKI, ledger());
    expect(r.review_insight).toMatchObject({ read: 5, suspicious: 0, avg_all: 4.2, adjusted_rating: 4.2, independent_summary: "Khen: pin lâu.", checked: "Đọc 5 đánh giá trên Tiki · chưa thấy đánh giá đáng ngờ" });
    const tiki = r.sources.find((s) => s.url === TIKI)!;
    expect(r.review_insight?.source_ids).toEqual(["s1", tiki.id]);
  });

  it("1–4 đánh giá: nói thật là chưa đủ để lọc", () => {
    const r = base();
    attachReviewCheck(r, reviewItems(CLEAN5.slice(0, 2)), undefined, TIKI, ledger());
    expect(r.review_insight?.checked).toBe("Mới đọc được 2 đánh giá trên Tiki, chưa đủ để lọc đánh giá ảo.");
    expect(r.review_insight?.read).toBe(2);
  });

  it("không có đánh giá / không có trang Tiki: nói thật là chưa đọc được nội dung đánh giá (không mâu thuẫn với điểm sao / số lượt ở lý do)", () => {
    const r = base();
    attachReviewCheck(r, [], undefined, undefined, ledger());
    // Bản thật 03/12: lý do ghi "4,7★ từ 1.657 đánh giá" mà ô này ghi "chưa đọc được đánh giá" → người xem tưởng TuTin nói sai.
    expect(r.review_insight?.checked).toBe("TuTin chưa đọc được nội dung đánh giá của người mua, nên chưa lọc được đánh giá ảo.");
    expect(r.review_insight?.source_ids).toEqual(["s1"]);
  });
});
