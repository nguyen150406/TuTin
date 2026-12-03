import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Màn làm video: "Ảnh cảnh AI" bật sẵn và gửi một ảnh sản phẩm cho Gemini (video-engine.ts → /api/ban-hang/video/canh),
// nên dòng giải thích không được nói ảnh chỉ dùng trên máy (luật: giao diện phải ghi rõ phần nào gửi cho Google).
const src = readFileSync(join(__dirname, "..", "..", "components/ban-hang/video.tsx"), "utf8");

describe("dòng quyền riêng tư ở màn làm video", () => {
  it("không nói ảnh chỉ dùng trên máy", () => {
    expect(src).not.toMatch(/ảnh chỉ dùng trên máy bạn/);
  });
  it("ghi rõ bật Ảnh cảnh AI thì một ảnh sản phẩm được gửi cho Google Gemini", () => {
    expect(src).toMatch(/Ảnh cảnh AI[^"<]*một ảnh sản phẩm[^"<]*Google Gemini|Ảnh cảnh AI[^"<]*Google Gemini[^"<]*ảnh sản phẩm/);
  });
});
