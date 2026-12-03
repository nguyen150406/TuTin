import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Trang /ban-hang (bố cục Kênh người bán 03/12: menu dọc, trợ lý nổi góc phải). Khi chưa vào shop không có nút trợ lý nổi
// → không chừa khoảng trống lớn ở cuối trang; đã vào shop thì chừa chỗ để nút nổi không che nội dung / chân trang.

const app = readFileSync("components/ban-hang/seller-app.tsx", "utf8");

describe("/ban-hang: khoảng trống cuối trang", () => {
  it("chưa vào shop → main chỉ đệm nhỏ, chân trang không đệm", () => {
    expect(app).toMatch(/<main id="main" className=\{`[^`]*\$\{account \? "pb-24 xl:pb-6" : "pb-5"\}/);
    expect(app).toMatch(/<footer className=\{`[^`]*\$\{account \? "pb-20 xl:pb-0" : ""\}`\}>/);
  });

  it("chỉ dẫn ở shop trống gọi đúng chữ trên trang giới thiệu", () => {
    const center = readFileSync("components/ban-hang/center.tsx", "utf8");
    const quoted = center.match(/Đăng xuất rồi bấm “([^”]+)”/)?.[1];
    expect(quoted).toBeTruthy();
    expect(app).toContain(quoted!);
  });
});
