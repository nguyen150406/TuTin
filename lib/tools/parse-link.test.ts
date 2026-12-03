import { describe, expect, it } from "vitest";
import { assertPublicUrl, FetchError, isPrivateAddress, safeFetch } from "./http";
import { extractUrl, isShortLink, LinkError, nameOnlyLink, needsName, parseLink, parseProductUrl } from "./parse-link";

// Link thật từ spike SAA-11 (scripts/spike/links.json). Không gọi mạng: fetch / DNS được giả lập.
const publicDns = (async () => [{ address: "93.184.216.34", family: 4 }]) as never;

function fakeFetch(map: Record<string, { status: number; location?: string }>): typeof fetch {
  return (async (input: URL | string) => {
    const url = input.toString();
    const hit = map[url];
    if (!hit) return new Response("", { status: 404 });
    return new Response("", { status: hit.status, headers: hit.location ? { location: hit.location } : {} });
  }) as typeof fetch;
}

describe("parseProductUrl", () => {
  it("Shopee dạng có tên", () => {
    const p = parseProductUrl(
      "https://shopee.vn/Tai-nghe-True-Wireless-Earbuds-SoundPEATS-Freedots-Bluetooth-5.0-H%C3%A0ng-ch%C3%ADnh-h%C3%A3ng-i.313873802.9156825570",
    );
    expect(p).toMatchObject({ platform: "shopee", item_id: "313873802.9156825570", canonical_url: "https://shopee.vn/product/313873802/9156825570" });
    expect(p?.name_guess).toBe("Tai nghe True Wireless Earbuds SoundPEATS Freedots Bluetooth 5.0 Hàng chính hãng");
  });

  it("Shopee dạng /product/ không có tên → cần hỏi", () => {
    const p = parseProductUrl("https://shopee.vn/product/3932239/1671068614/");
    expect(p).toMatchObject({ platform: "shopee", item_id: "3932239.1671068614" });
    expect(p?.name_guess).toBeUndefined();
  });

  it("Shopee amp và có ngoặc trong tên", () => {
    expect(parseProductUrl("https://shopee.vn/amp/Tai-nghe-bluetooth-TWS-T3-WK-Design-ch%C3%ADnh-h%C3%A3ng-i.40129544.7438879046")?.item_id).toBe("40129544.7438879046");
    expect(
      parseProductUrl("https://shopee.vn/Tai-Nghe-Kh%C3%B4ng-D%C3%A2y-QCY-Melobuds-Pro-ANC-(Bluetooth-v5.3-8.5H-LDAC-Hi-Res-Audio-ENC)-i.169921549.52302315195")?.name_guess,
    ).toContain("QCY Melobuds Pro ANC");
  });

  it("Lazada", () => {
    const p = parseProductUrl("https://www.lazada.vn/products/noi-chien-khong-dau-tefal-42-lit-ey401d15-i983004230.html?spm=abc");
    expect(p).toMatchObject({ platform: "lazada", item_id: "983004230", name_guess: "noi chien khong dau tefal 42 lit ey401d15" });
    expect(p?.canonical_url).toBe("https://www.lazada.vn/products/noi-chien-khong-dau-tefal-42-lit-ey401d15-i983004230.html");
  });

  it("Tiki", () => {
    const p = parseProductUrl("https://tiki.vn/tai-nghe-bluetooth-true-wireless-redmi-buds-6-play-hang-chinh-hang-p279323604.html?spid=279323605");
    expect(p).toMatchObject({ platform: "tiki", item_id: "279323604", name_guess: "tai nghe bluetooth true wireless redmi buds 6 play hang chinh hang" });
  });

  it("TikTok: có og_info thì lấy tên, không có thì phải hỏi", () => {
    const og = encodeURIComponent(JSON.stringify({ title: "Son kem lì mẫu" }));
    expect(parseProductUrl(`https://www.tiktok.com/view/product/1729384756123456789?og_info=${og}`)).toMatchObject({
      platform: "tiktok",
      item_id: "1729384756123456789",
      name_guess: "Son kem lì mẫu",
    });
    const p = parseProductUrl("https://shop.tiktok.com/view/product/1729384756123456789?region=VN");
    expect(p?.name_guess).toBeUndefined();
  });

  it("trang danh mục của sàn không phải sản phẩm; web khác là khac", () => {
    expect(parseProductUrl("https://tiki.vn/tai-nghe-bluetooth/c1811")).toBeUndefined();
    expect(parseProductUrl("https://shop.tiktok.com/vn/c")).toBeUndefined();
    expect(parseProductUrl("https://fptshop.com.vn/dien-thoai/iphone-16")?.platform).toBe("khac");
  });
});

