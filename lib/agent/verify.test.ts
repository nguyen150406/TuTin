import { describe, expect, it } from "vitest";
import { Ledger } from "./ledger";
import { claimsMall, mallProof, plainText, SubmitInput, unprovenStats, verify } from "./verify";

const TIKI = "https://tiki.vn/tai-nghe-redmi-buds-6-play-p279323604.html";
const FPT = "https://fptshop.com.vn/phu-kien/tai-nghe-bluetooth-tws-xiaomi-redmi-buds-6-play";
const CPS = "https://cellphones.com.vn/tai-nghe-bluetooth-xiaomi-redmi-buds-6-play.html";
const SHOP = "https://shopnho.vn/redmi-buds-6-play";

function ledger(): Ledger {
  const l = new Ledger();
  l.addOffer({ url: TIKI, name: "Redmi Buds 6 Play", price_vnd: 302000, tier: 1, source: "tiki" });
  l.addOffer({ url: FPT, name: "Redmi Buds 6 Play", price_vnd: 269000, tier: 2, source: "read_page" });
  l.addPage(CPS, "Tai nghe Redmi Buds 6 Play\nGiá 275.000 ₫\nBảo hành 12 tháng");
  l.addOffer({ url: CPS, name: "Redmi Buds 6 Play", tier: 2, source: "read_page" });
  l.addMatch(FPT, "chac_chan");
  l.addMatch(CPS, "chac_chan");
  return l;
}

function input(over: Partial<SubmitInput> = {}): SubmitInput {
  return {
    product: { name: "Redmi Buds 6 Play", platform: "tiki", category: "khac", url: TIKI, price: { vnd: 302000 } },
    verdict: "nen_mua",
    headline: "Hàng chính hãng, có nơi rẻ hơn",
    reasons: [
      { text: "Tiki Trading bán", source_ids: ["s1"] },
      { text: "FPT rẻ hơn", source_ids: ["s2"] },
      { text: "Lý do bịa nguồn", source_ids: ["s9"] },
    ],
    scam_signals: [],
    cheaper: [
      { seller: "FPT Shop", tier: 2, price: { vnd: 269000 }, url: FPT, trust_reason: "Nhà bán lẻ lớn", source_id: "s2" },
      { seller: "CellphoneS", tier: 2, price: { vnd: 275000 }, url: CPS, trust_reason: "Nhà bán lẻ lớn", source_id: "s3" },
      { seller: "Shop nhỏ", tier: 1, price: { vnd: 199000 }, url: SHOP, trust_reason: "bịa", source_id: "s4" },
      { seller: "CellphoneS", tier: 2, price: { vnd: 250000 }, url: CPS, trust_reason: "giá bịa", source_id: "s3" },
    ],
    alternatives: [],
    sources: [
      { id: "s1", title: "Tiki", url: TIKI, kind: "san" },
      { id: "s2", title: "FPT", url: `${FPT}?utm_source=x`, kind: "nha_ban_le" },
      { id: "s3", title: "CPS", url: CPS, kind: "nha_ban_le" },
      { id: "s4", title: "Shop", url: SHOP, kind: "khac" },
    ],
    confidence: "cao",
    seller_questions: [],
    ...over,
  };
}

