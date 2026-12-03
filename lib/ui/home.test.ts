import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Home } from "@/components/home";

const html = (family: boolean) => renderToStaticMarkup(createElement(Home, { onSubmit: () => {}, onCase: () => {}, family }));

describe("Home (bên mua, khung chung)", () => {
  it("ba việc là tab gắn ở đầu thẻ nhập, không còn thanh viên thuốc thứ hai trên dải xanh", () => {
    const out = html(false);
    expect(out.match(/role="tablist"/g)).toHaveLength(1);
    // Tab nằm trong thẻ nhập trắng (cùng khối với ô nhập), không nằm trong cột tiêu đề.
    const card = out.slice(out.indexOf('data-slot="the-nhap"'));
    expect(card).toContain('role="tablist"');
    expect(card.indexOf('role="tablist"')).toBeLessThan(card.indexOf("Kiểm tra"));
  });

  it("thẻ Người thân chỉ hiện khi máy chủ gửi được email (tránh lối cụt)", () => {
    expect(html(false)).not.toContain('href="/nguoi-than"');
    expect(html(true)).toContain('href="/nguoi-than"');
  });
});
