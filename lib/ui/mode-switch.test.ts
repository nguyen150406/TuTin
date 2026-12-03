import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ModeSwitch } from "@/components/mode-switch";

// Công tắc hai chế độ dùng chung cho trang người mua (/) và kênh người bán (/ban-hang).
const html = (mode: "mua" | "ban", light = false) => renderToStaticMarkup(createElement(ModeSwitch, { mode, light }));
const link = (h: string, label: string) => h.match(new RegExp(`<a[^>]*>${label}</a>`))?.[0] ?? "";

describe("ModeSwitch", () => {
  it("chế độ người mua: 'Người mua' đang chọn, 'Người bán' dẫn sang /ban-hang", () => {
    const h = html("mua");
    expect(h).toContain('<nav aria-label="Chọn chế độ"');
    expect(link(h, "Người mua")).toMatch(/href="\/"/);
    expect(link(h, "Người mua")).toContain('aria-current="page"');
    expect(link(h, "Người bán")).toMatch(/href="\/ban-hang"/);
    expect(link(h, "Người bán")).not.toContain("aria-current");
  });

  it("chế độ người bán: ngược lại", () => {
    const h = html("ban", true);
    expect(link(h, "Người bán")).toContain('aria-current="page"');
    expect(link(h, "Người mua")).not.toContain("aria-current");
    expect(link(h, "Người mua")).toMatch(/href="\/"/);
  });

  it("vùng chạm mỗi bên ≥ 48px (min-h-12)", () => {
    for (const label of ["Người mua", "Người bán"]) expect(link(html("mua"), label)).toContain("min-h-12");
  });
});