describe("verify (SAA-24)", () => {
  it("submit_result thiếu reasons / sources / confidence vẫn nhận (Groq từ chối cả lời gọi nếu bắt buộc) → chua_du_du_lieu", () => {
    const parsed = SubmitInput.parse({ product: { name: "Redmi Buds 6 Play" }, verdict: "nen_mua", headline: "Nên mua" });
    expect(parsed).toMatchObject({ reasons: [], sources: [], confidence: "thap", cheaper: [] });
    const { result } = verify(parsed, ledger(), { platform: "tiki", productUrl: TIKI });
    expect(result.verdict).toBe("chua_du_du_lieu");
  });

  it("giữ đúng thứ có bằng chứng, bỏ nguồn / giá / người bán bịa", () => {
    const { result, notes } = verify(input(), ledger());
    expect(result.sources.map((s) => s.id)).toEqual(["s1", "s2", "s3"]);
    expect(result.sources.every((s) => s.fetched_at)).toBe(true);
    expect(result.reasons).toHaveLength(2);
    expect(result.cheaper.map((c) => [c.seller, c.price.vnd])).toEqual([
      ["FPT Shop", 269000],
      ["CellphoneS", 275000],
    ]);
    expect(result.product.price?.vnd).toBe(302000);
    expect(result.product.seller_tier).toBe(1);
    expect(notes.map((n) => n.rule)).toContain("re_hon");
  });

  it("gợi ý nặng (scam_hints) mà agent bỏ qua → vẫn gắn, nguồn trang gốc, không cho nen_mua, có note goi_y", () => {
    const noS1 = input({ sources: input().sources.filter((s) => s.id !== "s1") });
    const { result, notes } = verify(noS1, ledger(), {
      productUrl: TIKI,
      hints: [
        { code: "hua_chua_benh", severity: "nang", evidence: "chữa khỏi tiểu đường" },
        { code: "it_danh_gia_gia_cao", severity: "vua", evidence: "1 đánh giá" },
      ],
    });
    const src = result.sources.find((x) => x.url === TIKI);
    expect(src).toBeDefined();
    expect(result.scam_signals.find((x) => x.code === "hua_chua_benh")?.source_ids).toEqual([src!.id]);
    // Gợi ý mức vừa chỉ là gợi ý: agent không dùng thì không gắn.
    expect(result.scam_signals.find((x) => x.code === "it_danh_gia_gia_cao")).toBeUndefined();
    expect(result.verdict).toBe("can_nhac");
    expect(notes.map((n) => n.rule)).toContain("goi_y");
  });

  it("agent đã dùng gợi ý nặng → không note goi_y, giữ dấu hiệu của agent", () => {
    const sig = { code: "hua_chua_benh" as const, severity: "nang" as const, evidence: "Quảng cáo chữa khỏi tiểu đường", source_ids: ["s1"] };
    const { result, notes } = verify(input({ verdict: "dung_mua", scam_signals: [sig] }), ledger(), { productUrl: TIKI, hints: [{ code: "hua_chua_benh", severity: "nang", evidence: "chữa khỏi" }] });
    expect(notes.map((n) => n.rule)).not.toContain("goi_y");
    expect(result.scam_signals).toEqual([sig]);
    expect(result.verdict).toBe("dung_mua");
  });

  it("dấu hiệu nặng không bao giờ ra nen_mua", () => {
    const { result } = verify(
      input({ scam_signals: [{ code: "hua_chua_benh", severity: "nang", evidence: "chữa khỏi", source_ids: ["s1"] }] }),
      ledger(),
    );
    expect(result.verdict).toBe("can_nhac");
  });

  it("không còn lý do có nguồn → chua_du_du_lieu, độ tin thấp", () => {
    const { result } = verify(input({ reasons: [{ text: "x", source_ids: ["s9"] }], sources: [] }), ledger());
    expect(result.verdict).toBe("chua_du_du_lieu");
    expect(result.confidence).toBe("thap");
  });

  it("bỏ giá sản phẩm không chứng minh được; không tự thêm dấu hiệu giá thấp (agent quyết qua scam_hints)", () => {
    const l = ledger();
    const SUS = "https://shopee.vn/redmi-gia-re-i.1.2";
    l.addPage(SUS, "Redmi Buds 6 Play giá sốc 99.000đ");
    const extra = "https://hoanghamobile.com/redmi-buds-6-play";
    l.addOffer({ url: extra, price_vnd: 280000, tier: 2, source: "read_page" });
    l.addMatch(extra, "chac_chan");
    l.addMatch(TIKI, "chac_chan");
    const { result } = verify(
      input({
        product: { name: "Redmi Buds 6 Play", platform: "shopee", category: "khac", url: SUS, price: { vnd: 99000 } },
        cheaper: [],
        sources: [...input().sources, { id: "s5", title: "Shopee", url: SUS, kind: "san" }],
      }),
      l,
    );
    expect(result.scam_signals.map((s) => s.code)).not.toContain("gia_thap_bat_thuong");
    expect(result.product.price?.vnd).toBe(99000);
    const bad = verify(input({ product: { name: "x", platform: "tiki", category: "khac", url: TIKI, price: { vnd: 1 } } }), ledger());
    expect(bad.result.product.price).toBeUndefined();
  });

  it("cắt headline và số lý do theo giới hạn", () => {
    const { result } = verify(
      input({
        headline: "x".repeat(120),
        reasons: [1, 2, 3, 4].map((i) => ({ text: `lý do ${i}`, source_ids: ["s1"] })),
      }),
      ledger(),
    );
    expect([...result.headline]).toHaveLength(90);
    expect(result.reasons).toHaveLength(3);
  });

  it("ảnh sản phẩm (SAA-67): chỉ lấy ảnh server đọc được, bỏ URL ảnh model tự viết", () => {
    const fake = input({ product: { ...input().product, image_urls: ["https://bia.example/anh.jpg"] } });
    expect(verify(fake, ledger()).result.product.image_urls).toBeUndefined();
    expect(verify(fake, ledger(), { productImages: ["https://salt.tikicdn.com/a.jpg"] }).result.product.image_urls).toEqual(["https://salt.tikicdn.com/a.jpg"]);
  });
});

