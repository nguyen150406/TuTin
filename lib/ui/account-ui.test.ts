import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CheckedList } from "@/components/account-page";
import { AuthPanel } from "@/components/auth-panel";

describe("AuthPanel (đăng nhập dùng chung)", () => {
  it("có email + mật khẩu; 'Dùng thử với shop mẫu' chỉ hiện khi đến từ Kênh người bán", () => {
    const buyer = renderToStaticMarkup(createElement(AuthPanel, {}));
    expect(buyer).toContain("Email");
    expect(buyer).toContain("Mật khẩu");
    expect(buyer).not.toContain("Dùng thử với shop mẫu");
    expect(renderToStaticMarkup(createElement(AuthPanel, { showDemo: true }))).toContain("Dùng thử với shop mẫu");
  });
});

describe("CheckedList (món đã kiểm)", () => {
  it("mỗi món dẫn tới /r/[id], có nhãn kết luận; rỗng thì có lời giải thích", () => {
    const id = "6b0c3c1e-0000-4000-8000-000000000001";
    const out = renderToStaticMarkup(createElement(CheckedList, { items: [{ id, name: "Redmi Buds 6 Play", verdict: "dung_mua", mode: "tham_dinh", created_at: "2026-12-03T03:00:00.000Z" }] }));
    expect(out).toContain(`href="/r/${id}"`);
    expect(out).toContain("Redmi Buds 6 Play");
    expect(out).toContain("Đừng mua");
    expect(renderToStaticMarkup(createElement(CheckedList, { items: [] }))).toContain("Chưa có món nào");
  });
});
