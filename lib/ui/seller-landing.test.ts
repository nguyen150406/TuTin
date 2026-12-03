import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// Trang /ban-hang khi chưa đăng nhập (giới thiệu + khung vào shop) và khi đã vào shop (có thanh điều hướng dưới).

let current: { id: string; email: string; shop_name: string; is_demo: boolean } | null = null;
vi.mock("@/lib/ui/account", () => ({ useAccount: () => current, setAccount: vi.fn(), refreshAccount: vi.fn(), logoutAccount: vi.fn() }));
const { SellerApp } = await import("@/components/ban-hang/seller-app");

const tag = (html: string, name: string) => html.match(new RegExp(`<${name}[^>]*class="([^"]*)"`))?.[1] ?? "";

describe("/ban-hang: khoảng trống cuối trang", () => {
  it("chưa đăng nhập (không có thanh dưới) → không chừa chỗ cho thanh dưới, cuối trang không trống một khoảng lớn", () => {
    current = null;
    const html = renderToStaticMarkup(createElement(SellerApp));
    expect(html).toContain("Vào shop của bạn");
    expect(tag(html, "main")).not.toMatch(/\bpb-28\b/);
    expect(tag(html, "footer")).not.toMatch(/\bpb-20\b/);
  });

  it("đã vào shop → thanh điều hướng dưới không che chân trang", () => {
    current = { id: "6b0c3c1e-0000-4000-8000-000000000001", email: "dung-thu@mau.tutin", shop_name: "Minh Châu Home (shop mẫu)", is_demo: true };
    const html = renderToStaticMarkup(createElement(SellerApp));
    expect(html.match(/aria-label="Các mục quản lý"/g)).toHaveLength(2);
    expect(tag(html, "main")).toMatch(/\bpb-28\b/);
    expect(tag(html, "footer")).toMatch(/\bpb-20\b/);
  });

  it("chỉ dẫn ở shop trống gọi đúng tên nút \"Dùng thử với shop mẫu\"", () => {
    expect(readFileSync("components/auth-panel.tsx", "utf8")).toContain("Dùng thử với shop mẫu");
    expect(readFileSync("components/ban-hang/center.tsx", "utf8")).not.toContain("Dùng thử ngay với shop mẫu");
  });
});