describe("món thay thế (SAA-32)", () => {
  const ALT = "https://tiki.vn/tai-nghe-soundpeats-air4-p1.html";
  const alt = { name: "SoundPEATS Air4", price: { vnd: 590000 }, why_better: "4,8★ / 3.000 đánh giá", url: ALT, source_ids: ["s5"] };
  const withAlt = (l: Ledger, name = "Redmi Buds 6 Play") =>
    verify(input({ verdict: "can_nhac", product: { ...input().product, name }, alternatives: [alt], sources: [...input().sources, { id: "s5", title: "Tiki", url: ALT, kind: "san" }] }), l).result;

  it("giá lấy từ danh sách tìm kiếm Tiki được giữ", () => {
    const l = ledger();
    l.addOffer({ url: ALT, name: "SoundPEATS Air4", price_vnd: 590000, source: "tiki_search" });
    expect(withAlt(l).alternatives[0]).toMatchObject({ name: "SoundPEATS Air4", price: { vnd: 590000 }, url: ALT });
  });

  it("sản phẩm sức khỏe → bỏ món thay thế", () => {
    const l = ledger();
    l.addOffer({ url: ALT, name: "x", price_vnd: 590000, source: "tiki_search" });
    expect(withAlt(l, "Viên uống bổ gan thảo dược").alternatives).toEqual([]);
  });
});

describe("plainText", () => {
  it("bỏ từ kỹ thuật tier, đổi giá kiểu Mỹ sang kiểu Việt", () => {
    expect(plainText("Chỉ có một gian hàng Tiki (tier 4) với giá 2,495,000 ₫")).toBe("Chỉ có một gian hàng Tiki với giá 2.495.000 đ");
    expect(plainText("Bán ở tier 2 giá 590,000đ")).toBe("Bán ở nhà bán lẻ lớn giá 590.000đ");
    expect(plainText("Điểm 4,7★ · 1.200 đánh giá")).toBe("Điểm 4,7★ · 1.200 đánh giá");
    expect(plainText("Giá 1,990,000 VNĐ")).toBe("Giá 1.990.000 VNĐ");
  });
});

