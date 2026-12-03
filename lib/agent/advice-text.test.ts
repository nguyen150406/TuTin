import { describe, expect, it } from "vitest";
import { isAdviceRequest, parseBudget } from "./advice-text";

// Câu người dùng thật gõ (QA 03/12): không dấu, "rưỡi", "tỷ", gõ kiểu tổ hợp (NFD) trên vài bàn phím.

describe("câu không dấu vẫn là câu tư vấn, đọc được ngân sách", () => {
  it.each([
    ["can mua tai nghe duoi 1 trieu", { min: 250_000, max: 1_000_000 }],
    ["tu van noi chien khong dau khoang 2 trieu", { around: 2_000_000 }],
    ["muon mua may loc khong khi tam 3tr", { around: 3_000_000 }],
    ["tim ao khoac nu toi da 500 nghin", { max: 500_000 }],
  ])("%s", (t, want) => {
    expect(isAdviceRequest(t)).toBe(true);
    expect(parseBudget(t)).toMatchObject(want);
  });

  it("'duoi 2 trieu' là mức tối đa (không phải 'khoảng')", () => {
    const b = parseBudget("duoi 2 trieu")!;
    expect(b.max).toBe(2_000_000);
    expect(b.around).toBeUndefined();
  });

  it("'iphone 11 cu' (máy cũ) không bị đọc thành 11 triệu", () => {
    expect(parseBudget("can mua iphone 11 cu")).toBeUndefined();
  });

  it("chữ gõ dạng tổ hợp (NFD) vẫn đọc được", () => {
    const nfd = "cần mua tai nghe dưới 1 triệu".normalize("NFD");
    expect(isAdviceRequest(nfd)).toBe(true);
    expect(parseBudget(nfd)).toMatchObject({ max: 1_000_000 });
  });
});
