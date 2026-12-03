import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FamilyConsent } from "@/components/family-consent";

describe("trang người thân xác nhận lời mời", () => {
  it("link thiếu mã: nói rõ vì sao không bấm được, chỉ cách mở lại link trong email", () => {
    const html = renderToStaticMarkup(createElement(FamilyConsent, { token: "" }));
    expect(html).toContain("thiếu mã xác nhận");
  });
  it("link có mã: không hiện câu báo thiếu mã", () => {
    const html = renderToStaticMarkup(createElement(FamilyConsent, { token: "abc" }));
    expect(html).not.toContain("thiếu mã xác nhận");
  });
});
