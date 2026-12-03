import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Kênh người bán trên điện thoại 390px: bảng rộng phải cuộn trong khung của nó, không được kéo cả trang ra ngang.

const DIR = "components/ban-hang";
const files = readdirSync(DIR).filter((f) => f.endsWith(".tsx"));

describe("Kênh người bán ở màn hình 390px", () => {
  it("khung cuộn ngang nào cũng 'relative' để chữ ẩn (sr-only) trong bảng không làm trang rộng ra", () => {
    // sr-only là position:absolute; khung cuộn không định vị thì nó thoát ra ngoài, trang Kho rộng 932px, thanh dưới bị kéo dài.
    const bad: string[] = [];
    for (const f of files) {
      const src = readFileSync(`${DIR}/${f}`, "utf8");
      for (const m of src.matchAll(/className="([^"]*\boverflow-x-auto\b[^"]*)"/g)) if (!/\brelative\b/.test(m[1])) bad.push(`${f}: ${m[1]}`);
    }
    expect(bad).toEqual([]);
  });

  it("bảng rộng hơn màn hình có dòng nhắc vuốt ngang trong khung cuộn (cột cuối như \"Lãi thật\" không bị khuất mà không ai biết)", () => {
    const bad: string[] = [];
    for (const f of files) {
      const src = readFileSync(`${DIR}/${f}`, "utf8");
      for (const m of src.matchAll(/<table className="[^"]*\bmin-w-\[(\d+)px\]/g)) {
        const box = src.lastIndexOf("overflow-x-auto", m.index);
        if (box < 0 || !src.slice(box, m.index).includes("<ScrollHint")) bad.push(`${f}: bảng min-w-[${m[1]}px] ở vị trí ${m.index}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it("dòng nhắc chỉ hiện khi bảng thật sự tràn khung, nằm yên khi cuộn, không đọc cho trình đọc màn hình", () => {
    const ui = readFileSync(`${DIR}/ui.tsx`, "utf8");
    const hint = ui.slice(ui.indexOf("export function ScrollHint"));
    expect(hint).toMatch(/scrollWidth > \w+\.clientWidth/);
    expect(hint).toMatch(/ResizeObserver/);
    expect(hint).toMatch(/sticky left-0/);
    expect(hint).toMatch(/aria-hidden/);
  });

  it("bảng \"Lãi thật từng kênh\" không bị ép vào nửa khung trên máy tính (trước đây cột Lãi thật bị khuất cả ở 1440px)", () => {
    const src = readFileSync(`${DIR}/profit.tsx`, "utf8");
    const block = src.slice(src.lastIndexOf("grid", src.indexOf("Từ doanh thu xuống lãi thật")), src.indexOf("Lãi thật từng kênh"));
    expect(block).not.toMatch(/grid-cols-/);
  });
});
