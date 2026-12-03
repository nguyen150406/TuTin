import { describe, expect, it } from "vitest";
import { letterOf, productGender, sizeForProduct, suggestSize } from "./size";

describe("letterOf / productGender", () => {
  it("đọc chữ size và giới tính trên tên món", () => {
    expect(letterOf("XXL")).toBe("2XL");
    expect(letterOf("Size L (60-70kg)")).toBe("L");
    expect(productGender("Áo thun nữ cổ tròn")).toBe("nu");
    expect(productGender("Giày chạy bộ nam")).toBe("nam");
    expect(productGender("Áo khoác Việt Nam")).toBeUndefined();
    expect(productGender("Áo hoodie unisex")).toBe("unisex");
  });
});

describe("suggestSize (bảng size của shop)", () => {
  it("ưu tiên bảng size theo cân nặng của shop, kiểu mặc rộng tăng một size", () => {
    const vals = ["M (48-55kg)", "L (56-63kg)", "XL (64-72kg)"];
    expect(suggestSize("Size", vals, { weight_kg: 58 }, { name: "Áo thun" })?.value).toBe("L (56-63kg)");
    expect(suggestSize("Size", vals, { weight_kg: 58, fit: "rong" }, { name: "Áo thun" })?.value).toBe("XL (64-72kg)");
  });
});

describe("sizeForProduct (trang kết quả, chưa có bảng size của shop)", () => {
  it("áo: bảng phổ biến theo giới tính của món, rồi của hồ sơ", () => {
    const s = sizeForProduct({ gender: "nam", height_cm: 172, weight_kg: 66 }, { name: "Áo polo nam Coolmate", category: "quan_ao" });
    expect(s?.value).toBe("L");
    expect(s?.reason).toContain("cao 172 cm, 66 kg");
    expect(s?.reason).toContain("bảng size của shop");
    // Món ghi "nữ" thì dùng bảng nữ dù hồ sơ là nam (mua tặng).
    expect(sizeForProduct({ gender: "nam", weight_kg: 55 }, { name: "Áo thun nữ", category: "quan_ao" })?.value).toBe("L");
  });

  it("giày: chiều dài bàn chân → size EU", () => {
    expect(sizeForProduct({ foot_cm: 26 }, { name: "Giày chạy bộ", category: "giay" })?.value).toBe("41");
    expect(sizeForProduct({ foot_cm: 24 }, { name: "Giày búp bê", category: "giay" })?.value).toBe("38");
  });

  it("quần jean theo vòng eo (inch)", () => {
    expect(sizeForProduct({ waist_cm: 76 }, { name: "Quần jean nam ống đứng", category: "quan_ao" })?.value).toBe("30");
  });

  it("thiếu số đo cần thiết hoặc không phải quần áo / giày → không gợi ý", () => {
    expect(sizeForProduct({ height_cm: 170 }, { name: "Giày chạy bộ", category: "giay" })).toBeUndefined();
    expect(sizeForProduct(undefined, { name: "Áo thun", category: "quan_ao" })).toBeUndefined();
    expect(sizeForProduct({ weight_kg: 60 }, { name: "Tai nghe", category: "khac" })).toBeUndefined();
  });
});
