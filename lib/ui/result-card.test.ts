import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { isTypedName, ResultCard, showPersonal } from "@/components/result-card";
import { retryByNameHref } from "@/components/shared-view";
import type { CheckResult } from "@/lib/schema/check";

const AT = "2026-12-01T00:00:00.000Z";
const base: CheckResult = {
  mode: "tham_dinh",
  partial: false,
  product: { name: "Xiaomi Smart Air Purifier 4 Lite", platform: "khac", category: "khac" },
  verdict: "nen_mua",
  headline: "Đáng mua",
  reasons: [{ text: "Điện Máy Xanh bán đúng món", source_ids: ["s1"] }],
  scam_signals: [],
  cheaper: [],
  alternatives: [],
  sources: [{ id: "s1", title: "ĐMX", url: "https://www.dienmayxanh.com/x", kind: "nha_ban_le", fetched_at: AT }],
  confidence: "vua",
};
const html = (r: CheckResult) => renderToStaticMarkup(createElement(ResultCard, { result: r, onRecheck: () => {}, onNew: () => {}, onRetryByName: () => {} }));
const count = (s: string, sub: string) => s.split(sub).length - 1;

describe("ResultCard", () => {
  it("Nên mua mà không có link mua: chỉ một nút 'Gửi người thân xem' (lỗi 2 nút, 01/12)", () => {
    expect(count(html(base), "Gửi người thân xem")).toBe(1);
  });
  it("Nên mua có nơi mua: nút mua + một nút gửi người thân", () => {
    const r = { ...base, cheaper: [{ seller: "Điện Máy Xanh", tier: 2 as const, price: { vnd: 2490000 }, url: "https://www.dienmayxanh.com/x", trust_reason: "Nhà bán lẻ lớn", source_id: "s1" }] };
    const out = html(r);
    expect(out).toContain("Mua ở Điện Máy Xanh");
    expect(count(out, "Gửi người thân xem")).toBe(1);
  });
  it("Chưa đủ dữ liệu (chưa biết món nào): không có thẻ Cho bạn / Tôi đã mua, không có ô đánh giá trống (ảnh 03/12)", () => {
    const vague: CheckResult = {
      ...base,
      product: { name: "Mua áo thun nam", platform: "khac", category: "quan_ao" },
      verdict: "chua_du_du_lieu",
      headline: "Vui lòng nhập tên cụ thể",
      reasons: [],
      sources: [],
      review_insight: { checked: "TuTin chưa đọc được nội dung đánh giá của người mua, nên chưa lọc được đánh giá ảo.", source_ids: [] },
    };
    expect(showPersonal(vague)).toBe(false);
    expect(showPersonal({ ...base, verdict: "dung_mua" })).toBe(false);
    expect(showPersonal(base)).toBe(true);
    expect(showPersonal({ ...base, verdict: "can_nhac" })).toBe(true);
    expect(html(vague)).not.toContain("Đánh giá của người mua");
    // Đã đọc được đánh giá thì vẫn hiện, kể cả khi chưa kết luận
    expect(html({ ...vague, review_insight: { checked: "Mới đọc được 3 đánh giá trên Tiki", read: 3, source_ids: [] } })).toContain("Đánh giá của người mua");
  });
  it("Chưa đủ dữ liệu khi gõ tên: nút chính mời sửa tên (thử lại đúng tên cũ chỉ chạy lại y hệt); link sàn vẫn thử lại bằng tên", () => {
    const typed: CheckResult = { ...base, product: { name: "Redmi Buds 9 Ultra", platform: "khac", category: "khac" }, verdict: "chua_du_du_lieu", headline: "Chưa tìm được nguồn", reasons: [], sources: [] };
    expect(isTypedName(typed)).toBe(true);
    expect(html(typed)).toContain("Sửa tên rồi kiểm lại");
    expect(html(typed)).not.toContain("Thử lại bằng tên sản phẩm");
    const tiktok: CheckResult = { ...typed, product: { name: "Tai nghe từ TikTok", platform: "tiktok", category: "khac" } };
    expect(isTypedName(tiktok)).toBe(false);
    expect(html(tiktok)).toContain("Thử lại bằng tên sản phẩm");
    const shot: CheckResult = { ...typed, sources: [{ id: "s1", title: "Ảnh bạn gửi", url: "tutin:anh-chup", kind: "anh_chup", fetched_at: AT }] };
    expect(isTypedName(shot)).toBe(false);
  });
  it("trang chia sẻ /r/[id]: 'Thử lại bằng tên sản phẩm' chạy lại bằng tên (trước đây chỉ mở trang chủ trống)", () => {
    const tiktok: CheckResult = { ...base, product: { name: "Tai nghe Sony WH-1000XM5", platform: "tiktok", url: "https://vt.tiktok.com/ZS123/", category: "khac" }, verdict: "chua_du_du_lieu" };
    expect(retryByNameHref(tiktok)).toBe("/?q=Tai%20nghe%20Sony%20WH-1000XM5");
    const typed: CheckResult = { ...base, verdict: "chua_du_du_lieu", sources: [] };
    expect(retryByNameHref(typed)).toBe("/");
  });
  it("hiện phần Món này thế nào", () => {
    const out = html({ ...base, insight: { pros: [{ text: "Chạy êm", source_ids: ["s1"] }], cons: [{ text: "Hút lông mèo yếu", source_ids: ["s1"] }], best_for: "Phòng ngủ 25 m²" } });
    expect(out).toContain("Món này thế nào");
    expect(out).toContain("Chạy êm");
    expect(out).toContain("Hút lông mèo yếu");
    expect(out).toContain("Phòng ngủ 25 m²");
  });
  it("hiện loại shop (F7) kèm lý do", () => {
    const out = html({ ...base, shop: { type: "mall_chinh_hang", reason: "Tiki Trading tự bán", source_ids: ["s1"] } });
    expect(out).toContain("Gian hàng chính hãng");
    expect(out).toContain("Tiki Trading tự bán");
    expect(html(base)).not.toContain("Gian hàng chính hãng");
  });
  it("hiện số đánh giá đã lọc và ví dụ đánh giá đáng ngờ (F1)", () => {
    const out = html({
      ...base,
      review_insight: { checked: "Đọc 5 đánh giá trên Tiki · 1 đáng ngờ · bỏ ra thì 5 đánh giá này từ 4,6★ còn 4,5★", read: 5, suspicious: 1, flagged: [{ quote: "Tốt", why: "Chỉ một chữ, không nói gì về món" }], source_ids: ["s1"] },
    });
    expect(out).toContain("Đọc 5 đánh giá trên Tiki · 1 đáng ngờ");
    expect(out).toContain("“Tốt”");
    expect(out).toContain("Chỉ một chữ, không nói gì về món");
  });
  it("ô Đánh giá: điểm sau lọc đi kèm điểm của chính các đánh giá đã đọc, không đứng trơ cạnh điểm sàn (bản thật 03/12)", () => {
    const out = html({
      ...base,
      product: { ...base.product, rating: 4.8, rating_count: 283 },
      review_insight: { checked: "x", read: 20, suspicious: 2, avg_all: 4.3, adjusted_rating: 4.2, source_ids: ["s1"] },
    });
    expect(out).toContain("20 đánh giá đã đọc: 4,3★ → 4,2★ sau lọc");
    expect(out).not.toContain("Sau lọc: 4,2★");
  });
  it("ô Đánh giá: lọc xong điểm làm tròn không đổi → không in \"4,3★ → 4,3★\" (bản thật 03/12)", () => {
    const out = html({
      ...base,
      product: { ...base.product, rating: 4.7, rating_count: 1657 },
      review_insight: { checked: "x", read: 20, suspicious: 1, avg_all: 4.32, adjusted_rating: 4.28, source_ids: ["s1"] },
    });
    expect(out).not.toContain("4,3★ → 4,3★");
  });
  it("nơi mua: lý do tin được trùng nhãn mức người bán (\"Nhà bán lẻ lớn\" / \"Nhà bán lẻ lớn uy tín\") → không in lặp", () => {
    const r = { ...base, cheaper: [{ seller: "CellphoneS", tier: 2 as const, price: { vnd: 265000 }, url: "https://cellphones.com.vn/x", trust_reason: "Nhà bán lẻ lớn uy tín", source_id: "s1" }] };
    const out = html(r);
    expect(out).not.toContain("Nhà bán lẻ lớn uy tín");
    const rated = { ...base, cheaper: [{ ...r.cheaper[0], trust_reason: "Nhà bán lẻ lớn, 4,9★ / 300 đánh giá" }] };
    expect(html(rated)).toContain("4,9★ / 300 đánh giá");
  });
  it("nguồn 'Ảnh bạn gửi' (F4): có nhãn, không thành link", () => {
    const out = html({ ...base, sources: [...base.sources, { id: "s2", title: "Ảnh bạn gửi", url: "tutin:anh-chup", kind: "anh_chup", fetched_at: AT }] });
    expect(out).toContain("Ảnh bạn gửi");
    expect(out).not.toContain('href="tutin:anh-chup"');
    expect(out).toContain("Từ ảnh chụp");
    expect(out).not.toContain("Tìm theo tên");
  });
  it("kết luận model lặp lại nhãn ở đầu ('Đừng mua: …') → bỏ phần lặp", () => {
    const out = html({ ...base, verdict: "dung_mua", headline: "Đừng mua: Yêu cầu chuyển khoản ngoài sàn" });
    expect(out).not.toContain("Đừng mua: Yêu cầu");
    expect(out).toContain("Yêu cầu chuyển khoản ngoài sàn");
  });
  it("có id lượt kiểm → có mục 'Hỏi thêm về món này' (F2); không có id thì không", () => {
    const withId = renderToStaticMarkup(createElement(ResultCard, { result: base, onRecheck: () => {}, onNew: () => {}, onRetryByName: () => {}, checkId: "6b0c3c1e-0000-4000-8000-000000000001", gemini: true }));
    expect(withId).toContain("Hỏi thêm về món này");
    expect(withId).toContain("Google Gemini");
    expect(html(base)).not.toContain("Hỏi thêm về món này");
  });
});

describe("đích nhảy của nhãn nguồn [n] (03/12)", () => {
  it("chừa chỗ cho dải menu dính trên điện thoại (scroll-margin), để nguồn 1 không bị che", () => {
    expect(html(base)).toMatch(/<li[^>]*id="nguon-1"[^>]*class="[^"]*scroll-mt-28[^"]*lg:scroll-mt-6|<li[^>]*class="[^"]*scroll-mt-28[^"]*lg:scroll-mt-6[^"]*"[^>]*id="nguon-1"/);
  });
});
