import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AfterSalesForm, PaymentForm } from "@/components/protect-form";

describe("form chế độ bảo vệ", () => {
  it("nói rõ phần chữ (đã che) được gửi cho Google Gemini khi máy chủ chạy Gemini", () => {
    for (const Form of [PaymentForm, AfterSalesForm]) {
      expect(renderToStaticMarkup(createElement(Form, { onSubmit: () => {}, gemini: true }))).toContain("Google Gemini");
      const other = renderToStaticMarkup(createElement(Form, { onSubmit: () => {} }));
      expect(other).not.toContain("Google Gemini");
      expect(other).toContain("mô hình AI");
    }
  });
});
