import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ErrorView } from "@/components/check-app";

// Màn hình của chế độ tư vấn (QA 03/12).

describe("lỗi tư vấn không có lựa chọn", () => {
  it("hiện lý do máy chủ gửi (vd mức giá quá thấp), nút sửa câu hỏi – không nói 'link' hay 'ở đâu khác'", () => {
    const message = "Trên Tiki chưa có món hợp nhu cầu này ở mức tối đa 10.000 đ. Bạn thử nới ngân sách nhé.";
    const out = renderToStaticMarkup(
      createElement(ErrorView, { code: "khong_co_lua_chon", message, input: "cần mua tai nghe dưới 10k", isCase: false, onRetry: () => {}, onNew: () => {}, onPick: () => {} }),
    );
    expect(out).toContain("TuTin chưa tìm được món hợp nhu cầu này.");
    expect(out).toContain("tối đa 10.000 đ");
    expect(out).toContain("Sửa câu hỏi");
    expect(out).not.toContain("Nhập link khác");
    expect(out).not.toContain("ở đâu khác");
  });
});
