import { describe, expect, it } from "vitest";
import { Ledger } from "./ledger";
import { plainText, SubmitInput, verify } from "./verify";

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

  it("dấu hiệu từ luật (SAA-30): gắn vào kết quả kể cả khi model bỏ nguồn s1; trùng mã thì giữ mức nặng hơn", () => {
    const noS1 = input({
      sources: input().sources.filter((s) => s.id !== "s1"),
      scam_signals: [{ code: "it_danh_gia_gia_cao", severity: "nhe", evidence: "ít đánh giá", source_ids: ["s2"] }],
    });
    const { result } = verify(noS1, ledger(), {
      productUrl: TIKI,
      ruleSignals: [
        { code: "hua_chua_benh", severity: "nang", evidence: "chữa khỏi tiểu đường" },
        { code: "it_danh_gia_gia_cao", severity: "vua", evidence: "1 đánh giá" },
      ],
    });
    const src = result.sources.find((x) => x.url === TIKI);
    expect(src).toBeDefined();
    expect(result.scam_signals.find((x) => x.code === "hua_chua_benh")?.source_ids).toEqual([src!.id]);
    const low = result.scam_signals.find((x) => x.code === "it_danh_gia_gia_cao");
    expect(low?.severity).toBe("vua");
    expect(low?.source_ids).toEqual(["s2", src!.id]);
    expect(result.verdict).toBe("can_nhac");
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

  it("bỏ giá sản phẩm không chứng minh được; thêm dấu hiệu giá thấp bất thường", () => {
    const l = ledger();
    const SUS = "https://shopee.vn/redmi-gia-re-i.1.2";
    l.addPage(SUS, "Redmi Buds 6 Play giá sốc 99.000đ");
    const extra = "https://hoanghamobile.com/redmi-buds-6-play";
    l.addOffer({ url: extra, price_vnd: 280000, tier: 2, source: "read_page" });
    l.addMatch(extra, "chac_chan");
    l.addOffer({ url: TIKI, price_vnd: 302000, tier: 1, source: "tiki" });
    l.addMatch(TIKI, "chac_chan");
    const { result } = verify(
      input({
        product: { name: "Redmi Buds 6 Play", platform: "shopee", category: "khac", url: SUS, price: { vnd: 99000 } },
        cheaper: [],
        sources: [...input().sources, { id: "s5", title: "Shopee", url: SUS, kind: "san" }],
      }),
      l,
    );
    expect(result.scam_signals.map((s) => s.code)).toContain("gia_thap_bat_thuong");
    expect(result.verdict).toBe("nen_mua"); // dấu hiệu "vừa" không tự hạ kết luận; agent quyết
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
