import { describe, expect, it } from "vitest";
import { TEXT_SIZE_BOOT, TEXT_SIZE_KEY } from "./text-size-boot";

// Đoạn script chạy trong <head> trước khi vẽ trang: đã bật Chữ lớn thì trang hiện 125% ngay, không nhảy cỡ chữ
// sau khi React nạp xong.
const run = (storage: { getItem: (k: string) => string | null }) => {
  const document = { documentElement: { style: { fontSize: "" } } };
  new Function("document", "localStorage", TEXT_SIZE_BOOT)(document, storage);
  return document.documentElement.style.fontSize;
};

describe("Chữ lớn đặt trước khi vẽ trang", () => {
  it("đã bật → 125%; chưa bật → giữ nguyên", () => {
    expect(run({ getItem: (k) => (k === TEXT_SIZE_KEY ? "1" : null) })).toBe("125%");
    expect(run({ getItem: () => "0" })).toBe("");
    expect(run({ getItem: () => null })).toBe("");
  });

  it("trình duyệt chặn lưu trữ → không ném lỗi", () => {
    expect(
      run({
        getItem: () => {
          throw new Error("SecurityError");
        },
      }),
    ).toBe("");
  });

  it("layout gốc chèn script này vào <head> và cho phép <html> lệch thuộc tính style", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync(new URL("../../app/layout.tsx", import.meta.url), "utf8");
    expect(src).toContain("TEXT_SIZE_BOOT");
    expect(src).toMatch(/<html[^>]*suppressHydrationWarning/);
  });
});