describe("loại shop (F7)", () => {
  const LAZ = "https://www.lazada.vn/products/redmi-buds-6-play-i1.html";
  const shop = (type: "mall_chinh_hang" | "nha_ban_le_lon" | "shop_thuong" | "khong_ro", ids = ["s1"]) => ({ type, reason: "Lý do có nguồn", source_ids: ids });
  const lazInput = (type: Parameters<typeof shop>[0]) =>
    input({
      product: { name: "Redmi Buds 6 Play", platform: "lazada", category: "khac", url: LAZ },
      cheaper: [],
      sources: [{ id: "s1", title: "Lazada", url: LAZ, kind: "san" }, ...input().sources.slice(1)],
      shop: shop(type),
    });

  it("Mall không có bằng chứng trong sổ → khong_ro, note mall", () => {
    const l = ledger();
    l.addPage(LAZ, "Redmi Buds 6 Play giá 280.000 đ. Shop Phụ Kiện 247");
    const { result, notes } = verify(lazInput("mall_chinh_hang"), l, { platform: "lazada", productUrl: LAZ });
    expect(result.shop?.type).toBe("khong_ro");
    expect(notes.map((n) => n.rule)).toContain("mall");
  });

  it("chữ LazMall có trong trang → giữ", () => {
    const l = ledger();
    l.addPage(LAZ, "Xiaomi Official Store · LazMall · Redmi Buds 6 Play");
    expect(verify(lazInput("mall_chinh_hang"), l, { platform: "lazada", productUrl: LAZ }).result.shop?.type).toBe("mall_chinh_hang");
  });

  it("Tiki Trading (tier 1) hoặc nhãn chính hãng Tiki → giữ Mall", () => {
    expect(verify(input({ shop: shop("mall_chinh_hang") }), ledger(), { productUrl: TIKI }).result.shop?.type).toBe("mall_chinh_hang");
    const l = new Ledger();
    l.addOffer({ url: TIKI, name: "Redmi", price_vnd: 302000, tier: 4, authentic: true, source: "tiki" });
    expect(verify(input({ shop: shop("mall_chinh_hang"), cheaper: [] }), l, { productUrl: TIKI }).result.shop?.type).toBe("mall_chinh_hang");
  });

  it("nhà bán lẻ lớn tự nhận Mall → nha_ban_le_lon; shop không phải bán lẻ lớn khai nha_ban_le_lon → khong_ro", () => {
    const l = ledger();
    const r1 = verify(input({ product: { ...input().product, url: FPT, price: undefined }, shop: shop("mall_chinh_hang", ["s2"]) }), l, { productUrl: FPT }).result;
    expect(r1.shop?.type).toBe("nha_ban_le_lon");
    l.addPage(LAZ, "Shop Phụ Kiện 247");
    expect(verify(lazInput("nha_ban_le_lon"), l, { platform: "lazada", productUrl: LAZ }).result.shop?.type).toBe("khong_ro");
  });

  it("gõ tên: nên mua mà không còn nơi mua nào đã kiểm (phiếu không có nút mua, bản thật 03/12) → hạ cân nhắc, headline trung tính", () => {
    const named = { name: "Tai nghe Sony", platform: "khac" as const, category: "khac" as const };
    const tikiOnly = input({
      product: named,
      headline: "Đáng mua ở Tiki Trading: 302.000 đ, tai nghe chính hãng",
      reasons: [{ text: "Tiki Trading bán giá 302.000 đ", source_ids: ["s1"] }],
      cheaper: [],
      sources: [{ id: "s1", title: "Tiki", url: TIKI, kind: "san" }],
    });
    const { result, notes } = verify(tikiOnly, ledger(), { platform: "khac", nameOnly: true });
    expect(result.verdict).toBe("can_nhac");
    expect(result.headline).not.toContain("Đáng mua");
    expect(result.reasons).toHaveLength(1);
    expect(notes.map((n) => n.rule)).toContain("ket_luan");
    // Còn nơi mua đã kiểm (cùng món, giá có nguồn) → giữ nên mua.
    const withShop = input({ product: named, cheaper: [input().cheaper[0]] });
    expect(verify(withShop, ledger(), { platform: "khac", nameOnly: true }).result.verdict).toBe("nen_mua");
    // Có link sản phẩm gốc (nút "Mở trang sản phẩm") → không hạ.
    expect(verify(input({ cheaper: [] }), ledger(), { platform: "tiki", productUrl: TIKI }).result.verdict).toBe("nen_mua");
  });

  it("shop_thuong giữ nguyên; nguồn bịa bị bỏ; gõ tên → không có shop", () => {
    const r = verify(input({ shop: shop("shop_thuong", ["s1", "s9"]) }), ledger(), { productUrl: TIKI }).result;
    expect(r.shop).toEqual({ type: "shop_thuong", reason: "Lý do có nguồn", source_ids: ["s1"] });
    expect(verify(input({ shop: shop("shop_thuong") }), ledger(), { nameOnly: true }).result.shop).toBeUndefined();
  });
});

