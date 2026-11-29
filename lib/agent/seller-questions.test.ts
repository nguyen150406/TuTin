import { describe, expect, it } from "vitest";
import { questionGroup, sellerQuestions } from "./seller-questions";

describe("questionGroup (SAA-35)", () => {
  it.each([
    ["Tai nghe Bluetooth Xiaomi Redmi Buds 6 Play", "dien_tu"],
    ["Đồng hồ thông minh Huawei Watch Fit 3", "dien_tu"],
    ["Nồi chiên không dầu Philips HD9252 4.1 lít", "gia_dung"],
    ["Máy lọc không khí Xiaomi 4 Lite", "gia_dung"],
    ["Sữa rửa mặt Cerave cho da dầu 236ml", "my_pham"],
    ["Kem chống nắng La Roche-Posay Anthelios", "my_pham"],
    ["Viên uống hạ đường huyết chữa khỏi tiểu đường", "suc_khoe"],
    ["Sữa bột Ensure Gold 850g", "suc_khoe"],
    ["Áo thun nam cotton nhiều màu sắc", "thoi_trang"],
    ["Đồng hồ Casio nam MTP-1374", "thoi_trang"],
    ["Bộ lego xếp hình 500 chi tiết", "khac"],
  ])("%s → %s", (name, group) => {
    expect(questionGroup(name, "khac")).toBe(group);
  });

  it("loại TryOn mà tên không rõ → thời trang", () => {
    expect(questionGroup("Mẫu mới 2026 hot trend", "giay")).toBe("thoi_trang");
  });
});

describe("sellerQuestions", () => {
  const product = { name: "Tai nghe Redmi Buds 6 Play", platform: "tiki", category: "khac" } as const;
  it("3 câu, khác nhau theo ngành hàng", () => {
    const a = sellerQuestions({ verdict: "nen_mua", product });
    const b = sellerQuestions({ verdict: "nen_mua", product: { ...product, name: "Kem chống nắng Anessa" } });
    expect(a).toHaveLength(3);
    expect(b).toHaveLength(3);
    expect(a).not.toEqual(b);
  });
  it("Đừng mua → không gợi ý hỏi shop", () => {
    expect(sellerQuestions({ verdict: "dung_mua", product })).toBeUndefined();
  });
});
