import { describe, expect, it } from "vitest";
import { extractProduct, htmlToText, isBlockPage, PageError, parseVnd, readPage } from "./read-page";
import { searchWeb } from "./search-web";
import { tikiProduct, tikiSearch } from "./tiki";

// Không gọi mạng: fetch / DNS giả lập bằng dữ liệu rút gọn từ trang thật (spike SAA-11).
const publicDns = (async () => [{ address: "93.184.216.34", family: 4 }]) as never;

function routes(map: Record<string, { status?: number; body: string; type?: string }>): typeof fetch {
  return (async (input: URL | string | Request) => {
    const url = input instanceof Request ? input.url : input.toString();
    const key = Object.keys(map).find((k) => url.startsWith(k));
    if (!key) return new Response("not found", { status: 404 });
    const r = map[key];
    return new Response(r.body, { status: r.status ?? 200, headers: { "content-type": r.type ?? "text/html; charset=utf-8" } });
  }) as typeof fetch;
}

describe("read_page", () => {
  const fptHtml = `<html><head><title>iPhone 16 | FPT Shop</title>
    <script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"BreadcrumbList"},{"@type":"Product","name":"iPhone 16","brand":{"@type":"Brand","name":"Apple"},
    "offers":{"@type":"AggregateOffer","lowPrice":"23990000","highPrice":"30990000","availability":"https://schema.org/InStock"},
    "aggregateRating":{"ratingValue":"4.9","reviewCount":"184"}}]}</script></head>
    <body><script>var x=1</script><h1>iPhone 16</h1><p>Giá: 23.990.000&nbsp;₫</p></body></html>`;

  it("đọc ld+json trong @graph, khoảng giá, tình trạng còn hàng", () => {
    expect(extractProduct(fptHtml)).toEqual({
      name: "iPhone 16",
      price_vnd: 23990000,
      max_price_vnd: 30990000,
      rating: 4.9,
      review_count: 184,
      brand: "Apple",
      in_stock: true,
    });
  });

  it("Lazada: giá trong pdt_price khi ld+json không có giá", () => {
    const html = `<script type="application/ld+json">{"@type":"Product","name":"Nồi chiên Tefal","offers":{"@type":"AggregateOffer"}}</script><script>var d={"pdt_price":"4.990.000 ₫"}</script>`;
    expect(extractProduct(html)).toMatchObject({ name: "Nồi chiên Tefal", price_vnd: 4990000 });
  });

  it("chữ trang bỏ script và giữ giá", () => {
    const t = htmlToText(fptHtml);
    expect(t).toContain("Giá: 23.990.000 ₫");
    expect(t).not.toContain("var x");
  });

  it("đổi giá về số đồng", () => {
    expect(parseVnd("269000")).toBe(269000);
    expect(parseVnd("890000.00")).toBe(890000);
    expect(parseVnd("4.990.000 ₫")).toBe(4990000);
    expect(parseVnd("2,836,000đ")).toBe(2836000);
    expect(parseVnd("")).toBeUndefined();
    expect(parseVnd(0)).toBeUndefined();
  });

  it("nhận ra trang chặn", () => {
    expect(isBlockPage("<title>Just a moment...</title>", 403)).toBe(true);
    expect(isBlockPage("<title>Security Check</title><div id=\"captcha_container\"></div>", 200)).toBe(true);
    expect(isBlockPage(fptHtml, 200)).toBe(false);
  });

  it("đọc trang qua safeFetch; từ chối Shopee / TikTok / trang chặn", async () => {
    const fetchImpl = routes({
      "https://fptshop.com.vn/dien-thoai/iphone-16": { body: fptHtml },
      "https://www.guardian-like.example/": { status: 403, body: "<title>Just a moment...</title>" },
    });
    const r = await readPage("https://fptshop.com.vn/dien-thoai/iphone-16", { fetchImpl, resolve: publicDns });
    expect(r.product?.price_vnd).toBe(23990000);
    expect(r.title).toBe("iPhone 16 | FPT Shop");
    await expect(readPage("https://shopee.vn/a-i.1.2")).rejects.toMatchObject({ code: "khong_doc_ten_mien_nay" });
    await expect(readPage("https://www.tiktok.com/view/product/1")).rejects.toBeInstanceOf(PageError);
    await expect(readPage("https://www.guardian-like.example/", { fetchImpl, resolve: publicDns })).rejects.toMatchObject({ code: "bi_chan" });
  });
});

