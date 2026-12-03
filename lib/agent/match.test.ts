import { describe, expect, it } from "vitest";
import { matchProduct, modelTokens, specs } from "./match";

describe("match_product (code)", () => {
  it("đọc thông số và mã mẫu", () => {
    expect([...specs("Nồi chiên Tefal 4,2 lít 1500W")]).toEqual(["4.2l", "1500w"]);
    expect([...modelTokens("Nồi chiên không dầu Tefal EY401D15 4.2 lít")]).toEqual(["ey401d15"]);
    expect([...modelTokens("iPhone 16 128GB")]).toEqual(["16"]);
  });

  it("cùng món", () => {
    expect(matchProduct("Tai nghe Bluetooth True Wireless Redmi Buds 6 Play - Hàng Chính Hãng", "Tai nghe TWS Xiaomi Redmi Buds 6 Play").verdict).toBe("chac_chan");
    expect(matchProduct("Nồi chiên không dầu Tefal EY401D15 4.2 lít", "Nồi chiên không dầu Tefal EY401D15 4.2L 1500W").verdict).toBe("chac_chan");
    expect(matchProduct("iPhone 16 128GB", "Điện thoại iPhone 16 128GB chính hãng VN/A").verdict).toBe("chac_chan");
  });

  it("khác phiên bản / thông số / mẫu", () => {
    expect(matchProduct("Redmi Buds 6 Play", "Redmi Buds 6 Active").verdict).toBe("khac_mon");
    expect(matchProduct("Redmi Buds 6 Play", "Redmi Buds 6 Pro").verdict).toBe("khac_mon");
    expect(matchProduct("iPhone 16 128GB", "iPhone 16 256GB").verdict).toBe("khac_mon");
    expect(matchProduct("iPhone 16 128GB", "iPhone 16 Plus 128GB").verdict).toBe("khac_mon");
    expect(matchProduct("iPhone 16 128GB", "iPhone 15 128GB").verdict).toBe("khac_mon");
    expect(matchProduct("Tefal EY401D15", "Tefal EY201D15").verdict).toBe("khac_mon");
    expect(matchProduct("Kem chống nắng La Roche-Posay Anthelios XL 50ml", "Kem chống nắng La Roche-Posay Anthelios XL 15ml").verdict).toBe("khac_mon");
  });

  it("không có mã mẫu thì tối đa là khá chắc", () => {
    expect(matchProduct("Kem chống nắng La Roche-Posay Anthelios XL 50ml", "La Roche-Posay Kem chống nắng Anthelios XL 50ml").verdict).toBe("kha_chac");
    expect(matchProduct("Sữa rửa mặt CeraVe Foaming Cleanser 236ml", "Combo 2 sữa rửa mặt CeraVe Foaming Cleanser 236ml").verdict).toBe("kha_chac");
  });

  it("bỏ qua từ quảng cáo chung chung khi so tên (Shopee hay ghi dài)", () => {
    expect(matchProduct("Tai nghe True Wireless Earbuds SoundPEATS Freedots Bluetooth 5.0 Hàng chính hãng", "Tai nghe không dây Soundpeats Freedots").verdict).toBe("kha_chac");
    // Khác tên mẫu thì vẫn là món khác.
    expect(matchProduct("Tai nghe True Wireless Earbuds SoundPEATS Freedots Bluetooth 5.0 Hàng chính hãng", "Tai nghe không dây Soundpeats Air3 Deluxe").verdict).toBe("khac_mon");
    expect(matchProduct("Tai nghe không dây Soundpeats Freedots", "Tai nghe không dây JBL Tune Flex").verdict).toBe("khac_mon");
  });

  it("vỏ / bao / case của món là phụ kiện, không phải món (thấy 03/12 khi kiểm AirPods từ ảnh chụp)", () => {
    const n = "Tai nghe Apple AirPods Pro 2 (USB-C) chính hãng";
    expect(matchProduct(n, "Bao case ốp stripes cho AirPods Pro 2 USB-C").verdict).toBe("khac_mon");
    expect(matchProduct(n, "Case AirPods Pro 2 silicon").verdict).toBe("khac_mon");
    expect(matchProduct(n, "Vỏ bảo vệ AirPods Pro 2 chống sốc").verdict).toBe("khac_mon");
    expect(matchProduct(n, "Túi đựng tai nghe AirPods Pro 2").verdict).toBe("khac_mon");
    // Món chính vẫn khớp.
    expect(matchProduct(n, "Tai nghe Apple AirPods Pro 2 USB-C MTJV3").verdict).not.toBe("khac_mon");
    // Tên món gốc là phụ kiện thì so như thường.
    expect(matchProduct("Case AirPods Pro 2 silicon", "Case AirPods Pro 2 silicone xanh").verdict).not.toBe("khac_mon");
  });
});
