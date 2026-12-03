import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AppHeader } from "@/components/app-header";

const html = (mode: "mua" | "ban", tone: "dark" | "light" = "dark") => renderToStaticMarkup(createElement(AppHeader, { mode, tone }));

describe("AppHeader (đầu trang chung hai chế độ)", () => {
  it("có công tắc Người mua | Người bán, đánh dấu đúng bên đang xem", () => {
    const ban = html("ban");
    expect(ban).toMatch(/<a[^>]*aria-current="page"[^>]*href="\/ban-hang"|<a[^>]*href="\/ban-hang"[^>]*aria-current="page"/);
    expect(ban).toContain("Người mua");
    const mua = html("mua", "light");
    expect(mua).toMatch(/<a[^>]*aria-current="page"[^>]*href="\/"|<a[^>]*href="\/"[^>]*aria-current="page"/);
  });

  it("cả hai bên đều có nút Chữ lớn và nút tài khoản dẫn tới /tai-khoan (quay lại đúng bên)", () => {
    for (const mode of ["mua", "ban"] as const) {
      const h = html(mode);
      expect(h).toContain("Chữ lớn");
      expect(h).toContain(`/tai-khoan?next=${encodeURIComponent(mode === "ban" ? "/ban-hang" : "/")}`);
      expect(h).toContain("Đăng nhập");
    }
  });

  it("giữ nguyên cỡ khi bật Chữ lớn (khoảng cách, cỡ chữ theo px) để không nhảy thành 3 hàng trên điện thoại", () => {
    const h = html("mua", "light");
    expect(h).toMatch(/<header[^>]*\[--spacing:4px\][^>]*\[--text-base:16px\]/);
    expect(h).not.toContain("text-[1.5rem]");
    expect(h).not.toContain("max-w-[10rem]");
  });
});
