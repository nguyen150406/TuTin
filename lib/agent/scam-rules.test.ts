import { describe, expect, it } from "vitest";
import { scamRules, stripVi } from "./scam-rules";

const codes = (i: Parameters<typeof scamRules>[0]) => scamRules(i).map((s) => s.code);

describe("scamRules (SAA-30)", () => {
  it("bắt quảng cáo hứa chữa bệnh – có dấu và tên không dấu từ đường dẫn", () => {
    expect(codes({ name: "Viên uống thảo dược chữa khỏi tiểu đường sau 30 ngày" })).toEqual(["hua_chua_benh"]);
    expect(codes({ name: "vien-uong-dong-trung-ha-thao-tri-dut-diem-gout" })).toEqual(["hua_chua_benh"]);
    expect(codes({ text: "Cam kết khỏi bệnh, không khỏi hoàn tiền 100%" })).toEqual(["hua_chua_benh"]);
    expect(codes({ text: "Đánh bay ung thư, thay thế hoàn toàn thuốc tây" })).toEqual(["hua_chua_benh"]);
    expect(scamRules({ name: "Tinh chất đẩy lùi tiểu đường" })[0].evidence).toContain("đẩy lùi tiểu đường");
  });

  it("không báo nhầm: câu bắt buộc trên nhãn TPCN, câu phủ định, mỹ phẩm 'trị mụn', review 'chưa khỏi'", () => {
    expect(codes({ text: "Thực phẩm này không phải là thuốc và không có tác dụng thay thế thuốc chữa bệnh." })).toEqual([]);
    expect(codes({ name: "Kem trị mụn La Roche-Posay Effaclar Duo+ 40ml chính hãng" })).toEqual([]);
    expect(codes({ text: "Dùng 2 tuần rồi mà vẫn chưa khỏi hẳn, chắc phải dùng thêm" })).toEqual([]);
    expect(codes({ name: "Máy đo đường huyết Accu-Chek Instant cho người tiểu đường" })).toEqual([]);
    expect(codes({ name: "sua-bot-glucerna-cho-nguoi-tieu-duong-850g" })).toEqual([]);
    // Câu thật trên Tiki (soi 48 món nhóm sức khỏe):
    expect(codes({ text: "Glucosamine Orihiro hiệu quả cho người đang điều trị bệnh Gout" })).toEqual([]);
    expect(codes({ text: "Hỗ trợ điều trị bệnh tiểu đường. Hỗ trợ điều trị ung thư." })).toEqual([]);
    expect(codes({ text: "vị thuốc hữu hiệu trong điều trị Đái Tháo Đường" })).toEqual([]);
    expect(codes({ name: "Tai nghe Bluetooth Redmi Buds 6 Play - Hàng Chính Hãng", tier: 1, price: 302000, reviewCount: 2000 })).toEqual([]);
  });

  it("bắt kéo giao dịch ngoài sàn, bỏ qua câu phủ định", () => {
    expect(codes({ text: "Inbox zalo để được giá sỉ tốt nhất" })).toEqual(["chuyen_khoan_ngoai_san"]);
    expect(codes({ text: "Liên hệ Zalo: 0912 345 678 để đặt" })).toEqual(["chuyen_khoan_ngoai_san"]);
    expect(codes({ text: "Vui lòng chuyển khoản trước 50% để giữ hàng" })).toEqual(["chuyen_khoan_ngoai_san"]);
    expect(codes({ text: "Shop KHÔNG yêu cầu chuyển khoản trước, thanh toán khi nhận hàng" })).toEqual([]);
  });

  it("shop thường ít đánh giá mà giá cao; tự nhận chính hãng mà rẻ bất thường", () => {
    expect(scamRules({ name: "Máy lọc không khí", tier: 4, reviewCount: 12, price: 2_500_000 })).toMatchObject([{ code: "it_danh_gia_gia_cao", severity: "nhe" }]);
    expect(codes({ name: "Máy lọc không khí", tier: 1, reviewCount: 12, price: 2_500_000 })).toEqual([]);
    expect(codes({ name: "AirPods Pro 2 chính hãng", tier: 4, reviewCount: 500, price: 900_000, refPrices: [5_990_000, 6_190_000] })).toEqual(["tu_nhan_chinh_hang"]);
    expect(codes({ name: "AirPods Pro 2 chính hãng", tier: 4, reviewCount: 500, price: 5_500_000, refPrices: [5_990_000, 6_190_000] })).toEqual([]);
  });

  it("giá thấp bất thường: ≥ 3 giá ở nhà bán lẻ lớn cùng món, giá < 50% trung vị (gợi ý cho agent)", () => {
    const sig = scamRules({ name: "Máy lọc không khí Xiaomi 4 Lite", tier: 4, reviewCount: 300, price: 1_000_000, refPrices: [2_500_000, 2_600_000, 2_800_000] });
    expect(sig).toEqual([{ code: "gia_thap_bat_thuong", severity: "vua", evidence: "Giá 1.000.000 đ thấp hơn một nửa giá trung vị 2.600.000 đ ở nhà bán lẻ lớn" }]);
    expect(codes({ name: "Máy lọc", tier: 4, reviewCount: 300, price: 1_000_000, refPrices: [2_500_000, 2_600_000] })).toEqual([]);
    expect(codes({ name: "Máy lọc", tier: 4, reviewCount: 300, price: 2_000_000, refPrices: [2_500_000, 2_600_000, 2_800_000] })).toEqual([]);
  });

  it("review lặp nguyên văn", () => {
    const same = "Sản phẩm tuyệt vời, giao hàng nhanh, đóng gói cẩn thận";
    expect(codes({ reviews: [same, same, `${same}!`, "ok"] })).toEqual(["review_dang_ngo"]);
    expect(codes({ reviews: [same, same, "Hàng dùng tốt, pin trâu"] })).toEqual([]);
    expect(codes({ reviews: ["tốt", "tốt", "tốt", "tốt"] })).toEqual([]);
  });

  it("bỏ dấu", () => {
    expect(stripVi("Đồng hồ chữa khỏi")).toBe("Dong ho chua khoi");
  });
});
