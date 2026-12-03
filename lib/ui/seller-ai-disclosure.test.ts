import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Mỗi chỗ ở Kênh người bán gửi nội dung cho Gemini phải nói rõ ngay tại chỗ là nội dung đó được gửi cho Google (spec mục 3),
// giống bên Người mua ("Ảnh được gửi cho Google Gemini để đọc…").

const src = (f: string) => readFileSync(`components/ban-hang/${f}`, "utf8");

describe("Kênh người bán: báo rõ nội dung gửi cho Google Gemini", () => {
  it.each([
    ["import.tsx", /tên cột và vài dòng đầu[^"<]*Google Gemini/],
    ["import.tsx", /số điện thoại, địa chỉ người mua được ẩn/],
    ["listing.tsx", /Ảnh và thông tin bạn nhập được gửi cho Google Gemini/],
    ["video.tsx", /được gửi cho Google Gemini để viết kịch bản/],
    ["reconcile.tsx", /được gửi cho Google Gemini/],
    ["assistant.tsx", /được gửi cho Google Gemini/],
  ])("%s", (f, re) => {
    expect(src(f)).toMatch(re);
  });
});