describe("tên đoán từ đường dẫn nhà bán lẻ (trang chặn đọc vẫn có tên để tìm)", () => {
  it("lấy đoạn cuối, bỏ đuôi .html và mã số; đoạn không giống tên thì bỏ", () => {
    expect(parseProductUrl("https://www.thegioididong.com/dtdd/iphone-15-128gb")?.name_guess).toBe("iphone 15 128gb");
    expect(parseProductUrl("https://hasaki.vn/san-pham/kem-chong-nang-la-roche-posay-anthelios-50ml-123456.html")?.name_guess).toBe("kem chong nang la roche posay anthelios 50ml");
    expect(parseProductUrl("https://cellphones.com.vn/iphone-15.html?utm=x")?.name_guess).toBe("iphone 15");
    expect(parseProductUrl("https://www.facebook.com/groups/123/posts/456")?.name_guess).toBeUndefined();
    expect(parseProductUrl("https://example.com/product?id=1")?.name_guess).toBeUndefined();
    expect(parseProductUrl("https://example.com/")?.name_guess).toBeUndefined();
  });
});

describe("extractUrl", () => {
  it("lấy link trong câu, bỏ dấu câu ở cuối", () => {
    expect(extractUrl("Mua cái này được không? https://s.shopee.vn/AbC123.")).toBe("https://s.shopee.vn/AbC123");
    expect(extractUrl("xem vt.tiktok.com/ZSabc/ nha")).toBe("https://vt.tiktok.com/ZSabc/");
    expect(extractUrl("tai nghe redmi buds 6")).toBeUndefined();
  });
  it("link nhà bán lẻ dán thiếu https:// → vẫn là link, không bị tìm như một tên món", () => {
    expect(extractUrl("fptshop.com.vn/dien-thoai/iphone-15")).toBe("https://fptshop.com.vn/dien-thoai/iphone-15");
    expect(extractUrl("xem giúp www.dienmayxanh.com/noi-chien/philips-hd9252 nhé")).toBe("https://www.dienmayxanh.com/noi-chien/philips-hd9252");
    expect(extractUrl("Redmi Buds 6.0 Play")).toBeUndefined();
    expect(extractUrl("máy lọc 4.2 lít")).toBeUndefined();
  });
});

