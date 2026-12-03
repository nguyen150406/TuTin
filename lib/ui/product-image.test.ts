import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AdviceCard } from "@/components/advice-card";
import { imageBroken } from "@/components/product-image";
import { ResultCard } from "@/components/result-card";
import type { AdviceResult, CheckResult } from "@/lib/schema/check";

// Ảnh sản phẩm trên thẻ tư vấn và thẻ kết quả (03/12): chỉ ảnh https do công cụ trả, không có thì không chừa ô.

const AT = "2026-12-03T00:00:00.000Z";
const NAME = "Tai nghe Bluetooth Soundpeats Air4";
const option = (image_urls?: string[]): AdviceResult["options"][number] => ({
  product: { name: NAME, platform: "tiki", category: "khac", url: "https://tiki.vn/p1.html", price: { vnd: 790_000 }, seller_name: "Tiki Trading", image_urls },
  verdict: "nen_mua",
  headline: "Gian hàng chính hãng, 4,8★ – đáng mua",
  reasons: [{ text: "Tiki Trading bán", source_ids: ["s1"] }],
  scam_signals: [],
  cheaper: [],
  sources: [{ id: "s1", title: "Tiki – Tiki Trading", url: "https://tiki.vn/p1.html", kind: "san", fetched_at: AT }],
  confidence: "vua",
});
const advice = (image_urls?: string[]): AdviceResult => ({
  mode: "tu_van",
  partial: false,
  need_summary: "Tai nghe bluetooth dưới 1 triệu",
  assumptions: [],
  options: [option(image_urls)],
  sources: [],
});
const adviceHtml = (a: AdviceResult) => renderToStaticMarkup(createElement(AdviceCard, { advice: a, onCheck: () => {}, onNew: () => {} }));

const check = (image_urls?: string[]): CheckResult => ({
  mode: "tham_dinh",
  partial: false,
  product: { name: NAME, platform: "tiki", category: "khac", url: "https://tiki.vn/p1.html", image_urls },
  verdict: "nen_mua",
  headline: "Đáng mua",
  reasons: [{ text: "Tiki Trading bán", source_ids: ["s1"] }],
  scam_signals: [],
  cheaper: [],
  alternatives: [],
  sources: [{ id: "s1", title: "Tiki", url: "https://tiki.vn/p1.html", kind: "san", fetched_at: AT }],
  confidence: "vua",
});
const checkHtml = (r: CheckResult) => renderToStaticMarkup(createElement(ResultCard, { result: r, onRecheck: () => {}, onNew: () => {}, onRetryByName: () => {} }));

describe("ảnh sản phẩm", () => {
  it("thẻ tư vấn có ảnh: img có alt là tên món, no-referrer, lazy", () => {
    const h = adviceHtml(advice(["https://salt.tikicdn.com/ts/a.jpg"]));
    expect(h).toContain("<img");
    expect(h).toContain(`src="https://salt.tikicdn.com/ts/a.jpg"`);
    expect(h).toContain(`alt="${NAME}"`);
    expect(h).toContain(`referrerPolicy="no-referrer"`);
    expect(h).toContain(`loading="lazy"`);
  });

  it("không có ảnh hoặc ảnh http thì không có img", () => {
    expect(adviceHtml(advice())).not.toContain("<img");
    expect(adviceHtml(advice(["http://x.vn/a.jpg"]))).not.toContain("<img");
    expect(checkHtml(check())).not.toContain("<img");
  });

  it("thẻ kết quả kiểm một món hiện ảnh khi product.image_urls có", () => {
    const h = checkHtml(check(["https://salt.tikicdn.com/ts/b.jpg"]));
    expect(h).toContain("<img");
    expect(h).toContain(`alt="${NAME}"`);
  });
});

describe("ảnh hỏng trước khi trang chạy JS (/r/[id] dựng sẵn trên máy chủ)", () => {
  it("ảnh đã tải xong mà không có điểm ảnh là hỏng; đang tải hoặc tải được thì không", () => {
    expect(imageBroken({ complete: true, naturalWidth: 0 })).toBe(true);
    expect(imageBroken({ complete: false, naturalWidth: 0 })).toBe(false);
    expect(imageBroken({ complete: true, naturalWidth: 800 })).toBe(false);
  });
});
