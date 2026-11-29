import { describe, expect, it } from "vitest";
import { isVagueName, shortProductName, vagueSuggestions } from "./vague";

describe("isVagueName (SAA-23)", () => {
  it("chỉ có loại hàng + chữ mô tả chung → hỏi lại", () => {
    for (const s of ["tai nghe bluetooth", "Tai nghe không dây", "nồi chiên không dầu", "iphone", "máy lọc không khí", "kem chống nắng", "sạc dự phòng", "Nồi cơm điện loại nào tốt", "son môi"])
      expect(isVagueName(s), s).toBe(true);
  });

  it("có hãng, tên mẫu hoặc số → không hỏi", () => {
    for (const s of ["tai nghe sony", "Tai nghe Redmi Buds 6 Play", "iphone 15", "nồi chiên không dầu Philips", "kem chống nắng la roche posay", "sạc dự phòng 10000mAh", "máy lọc không khí xiaomi"])
      expect(isVagueName(s), s).toBe(false);
  });

  it("không nhận ra loại hàng hoặc câu quá dài → không đoán", () => {
    expect(isVagueName("viên uống hạ đường huyết")).toBe(false);
    expect(isVagueName("cục gạch")).toBe(false);
    expect(isVagueName("tai nghe không dây chống ồn tốt cho người già đi bộ")).toBe(false);
  });
});

describe("gợi ý trả lời nhanh", () => {
  it("bỏ đuôi quảng cáo, cắt cho vừa nút", () => {
    expect(shortProductName("Tai nghe Bluetooth Redmi Buds 6 Play - Hàng chính hãng")).toBe("Tai nghe Bluetooth Redmi Buds 6 Play");
    expect(shortProductName("Nồi chiên không dầu Philips HD9200 (4.1L) | Bảo hành 2 năm")).toBe("Nồi chiên không dầu Philips HD9200");
    expect(shortProductName("Máy lọc không khí UV, điện áp 100-240v/60hz, Model:")).toBe("Máy lọc không khí UV");
    expect(shortProductName("A".repeat(10) + " " + "b".repeat(80)).length).toBeLessThanOrEqual(60);
  });

  it("tối đa 3 mẫu, bỏ phụ kiện và món trùng, xếp theo điểm × số đánh giá", () => {
    const items = [
      { id: "1", name: "Ốp bảo vệ tai nghe", url: "u1", price_vnd: 50000, review_count: 900, rating: 5 },
      { id: "2", name: "Tai nghe Sony WF-C510 - Hàng chính hãng", url: "u2", price_vnd: 1290000, review_count: 300, rating: 4.8 },
      { id: "3", name: "Tai nghe Sony WF-C510 - Hàng chính hãng", url: "u3", price_vnd: 1250000, review_count: 10, rating: 4.8 },
      { id: "4", name: "Tai nghe Redmi Buds 6 Play", url: "u4", price_vnd: 302000, review_count: 1200, rating: 4.7 },
      { id: "5", name: "Tai nghe JBL Wave Beam 2", url: "u5", price_vnd: 1490000, review_count: 50, rating: 4.6 },
      { id: "6", name: "Tai nghe Baseus Bowie E3", url: "u6", price_vnd: 390000, review_count: 5, rating: 4 },
    ];
    expect(vagueSuggestions(items, "tai nghe bluetooth")).toEqual(["Tai nghe Redmi Buds 6 Play", "Tai nghe Sony WF-C510", "Tai nghe JBL Wave Beam 2"]);
    expect(vagueSuggestions([], "tai nghe")).toEqual([]);
  });
});
