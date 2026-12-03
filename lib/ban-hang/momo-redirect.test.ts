import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { hmac, type MomoConfig, rawSignature, redirectOutcome, RESULT_FIELDS } from "./momo";

// Trang /ban-hang/momo-xong (khách được đưa về sau khi trả tiền) chạy trên tên miền TuTin. Tham số trên địa chỉ trang ai cũng
// gõ được → không được hiện "Thanh toán thành công… Shop đã nhận 5.000.000đ" khi chưa kiểm chữ ký (kẻ gian dùng làm biên nhận giả).

const cfg: MomoConfig = { partnerCode: "TEST", accessKey: "khoa-truy-cap", secretKey: "khoa-bi-mat-thu-nghiem", apiUrl: "https://test-payment.momo.vn", env: "sandbox" };
const params = (over: Record<string, string> = {}) => ({
  partnerCode: "TEST",
  orderId: "TT-abc123",
  requestId: "TT-abc123",
  amount: "250000",
  orderInfo: "Thanh toán đơn hàng",
  orderType: "momo_wallet",
  transId: "4088878653",
  resultCode: "0",
  message: "Thành công.",
  payType: "qr",
  responseTime: "1764730000000",
  extraData: "",
  ...over,
});
const signed = (q: Record<string, string>) => ({ ...q, signature: hmac(rawSignature(RESULT_FIELDS, { ...q, accessKey: cfg.accessKey }), cfg.secretKey) });

describe("trang kết quả sau khi khách trả tiền qua MoMo", () => {
  it("chữ ký đúng, resultCode 0 → báo thành công kèm số tiền", () => {
    const r = redirectOutcome(signed(params()), cfg);
    expect(r.state).toBe("thanh_cong");
    expect(r.title).toBe("Thanh toán thành công");
    expect(r.message).toContain("250.000đ");
    expect(r.orderId).toBe("TT-abc123");
  });

  it("không có chữ ký, chữ ký sai hoặc số tiền bị sửa sau khi ký → không báo thành công, không hiện số tiền", () => {
    const fakes = [
      params({ amount: "5000000" }),
      { ...params({ amount: "5000000" }), signature: "0".repeat(64) },
      { ...signed(params()), amount: "5000000" },
    ];
    for (const q of fakes) {
      const r = redirectOutcome(q, cfg);
      expect(r.state).toBe("chua_xac_nhan");
      expect(r.title).not.toMatch(/thành công/i);
      expect(r.message).not.toMatch(/5\.000\.000|đã nhận/);
    }
  });

  it("máy chủ chưa cấu hình MoMo → không kiểm được chữ ký → không báo thành công", () => {
    expect(redirectOutcome(signed(params()), null).state).toBe("chua_xac_nhan");
  });

  it("chữ ký đúng: mã lỗi → chưa thành công; mã đang xử lý → đang xử lý", () => {
    expect(redirectOutcome(signed(params({ resultCode: "1006", message: "Người dùng từ chối." })), cfg).state).toBe("that_bai");
    expect(redirectOutcome(signed(params({ resultCode: "7000" })), cfg).state).toBe("dang_xu_ly");
  });

  it("tham số lặp (mảng) hoặc mã đơn lạ → lấy giá trị đầu, lọc ký tự", () => {
    const r = redirectOutcome({ ...params(), orderId: ["TT-<b>x</b>", "khac"] }, cfg);
    expect(r.orderId).toBe("TT-bxb");
  });

  it("trang dùng kết quả đã kiểm chữ ký, không tự đọc resultCode/amount trên địa chỉ", () => {
    const src = readFileSync("app/ban-hang/momo-xong/page.tsx", "utf8");
    expect(src).toContain("redirectOutcome(");
    expect(src).not.toMatch(/q\.resultCode|q\.amount/);
  });
});