describe("parseLink", () => {
  it("mở link rút gọn Shopee qua 2 lần chuyển hướng", async () => {
    const fetchImpl = fakeFetch({
      "https://s.shopee.vn/AbC123": { status: 302, location: "https://shopee.vn/universal-link/x" },
      "https://shopee.vn/universal-link/x": { status: 301, location: "/May-say-toc-mau-i.11.22?utm=share" },
      "https://shopee.vn/May-say-toc-mau-i.11.22?utm=share": { status: 200 },
    });
    const p = await parseLink("https://s.shopee.vn/AbC123", { fetchImpl, resolve: publicDns });
    expect(p).toMatchObject({ platform: "shopee", item_id: "11.22", name_guess: "May say toc mau", resolved: true });
    expect(needsName(p)).toBe(false);
  });

  it("link rút gọn Shopee có tiền tố vùng (vn.shp.ee) → mở ra trang sản phẩm, không có tên → hỏi tên", async () => {
    const fetchImpl = fakeFetch({
      "https://vn.shp.ee/LaFaBpig": { status: 301, location: "https://shopee.vn/product/212004800/4012091133?d_id=901a7&utm_content=x" },
      "https://shopee.vn/product/212004800/4012091133?d_id=901a7&utm_content=x": { status: 200 },
    });
    const p = await parseLink("https://vn.shp.ee/LaFaBpig", { fetchImpl, resolve: publicDns });
    expect(p).toMatchObject({ platform: "shopee", item_id: "212004800.4012091133", canonical_url: "https://shopee.vn/product/212004800/4012091133" });
    expect(needsName(p)).toBe(true);
    expect(isShortLink("https://id.shp.ee/abc")).toBe(true);
    expect(isShortLink("https://evilshp.ee/abc")).toBe(false);
  });

  it("TikTok rút gọn không có tên → needsName", async () => {
    const fetchImpl = fakeFetch({
      "https://vt.tiktok.com/ZSabc/": { status: 301, location: "https://www.tiktok.com/view/product/1729000000000000001?u=1" },
      "https://www.tiktok.com/view/product/1729000000000000001?u=1": { status: 200 },
    });
    const p = await parseLink("vt.tiktok.com/ZSabc/", { fetchImpl, resolve: publicDns });
    expect(p.platform).toBe("tiktok");
    expect(needsName(p)).toBe(true);
  });

  it("báo lỗi rõ ràng", async () => {
    await expect(parseLink("không có link")).rejects.toMatchObject({ code: "khong_co_link" });
    await expect(parseLink("https://tiki.vn/tai-nghe-bluetooth/c1811")).rejects.toBeInstanceOf(LinkError);
    const loop = fakeFetch({ "https://s.shopee.vn/x": { status: 302, location: "https://s.shopee.vn/x" } });
    await expect(parseLink("https://s.shopee.vn/x", { fetchImpl: loop, resolve: publicDns })).rejects.toMatchObject({ code: "khong_mo_duoc" });
  });
});

describe("http an toàn (chặn SSRF)", () => {
  it("nhận ra địa chỉ nội bộ", () => {
    for (const ip of ["127.0.0.1", "10.1.2.3", "172.20.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:10.0.0.1"]) {
      expect(isPrivateAddress(ip), ip).toBe(true);
    }
    for (const ip of ["93.184.216.34", "8.8.8.8", "2606:4700::1111"]) expect(isPrivateAddress(ip), ip).toBe(false);
  });

  it("chặn URL trỏ vào nội bộ, kể cả qua DNS và chuyển hướng", async () => {
    await expect(assertPublicUrl("http://localhost:3000")).rejects.toMatchObject({ code: "dia_chi_noi_bo" });
    await expect(assertPublicUrl("http://169.254.169.254/latest")).rejects.toMatchObject({ code: "dia_chi_noi_bo" });
    await expect(assertPublicUrl("file:///etc/passwd")).rejects.toMatchObject({ code: "url_khong_hop_le" });
    const privateDns = (async () => [{ address: "10.0.0.5", family: 4 }]) as never;
    await expect(assertPublicUrl("https://evil.example", privateDns)).rejects.toBeInstanceOf(FetchError);
    const toMeta = fakeFetch({ "https://ok.example/": { status: 302, location: "http://169.254.169.254/" } });
    await expect(safeFetch("https://ok.example/", { fetchImpl: toMeta, resolve: publicDns })).rejects.toMatchObject({ code: "dia_chi_noi_bo" });
  });
});

describe("gõ tên không có link", () => {
  it("đủ dài / có hãng + mẫu → tìm theo tên; quá ngắn → không", () => {
    expect(nameOnlyLink("  Viên uống hạ đường huyết  ")).toMatchObject({ platform: "khac", name_only: true, name_guess: "Viên uống hạ đường huyết", canonical_url: "" });
    expect(nameOnlyLink("iPhone16")?.name_only).toBe(true);
    expect(nameOnlyLink("abc")).toBeUndefined();
    expect(nameOnlyLink("tainghe")).toBeUndefined();
    expect(nameOnlyLink("123 456")).toBeUndefined();
    expect(nameOnlyLink("x".repeat(201) + " y")).toBeUndefined();
  });
});
