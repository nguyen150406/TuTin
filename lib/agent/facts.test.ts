import { describe, expect, it } from "vitest";
import { Ledger } from "./ledger";
import { matchProduct } from "./match";
import { strengthen } from "./facts";
import { pickRetailers } from "./runner";
import { unprovenPrices, verify, type SubmitInput } from "./verify";

const CPS = "https://cellphones.com.vn/may-loc-khong-khi-xiaomi-smart-air-purifier-4-lite.html";
const CPS_COMPARE = "https://cellphones.com.vn/so-sanh/may-loc-khong-khi-xiaomi-mi-air-purifier-4-lite-vs-may-loc-khong-khi-xiaomi-mi-air-purifier-4";
const TGDD = "https://www.thegioididong.com/may-loc-khong-khi/xiaomi-smart-air-purifier-4-lite";
const TIKI = "https://tiki.vn/may-loc-khong-khi-xiaomi-4-lite-p123.html";
const NAME = "Xiaomi Smart Air Purifier 4 Lite";

function ledger(): Ledger {
  const l = new Ledger();
  l.addOffer({ url: CPS, name: NAME, price_vnd: 2490000, seller: "CellphoneS", tier: 2, source: "read_page" });
  l.addOffer({ url: TGDD, name: NAME, price_vnd: 2690000, seller: "Thế Giới Di Động", tier: 2, source: "read_page" });
  l.addOffer({ url: TIKI, name: NAME, price_vnd: 2550000, rating: 4.7, review_count: 1234, sold: 5600, seller: "Nhà bán ABC", tier: 4, source: "tiki" });
  for (const u of [CPS, TGDD, TIKI]) l.addMatch(u, "chac_chan");
  return l;
}

/** Kết quả gõ tên: model chỉ viết 1 lý do, quên cheaper, tự tin "cao" (giống lượt thật 30/11). */
function nameOnly(over: Partial<SubmitInput> = {}): SubmitInput {
  return {
    product: { name: NAME, platform: "khac", category: "khac", seller_name: "CellphoneS" },
    verdict: "nen_mua",
    headline: "Đáng mua, giá hợp lý tại CellphoneS",
    reasons: [{ text: "CellphoneS là nhà bán lẻ lớn, bán đúng mẫu.", source_ids: ["s1"] }],
    scam_signals: [],
    cheaper: [],
    alternatives: [],
    sources: [{ id: "s1", title: "CellphoneS", url: CPS, kind: "nha_ban_le" }],
    confidence: "cao",
    ...over,
  };
}

describe("strengthen (facts.ts)", () => {
  it("gõ tên: điền nơi mua uy tín (rẻ nhất trước), thêm lý do giá + điểm đánh giá, bỏ người bán model tự điền", () => {
    const l = ledger();
    const { result } = verify(nameOnly(), l, { platform: "khac" });
    expect(result.product.seller_name).toBeUndefined();
    strengthen(result, l);
    // Tiki người bán thường (tier 4) không vào danh sách nơi nên mua.
    expect(result.cheaper.map((c) => [c.seller, c.price.vnd])).toEqual([
      ["CellphoneS", 2490000],
      ["Thế Giới Di Động", 2690000],
    ]);
    expect(result.reasons).toHaveLength(3);
    expect(result.reasons[1].text).toContain("rẻ nhất 2.490.000 đ ở CellphoneS");
    expect(result.reasons[2].text).toBe("Trên Tiki, món này được 4,7★ từ 1.234 đánh giá, đã bán 5.600.");
    // Mọi id trong lý do đều có nguồn.
    const ids = new Set(result.sources.map((s) => s.id));
    expect(result.reasons.every((r) => r.source_ids.every((id) => ids.has(id)))).toBe(true);
    expect(result.verdict).toBe("nen_mua");
    expect(result.confidence).toBe("cao"); // 3 trang khác nhau, 3 giá đúng món
  });

  it("chỉ một nguồn: Nên mua mà không có nơi uy tín bán đúng món → Cân nhắc, độ tin cậy thấp", () => {
    const l = new Ledger();
    l.addPage(CPS_COMPARE, "So sánh ... 2.490.000 đ ... 3.590.000 đ");
    const { result } = verify(nameOnly({ sources: [{ id: "s1", title: "So sánh", url: CPS_COMPARE, kind: "nha_ban_le" }] }), l, { platform: "khac" });
    const notes = strengthen(result, l);
    expect(result.verdict).toBe("can_nhac");
    expect(result.confidence).toBe("thap");
    expect(notes.map((n) => n.rule)).toEqual(["ket_luan", "tin_cay"]);
  });

  it("có giá gốc: chỉ thêm nơi rẻ hơn, không thêm lý do giá (model đã so với giá gốc)", () => {
    const l = ledger();
    const ORIG = "https://tiki.vn/goc-p999.html";
    l.addOffer({ url: ORIG, name: NAME, price_vnd: 2600000, tier: 1, source: "tiki" });
    const { result } = verify(
      nameOnly({ product: { name: NAME, platform: "tiki", category: "khac", url: ORIG, price: { vnd: 2600000 }, rating: 4.8 }, sources: [{ id: "s1", title: "Tiki", url: ORIG, kind: "san" }], reasons: [{ text: "Tiki tự bán", source_ids: ["s1"] }] }),
      l,
      { platform: "tiki", productUrl: ORIG },
    );
    strengthen(result, l);
    expect(result.cheaper.map((c) => c.seller)).toEqual(["CellphoneS"]);
    expect(result.reasons).toHaveLength(1); // điểm đánh giá đã hiện ở đầu thẻ
  });
});

