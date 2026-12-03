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
});