describe("Tiki", () => {
  const product = {
    id: 279323604,
    name: "Tai nghe Bluetooth True Wireless Redmi Buds 6 Play - Hàng Chính Hãng",
    url_key: "tai-nghe-bluetooth-true-wireless-redmi-buds-6-play-hang-chinh-hang-p279323604",
    price: 302000,
    list_price: 390000,
    rating_average: 4.8,
    review_count: 5,
    all_time_quantity_sold: 33,
    inventory_status: "available",
    current_seller: { id: 1, name: "Tiki Trading" },
    badges_new: [{ code: "is_authentic" }, { code: "return_policy" }],
  };
  const reviews = {
    data: [
      { rating: 5, created_at: 1782619950, content: "chất lượng vượt quá số tiền", created_by: { purchased: true } },
      { rating: 4, created_at: 1782619999, content: "Âm thanh tốt", created_by: { purchased: false } },
    ],
  };
  const fetchImpl = routes({
    "https://tiki.vn/api/v2/products/279323604": { body: JSON.stringify(product), type: "application/json" },
    "https://tiki.vn/api/v2/reviews?product_id=279323604": { body: JSON.stringify(reviews), type: "application/json" },
    "https://tiki.vn/api/v2/products?limit=5&q=": { body: JSON.stringify({ data: [product] }), type: "application/json" },
    "https://tiki.vn/api/v2/products/111": { body: "<!DOCTYPE html><html><title>verify</title></html>", type: "text/html" },
  });

  it("thông tin sản phẩm + review có ngày + người bán chính thức", async () => {
    const p = await tikiProduct("279323604", { fetchImpl, resolve: publicDns });
    expect(p).toMatchObject({
      name: product.name,
      url: "https://tiki.vn/tai-nghe-bluetooth-true-wireless-redmi-buds-6-play-hang-chinh-hang-p279323604.html",
      price_vnd: 302000,
      list_price_vnd: 390000,
      rating: 4.8,
      review_count: 5,
      sold: 33,
      seller: { name: "Tiki Trading", official: true },
      authentic: true,
      in_stock: true,
    });
    expect(p.reviews).toHaveLength(2);
    expect(p.reviews[0]).toMatchObject({ rating: 5, purchased: true });
    expect(Object.values(p.review_days).reduce((a, b) => a + b, 0)).toBe(2);
  });

  it("Tiki trả trang kiểm tra bot (HTML, 200) → lỗi rõ ràng thay vì lỗi JSON", async () => {
    await expect(tikiProduct("111", { fetchImpl, resolve: publicDns })).rejects.toThrow("Tiki tạm chặn truy cập tự động");
  });

  it("tìm theo từ khóa; mã sai thì báo lỗi", async () => {
    const items = await tikiSearch("redmi buds 6 play", { fetchImpl, resolve: publicDns });
    expect(items[0]).toMatchObject({ id: "279323604", price_vnd: 302000 });
    await expect(tikiProduct("abc")).rejects.toThrow();
  });
});

describe("search_web", () => {
  it("lọc rác, gắn tier; lọc tên miền ra 0 thì tìm rộng rồi tự lọc", async () => {
    const calls: unknown[] = [];
    const fetchImpl = (async (_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      calls.push(body);
      const results = body.include_domains
        ? []
        : [
            { title: "Redmi Buds 6 Play", url: "https://www.mi.com/vn/product/redmi-buds-6-play", content: "Tai nghe" },
            { title: "Xiaomi", url: "https://tavily.com/knowledge/company/x", content: "" },
            { title: "TGDD Redmi Buds 6 Play", url: "https://www.thegioididong.com/tai-nghe/redmi-buds-6-play", content: "290.000₫" },
            { title: "Shop nhỏ", url: "https://shopnho.vn/redmi", content: "" },
          ];
      return new Response(JSON.stringify({ results }), { status: 200 });
    }) as typeof fetch;
    const hits = await searchWeb("Tai nghe Redmi Buds 6 Play", {}, { fetchImpl, apiKey: "k", provider: "tavily" });
    expect(calls).toHaveLength(2);
    expect(calls[0]).toMatchObject({ query: "Tai nghe Redmi Buds 6 Play", country: "vietnam", search_depth: "basic" });
    expect(hits.map((h) => [h.domain, h.tier])).toEqual([
      ["mi.com", 1],
      ["thegioididong.com", 2],
    ]);
  });

  it("thiếu key thì báo lỗi rõ", async () => {
    await expect(searchWeb("x", {}, { apiKey: "", provider: "tavily" })).rejects.toMatchObject({ code: "thieu_key" });
  });
});
