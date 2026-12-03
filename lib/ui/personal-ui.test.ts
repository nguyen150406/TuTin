import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CancelWatch } from "@/components/cancel-watch";
import { Home } from "@/components/home";
import { BudgetView } from "@/components/personal/budget-page";
import { OnDevice } from "@/components/personal/on-device";
import { ProfileView } from "@/components/personal/profile-page";

const NOW = new Date("2026-12-15T03:00:00.000Z");
const buy = { id: "a", name: "Tai nghe Redmi Buds 6 Play", price_vnd: 750_000, at: "2026-12-02T03:00:00.000Z" };

describe("Trang Ngân sách", () => {
  it("có hạn mức: còn lại, đã chi, danh sách khoản đã mua (xóa được), ô tự thêm", () => {
    const out = renderToStaticMarkup(createElement(BudgetView, { budget: { monthly: 2_000_000 }, purchases: [buy], now: NOW }));
    expect(out).toContain("Ngân sách mua sắm");
    expect(out).toContain("1.250.000 đ");
    expect(out).toContain("Tai nghe Redmi Buds 6 Play");
    expect(out).toContain('aria-label="Xóa khoản Tai nghe Redmi Buds 6 Play"');
    expect(out).toContain("Thêm khoản đã mua");
    expect(out).toContain("Chỉ lưu trên máy này");
  });

  it("khoản của tháng trước (ghi nhầm ngày, bấm Tôi đã mua cuối tháng) vẫn xem và xóa được", () => {
    const old = { id: "o", name: "Quạt điện Senko", price_vnd: 450_000, at: "2026-11-28T03:00:00.000Z" };
    const out = renderToStaticMarkup(createElement(BudgetView, { budget: { monthly: 2_000_000 }, purchases: [buy, old], now: NOW }));
    const past = out.slice(out.indexOf("Các tháng trước"));
    expect(past).toContain("tháng 11/2026");
    expect(past).toContain("450.000 đ");
    expect(past).toContain("Quạt điện Senko");
    expect(past).toContain('aria-label="Xóa khoản Quạt điện Senko"');
  });

  it("chưa đặt hạn mức: mời đặt, vẫn cho ghi khoản đã mua", () => {
    const out = renderToStaticMarkup(createElement(BudgetView, { budget: undefined, purchases: [], now: NOW }));
    expect(out).toContain("Hạn mức mỗi tháng");
    expect(out).toContain("Đặt ngân sách tháng");
    expect(out).toContain("Thêm khoản đã mua");
    expect(out).not.toContain("NaN");
  });
});

describe("Trang Hồ sơ", () => {
  it("có số đo, kiểu mặc, sở thích, công tắc dùng hồ sơ khi tư vấn (nói rõ gửi gì)", () => {
    const out = renderToStaticMarkup(createElement(ProfileView, { profile: { gender: "nam", height_cm: 172, weight_kg: 66, foot_cm: 26 }, personalize: true }));
    expect(out).toContain("Chiều cao (cm)");
    expect(out).toContain("Bàn chân dài (cm)");
    expect(out).toContain("Thích mặc");
    expect(out).toContain("Lưu hồ sơ");
    expect(out).toContain('role="switch"');
    expect(out).toContain('aria-checked="true"');
    expect(out).toContain("Dùng hồ sơ khi tư vấn");
    expect(out).toContain("không lưu trên máy chủ");
    // Xem trước size theo số đo đang có.
    expect(out).toContain("áo size L");
    expect(out).toContain("giày size 41");
  });

  it("công tắc Dùng hồ sơ có vùng chạm 48px", () => {
    const out = renderToStaticMarkup(createElement(ProfileView, { profile: undefined, personalize: false }));
    expect(out).toMatch(/role="switch"[^>]*class="[^"]*\bh-12\b/);
  });
});

describe("Lối vào cá nhân hóa", () => {
  it("ví dụ lớn: nhãn So giá không nằm dưới nút mũi tên trên điện thoại", () => {
    const out = renderToStaticMarkup(createElement(Home, { onSubmit: () => {}, onCase: () => {} }));
    expect(out).toMatch(/class="[^"]*max-sm:mt-10[^"]*sm:mr-10[^"]*"[^>]*>So giá nơi uy tín/);
  });

  it("trang chủ có thẻ Của bạn dẫn tới Ngân sách và Hồ sơ", () => {
    const out = renderToStaticMarkup(createElement(Home, { onSubmit: () => {}, onCase: () => {} }));
    expect(out).toContain("Của bạn");
    expect(out).toContain('href="/ngan-sach"');
    expect(out).toContain('href="/ho-so"');
  });

  it("mục Trên máy này (trang Tài khoản) có Hồ sơ và Ngân sách, không cần đăng nhập", () => {
    const out = renderToStaticMarkup(createElement(OnDevice));
    expect(out).toContain('href="/ho-so"');
    expect(out).toContain('href="/ngan-sach"');
    expect(out).toContain("không cần đăng nhập");
  });
});

describe("Câu hỏi lại khi tư vấn (F6)", () => {
  it("hỏi ngân sách: có lựa chọn 'ngân sách tháng còn lại' khi đã đặt ngân sách; nút Tiếp tục tư vấn", async () => {
    const { Ask } = await import("@/components/check-app");
    const out = renderToStaticMarkup(
      createElement(Ask, { kind: "ngan_sach", question: "Bạn định chi khoảng bao nhiêu?", quickReplies: ["Dưới 400.000 đ", "400.000 đ – 800.000 đ", "Trên 800.000 đ"], remaining: 1_250_000, onAnswer: () => {}, onSkip: () => {} }),
    );
    expect(out).toContain("Dưới 1.250.000 đ (ngân sách tháng còn lại)");
    expect(out).toContain("Tiếp tục tư vấn");
    expect(out).toContain("Chưa nghĩ ra, chọn giúp mình");
    expect(out).not.toContain("Tên sản phẩm");
  });

  it("hỏi tên mẫu (lọc tên) giữ nguyên chữ cũ", async () => {
    const { Ask } = await import("@/components/check-app");
    const out = renderToStaticMarkup(createElement(Ask, { question: "Bạn muốn kiểm mẫu nào?", quickReplies: [], onAnswer: () => {}, onSkip: () => {} }));
    expect(out).toContain("Tiếp tục kiểm tra");
    expect(out).not.toContain("ngân sách tháng còn lại");
  });
});

describe("Trang hủy canh giá", () => {
  it("mở thiếu mã hủy: nói rõ cần mở lại link trong email, không hiện nút bấm không được", () => {
    const out = renderToStaticMarkup(createElement(CancelWatch, { token: "" }));
    expect(out).toContain("thiếu mã hủy");
    expect(out).not.toContain(">Hủy canh giá</button>");
    const ok = renderToStaticMarkup(createElement(CancelWatch, { token: "abc" }));
    expect(ok).toContain(">Hủy canh giá</button>");
  });
});
