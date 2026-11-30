import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ResultCard } from "@/components/result-card";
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
  it("hiện phần Món này thế nào", () => {
    const out = html({ ...base, insight: { pros: [{ text: "Chạy êm", source_ids: ["s1"] }], cons: [{ text: "Hút lông mèo yếu", source_ids: ["s1"] }], best_for: "Phòng ngủ 25 m²" } });
    expect(out).toContain("Món này thế nào");
    expect(out).toContain("Chạy êm");
    expect(out).toContain("Hút lông mèo yếu");
    expect(out).toContain("Phòng ngủ 25 m²");
  });
});
