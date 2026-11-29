import { describe, expect, it } from "vitest";
import { shareToQuery } from "./share";

describe("shareToQuery (SAA-43)", () => {
  it("Shopee: link nằm trong text, title là tên app (đã có trong text → bỏ)", () => {
    expect(shareToQuery({ title: "Shopee", text: "Xem Tai nghe Redmi Buds 6 Play giá ₫299.000 tại Shopee! https://s.shopee.vn/abc", url: "" })).toBe(
      "Xem Tai nghe Redmi Buds 6 Play giá ₫299.000 tại Shopee! https://s.shopee.vn/abc",
    );
  });
  it("trình duyệt: title + url, bỏ phần trùng", () => {
    expect(shareToQuery({ title: "Nồi chiên Philips", text: "https://tiki.vn/x-p1.html", url: "https://tiki.vn/x-p1.html" })).toBe("Nồi chiên Philips https://tiki.vn/x-p1.html");
    expect(shareToQuery({ title: "A", text: "A và link https://lazada.vn/x" })).toBe("A và link https://lazada.vn/x");
  });
  it("trống → chuỗi rỗng", () => {
    expect(shareToQuery({})).toBe("");
  });
});