describe("trang so sánh không phải nơi bán", () => {
  it("matchProduct: 'So sánh A và B' là khác món", () => {
    expect(matchProduct(NAME, "So sánh Máy lọc không khí Xiaomi Air Purifier 4 Lite và Xiaomi Air Purifier 4").verdict).toBe("khac_mon");
  });
  it("pickRetailers bỏ URL /so-sanh/ và tin tức", () => {
    const hit = (url: string, title: string) => ({ url, title, snippet: "", domain: new URL(url).hostname, seller: "CellphoneS", tier: 2 as const });
    const picks = pickRetailers([hit(CPS_COMPARE, "So sánh 4 Lite và 4"), hit("https://cellphones.com.vn/sforum/xiaomi-4-lite", "Đánh giá"), hit(CPS, NAME)], "", 3);
    expect(picks.map((p) => p.url)).toEqual([CPS]);
  });
});

describe("unprovenPrices", () => {
  const l = ledger();
  const sources = [
    { id: "s1", url: CPS },
    { id: "s2", url: TGDD },
  ];
  it("giá có trong nguồn hoặc là chênh lệch giữa hai giá đã biết thì qua", () => {
    expect(unprovenPrices("CellphoneS bán 2.490.000 đ, rẻ hơn 200.000 đ so với TGDD", ["s1", "s2"], sources, l)).toEqual([]);
  });
  it("giá bịa thì bị bắt; '1.234 đánh giá' không phải giá", () => {
    expect(unprovenPrices("Giá từ 2.490.000đ đến 3.590.000đ, 1.234 đánh giá", ["s1"], sources, l)).toEqual([3590000]);
  });
});

describe("insight (điểm mạnh / cần lưu ý)", () => {
  it("giữ ý có nguồn, bỏ ý bịa nguồn hoặc giá không chứng minh được", () => {
    const l = ledger();
    const { result } = verify(
      nameOnly({
        sources: [
          { id: "s1", title: "CellphoneS", url: CPS, kind: "nha_ban_le" },
          { id: "s2", title: "Tiki", url: TIKI, kind: "san" },
        ],
        insight: {
          pros: [
            { text: "Nhiều người mua khen chạy êm", source_ids: ["s2"] },
            { text: "Ý không có nguồn", source_ids: ["s7"] },
          ],
          cons: [{ text: "Lõi lọc thay thế giá 990.000 đ", source_ids: ["s1"] }],
          best_for: "Phòng ngủ khoảng 25 m², người cần máy chạy êm",
        },
      }),
      l,
      { platform: "khac" },
    );
    expect(result.insight).toEqual({ pros: [{ text: "Nhiều người mua khen chạy êm", source_ids: ["s2"] }], cons: [], best_for: "Phòng ngủ khoảng 25 m², người cần máy chạy êm" });
  });
});

describe("so khớp: hàng cũ, mã hàng", () => {
  it("hàng cũ là khác món; củ sạc không bị coi là hàng cũ", () => {
    expect(matchProduct(NAME, "Máy lọc không khí Xiaomi Air Purifier 4 Lite - Cũ").verdict).toBe("khac_mon");
    expect(matchProduct("Củ sạc Anker 20W", "Củ sạc nhanh Anker 20W PowerPort").verdict).not.toBe("khac_mon");
  });
  it("bên bán ghi thêm mã hàng (BHR5274GL) vẫn là cùng món", () => {
    expect(matchProduct(NAME, "Máy lọc không khí Xiaomi Smart Air Purifier 4 lite EU (BHR5274GL) 33W").verdict).toBe("chac_chan");
  });
  it("pickRetailers bỏ trang hàng cũ", () => {
    const hit = (url: string) => ({ url, title: NAME, snippet: "", domain: "cellphones.com.vn", seller: "CellphoneS", tier: 2 as const });
    expect(pickRetailers([hit("https://cellphones.com.vn/may-loc-khong-khi-xiaomi-mi-air-purifier-4-lite-cu.html")], "", 3)).toEqual([]);
  });
});

import { clipWords } from "./verify";
describe("clipWords", () => {
  it("cắt ở ranh giới từ và thêm dấu …", () => {
    const s = "Đáng mua Xiaomi Smart Air Purifier 4 Lite: 2.490.000 đ tại Điện Máy Xanh, rẻ nhất trong các nơi uy tín";
    const out = clipWords(s, 90);
    expect([...out].length).toBeLessThanOrEqual(90);
    expect(out.endsWith("trong…")).toBe(true);
    expect(clipWords("Ngắn", 90)).toBe("Ngắn");
  });
});

describe("Nên mua với mỹ phẩm (so khớp tối đa khá chắc)", () => {
  it("có nhà bán lẻ lớn bán món khá chắc cùng tên → giữ Nên mua", () => {
    const l = new Ledger();
    const H = "https://hasaki.vn/san-pham/sua-rua-mat-paula-s-choice-190ml.html";
    l.addOffer({ url: H, name: "Sữa rửa mặt Paula's Choice 190ml", price_vnd: 573000, seller: "Hasaki", tier: 2, source: "read_page" });
    l.addMatch(H, "kha_chac");
    const { result } = verify(nameOnly({ product: { name: "Sữa rửa mặt Paula's Choice 190ml", platform: "khac", category: "khac" }, sources: [{ id: "s1", title: "Hasaki", url: H, kind: "nha_ban_le" }], reasons: [{ text: "Hasaki bán", source_ids: ["s1"] }] }), l, { platform: "khac", nameOnly: true });
    strengthen(result, l);
    expect(result.verdict).toBe("nen_mua");
    expect(result.cheaper).toEqual([]);
  });
});
