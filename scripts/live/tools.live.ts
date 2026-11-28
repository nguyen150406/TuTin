import { describe, expect, it } from "vitest";
import { parseLink } from "@/lib/tools/parse-link";
import { readPage } from "@/lib/tools/read-page";
import { searchWeb } from "@/lib/tools/search-web";
import { tikiProduct, tikiSearch } from "@/lib/tools/tiki";

// Gọi mạng thật (Tiki, Tavily, trang bán lẻ). Tốn 1–2 lượt Tavily.
describe("công cụ với mạng thật", () => {
  it("Tiki", async () => {
    const p = await tikiProduct("279323604");
    console.log("tiki:", p.name, p.price_vnd, p.seller, p.reviews.length, "review");
    expect(p.price_vnd).toBeGreaterThan(0);
    const s = await tikiSearch("redmi buds 6 play");
    expect(s.length).toBeGreaterThan(0);
  });

  it("read_page", async () => {
    for (const u of ["https://fptshop.com.vn/dien-thoai/iphone-16", "https://www.dienmayxanh.com/noi-chien-khong-dau/tefal-ey401d15", "https://www.lazada.vn/products/noi-chien-khong-dau-tefal-42-lit-ey401d15-i983004230.html"]) {
      const r = await readPage(u);
      console.log("read_page:", new URL(u).hostname, r.product, r.text.length, "ký tự");
      expect(r.product?.price_vnd).toBeGreaterThan(0);
    }
  });

  it("search_web", async () => {
    const hits = await searchWeb("Nồi chiên không dầu Tefal EY401D15");
    console.log("search_web:", hits.map((h) => `${h.domain}(${h.tier ?? "-"})`).join(", "));
    expect(hits.length).toBeGreaterThan(0);
  });

  it("parse_link", async () => {
    const p = await parseLink("xem giúp https://tiki.vn/tai-nghe-bluetooth-true-wireless-redmi-buds-6-play-hang-chinh-hang-p279323604.html");
    expect(p.platform).toBe("tiki");
  });
});