describe("nhãn Mall trong chữ", () => {
  it("claimsMall: từ mạnh tính, chính hãng đứng một mình / phủ định / tự nhận không tính", () => {
    expect(claimsMall("Mua ở Shopee Mall của Xiaomi")).toBe(true);
    expect(claimsMall("Gian hàng chính hãng của Philips")).toBe(true);
    expect(claimsMall("Tiki Trading bán, có nhãn chính hãng")).toBe(false);
    expect(claimsMall("Shop thường, không phải gian hàng chính hãng")).toBe(false);
    expect(claimsMall("Shop tự ghi 'Mall' trong tên nhưng chỉ có 12 đánh giá")).toBe(false);
  });

  it("mallProof: tier 1, nhãn chính hãng, hoặc chữ trên trang của sàn (spec F7 'Sàn khác')", () => {
    const l = ledger();
    expect(mallProof(l, TIKI)).toBe(true);
    expect(mallProof(l, FPT)).toBe(false);
    l.addPage("https://www.lazada.vn/products/a-i1.html", "Xiaomi Official Store · LazMall");
    expect(mallProof(l, "https://www.lazada.vn/products/a-i1.html")).toBe(true);
  });

  it("mallProof: web tự nhận 'đại lý ủy quyền' trên trang của chính nó không phải bằng chứng (shop lừa hay ghi vậy)", () => {
    const l = ledger();
    l.addPage("https://x.vn/a", "Đại lý ủy quyền chính thức của Sony tại Việt Nam");
    expect(mallProof(l, "https://x.vn/a")).toBe(false);
    l.addPage("https://lazada.vn.x.vn/a", "LazMall");
    expect(mallProof(l, "https://lazada.vn.x.vn/a")).toBe(false);
  });

  it("lý do nhận Mall mà nguồn không có bằng chứng → bỏ; câu phủ định giữ", () => {
    const { result, notes } = verify(
      input({
        reasons: [
          { text: "FPT Shop là Shopee Mall chính hãng", source_ids: ["s2"] },
          { text: "Shop thường, không phải gian hàng chính hãng", source_ids: ["s2"] },
          { text: "Tiki Trading là gian hàng chính hãng", source_ids: ["s1"] },
        ],
      }),
      ledger(),
    );
    expect(result.reasons.map((r) => r.text)).toEqual(["Shop thường, không phải gian hàng chính hãng", "Tiki Trading là gian hàng chính hãng"]);
    expect(notes.map((n) => n.rule)).toContain("mall");
  });

  it("trust_reason nhận Mall ở nơi tier 2 → đổi thành Nhà bán lẻ lớn", () => {
    const c = input().cheaper[0];
    const { result } = verify(input({ cheaper: [{ ...c, trust_reason: "Shopee Mall, 4,9★" }] }), ledger());
    expect(result.cheaper[0].trust_reason).toBe("Nhà bán lẻ lớn");
  });

  it("headline nhận Mall không có bằng chứng → note mall, thay bằng câu trung tính", () => {
    const { result, notes } = verify(
      input({ product: { ...input().product, url: FPT, price: undefined }, sources: input().sources.slice(1, 3), cheaper: [], headline: "Mua ở Shopee Mall, giao nhanh" }),
      ledger(),
      { productUrl: FPT },
    );
    expect(notes.map((n) => n.rule)).toContain("mall");
    expect(result.headline).toBe("Nên mua – xem lý do bên dưới");
  });
});

