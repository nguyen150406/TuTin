import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// Trang Hồ sơ, Ngân sách, Người thân, Tài khoản (chế độ mua) dùng chung khung menu trái (03/12).

let next = "/";
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(`next=${encodeURIComponent(next)}`),
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
}));

const { ProfilePage } = await import("@/components/personal/profile-page");
const { BudgetPage } = await import("@/components/personal/budget-page");
const { FamilyManager } = await import("@/components/family-manager");
const { AccountPage } = await import("@/components/account-page");

const NAV = `aria-label="Các mục của người mua"`;
const current = (h: string, href: string) => new RegExp(`<a[^>]*href="${href.replace(/[?/]/g, "\\$&")}"[^>]*aria-current="page"|<a[^>]*aria-current="page"[^>]*href="${href.replace(/[?/]/g, "\\$&")}"`).test(h);

describe("các trang người mua trong khung menu trái", () => {
  it("Hồ sơ: có menu, mục Hồ sơ đang mở", () => {
    const h = renderToStaticMarkup(createElement(ProfilePage, { family: false }));
    expect(h).toContain(NAV);
    expect(current(h, "/ho-so")).toBe(true);
  });

  it("Ngân sách: mục Ngân sách đang mở", () => {
    const h = renderToStaticMarkup(createElement(BudgetPage, { family: false }));
    expect(h).toContain(NAV);
    expect(current(h, "/ngan-sach")).toBe(true);
  });

  it("Người thân: mục Người thân đang mở khi máy chủ gửi được email", () => {
    const h = renderToStaticMarkup(createElement(FamilyManager, { enabled: true }));
    expect(h).toContain(NAV);
    expect(current(h, "/nguoi-than")).toBe(true);
  });

  it("Tài khoản từ bên mua: mục Đã kiểm đang mở; từ Kênh người bán thì không có menu người mua", () => {
    next = "/";
    const mua = renderToStaticMarkup(createElement(AccountPage, { family: false }));
    expect(mua).toContain(NAV);
    expect(current(mua, "/tai-khoan?next=/")).toBe(true);
    next = "/ban-hang";
    const ban = renderToStaticMarkup(createElement(AccountPage, { family: false }));
    expect(ban).not.toContain(NAV);
  });
});
