import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Home } from "@/components/home";
import type { HomeSection } from "@/lib/ui/buyer-nav";

// Trang chủ người mua trong khung menu trái (03/12): mỗi mục một nội dung, không còn dải tiêu đề lớn và hàng tab.

const html = (section: HomeSection, family = false) => renderToStaticMarkup(createElement(Home, { section, onSubmit: () => {}, onCase: () => {}, family, imageInput: true }));

describe("Home theo mục", () => {
  it("Kiểm một món: ô nhập, Của bạn, Thử ngay; không còn hàng tab", () => {
    const h = html("kiem");
    expect(h).toContain(`id="check-input"`);
    expect(h).toContain("Của bạn");
    expect(h).toContain("Thử ngay");
    expect(h).not.toContain(`role="tablist"`);
    expect(h).not.toContain("khỏi lo ");
  });

  it("Tư vấn mua sắm: ô hỏi riêng, nút Tư vấn cho tôi, 3 câu mẫu; không có ví dụ link, không có nút ảnh", () => {
    const h = html("tu_van");
    expect(h).toContain(`placeholder="Ví dụ: cần mua tai nghe chạy bộ dưới 1 triệu"`);
    expect(h).toContain("Tư vấn cho tôi");
    for (const q of ["Cần mua tai nghe bluetooth dưới 1 triệu", "Cần mua áo khoác nữ dưới 500k", "Cần mua nồi chiên không dầu cho gia đình 4 người"]) expect(h).toContain(q);
    expect(h).not.toContain("Thử ngay");
    expect(h).not.toContain("Ảnh chụp");
  });

  it("Trước khi chuyển tiền: form tin nhắn và câu TuTin không chuyển tiền", () => {
    const h = html("chuyen_tien");
    expect(h).toContain("Tin nhắn hoặc yêu cầu chuyển tiền");
    expect(h).toContain("TuTin không chuyển tiền");
    expect(h).not.toContain(`id="check-input"`);
  });

  it("Đổi trả: form sau mua và câu bản nháp do bạn tự gửi", () => {
    const h = html("doi_tra");
    expect(h).toContain(`id="as-text"`);
    expect(h).toContain("Bản nháp do bạn tự đọc lại");
  });
});

describe("ô nhập ghi rõ nội dung gửi cho ai (luật: giao diện nói phần nào gửi cho Google)", () => {
  const at = (section: HomeSection, gemini: boolean) => renderToStaticMarkup(createElement(Home, { section, onSubmit: () => {}, onCase: () => {}, imageInput: gemini }));

  it("Kiểm một món: link hoặc tên món gửi cho Google Gemini khi máy chủ chạy Gemini", () => {
    expect(at("kiem", true)).toContain("Link hoặc tên món được gửi cho Google Gemini để phân tích");
    expect(at("kiem", false)).toContain("Link hoặc tên món được gửi cho mô hình AI để phân tích");
  });

  it("Tư vấn: câu hỏi (kèm hồ sơ khi đang dùng) gửi cho Google Gemini", () => {
    expect(at("tu_van", true)).toContain("Câu hỏi của bạn (kèm hồ sơ khi đang dùng) được gửi cho Google Gemini để chọn món");
    expect(at("tu_van", false)).toContain("được gửi cho mô hình AI để chọn món");
  });
});