describe("số sao / số đánh giá", () => {
  const rated = () => {
    const l = ledger();
    l.addOffer({ url: TIKI, name: "Redmi Buds 6 Play", price_vnd: 302000, rating: 4.8, review_count: 120, sold: 900, tier: 1, source: "tiki" });
    return l;
  };
  const srcs = input().sources;

  it("unprovenStats: sao / số đánh giá phải khớp nguồn; đếm một phần đánh giá đã đọc thì được", () => {
    expect(unprovenStats("4,9★ từ 3.000 đánh giá", ["s1"], srcs, rated())).toEqual(["4,9★", "3.000 đánh giá"]);
    expect(unprovenStats("4,8★ từ 120 đánh giá", ["s1"], srcs, rated())).toEqual([]);
    expect(unprovenStats("3 đánh giá chê pin yếu", ["s1"], srcs, rated(), 20)).toEqual([]);
    expect(unprovenStats("25 đánh giá chê pin yếu", ["s2"], srcs, rated(), 20)).toEqual(["25 đánh giá"]);
  });

  it("lý do có sao bịa → bỏ, note sao", () => {
    const { result, notes } = verify(input({ reasons: [{ text: "4,9★ / 3.000 đánh giá", source_ids: ["s1"] }, { text: "4,8★ / 120 đánh giá trên Tiki", source_ids: ["s1"] }] }), rated());
    expect(result.reasons.map((r) => r.text)).toEqual(["4,8★ / 120 đánh giá trên Tiki"]);
    expect(notes.map((n) => n.rule)).toContain("sao");
  });

  it("điểm, số đánh giá, đã bán của món gốc lấy từ sổ; on_platform do code viết", () => {
    const { result } = verify(
      input({ product: { ...input().product, rating: 5, rating_count: 9999, sold: 1 }, review_insight: { independent_summary: "Khen: pin lâu.", source_ids: ["s1"] } }),
      rated(),
      { productUrl: TIKI },
    );
    expect(result.product).toMatchObject({ rating: 4.8, rating_count: 120, sold: 900 });
    expect(result.review_insight).toMatchObject({ on_platform: "4,8★ / 120 đánh giá" });
  });
});

describe("tóm tắt review độc lập", () => {
  it("chỉ giữ khi trỏ tới bài review / báo, không phải trang bán (bản thật 03/12: tóm tắt từ đánh giá Tiki bị gọi là review độc lập)", () => {
    const REV = "https://tinhte.vn/thread/redmi-buds-6-play.1";
    const l = ledger();
    l.addUrl(REV, "Đánh giá Redmi Buds 6 Play");
    const fromTiki = verify(input({ review_insight: { independent_summary: "Khen: pin lâu.", source_ids: ["s1"] } }), l, { productUrl: TIKI }).result;
    expect(fromTiki.review_insight?.independent_summary).toBeUndefined();
    const real = verify(
      input({ sources: [...input().sources, { id: "s5", title: "Tinh tế", url: REV, kind: "review_doc_lap" }], review_insight: { independent_summary: "Khen: pin lâu.", source_ids: ["s5"] } }),
      l,
      { productUrl: TIKI },
    ).result;
    expect(real.review_insight?.independent_summary).toBe("Khen: pin lâu.");
  });
});

describe("câu hỏi cho shop (agent viết)", () => {
  it("tối đa 3 câu; câu có link hoặc số tiền bị bỏ", () => {
    const qs = [
      "Shop ơi, máy có bảo hành chính hãng 12 tháng không ạ?",
      "Giá 250.000 đ được không shop?",
      "Xem thêm ở https://shop.vn/a nhé",
      "Hộp còn nguyên seal không ạ?",
      "Có xuất hóa đơn không ạ?",
      "Đổi trả trong bao lâu ạ?",
    ];
    const { result } = verify(input({ seller_questions: qs }), ledger());
    expect(result.seller_questions).toEqual([qs[0], qs[3], qs[4]]);
  });
});
