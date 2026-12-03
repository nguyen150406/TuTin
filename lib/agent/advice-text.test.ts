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

describe("cách nói tiền kiểu Việt Nam", () => {
  it("'rưỡi' cộng nửa đơn vị", () => {
    expect(parseBudget("tầm 2 triệu rưỡi")).toMatchObject({ around: 2_500_000 });
    expect(parseBudget("dưới 1 triệu rưỡi")).toMatchObject({ max: 1_500_000 });
    expect(parseBudget("laptop 15 củ rưỡi")).toMatchObject({ around: 15_500_000 });
    expect(parseBudget("tam 2 trieu ruoi")).toMatchObject({ around: 2_500_000 });
  });

  it("'trăm' là trăm nghìn", () => {
    expect(parseBudget("khoảng 3 trăm")).toMatchObject({ around: 300_000 });
    expect(parseBudget("dưới 5 trăm rưỡi")).toMatchObject({ max: 550_000 });
  });

  it("'tỷ' được đọc (để báo ngân sách vô lý thay vì hỏi lại)", () => {
    expect(parseBudget("cần mua laptop dưới 1 tỷ")).toMatchObject({ max: 1_000_000_000 });
  });

  it("'10 tỷ lợi khuẩn' (tên men vi sinh) không phải ngân sách, vẫn là kiểm một món", () => {
    expect(parseBudget("Men vi sinh Bio-acimin 10 tỷ lợi khuẩn")).toBeUndefined();
    expect(isAdviceRequest("Men vi sinh Bio-acimin 10 tỷ lợi khuẩn")).toBe(false);
    expect(isAdviceRequest("Men vi sinh 2 tỷ CFU hộp 30 gói")).toBe(false);
  });

  it("'16,7 triệu màu', '1 tỷ màu' (thông số màn hình) không phải ngân sách", () => {
    expect(parseBudget("cần mua màn hình 16,7 triệu màu dưới 5 triệu")).toMatchObject({ max: 5_000_000 });
    expect(parseBudget("màn hình 1 tỷ màu khoảng 8 triệu")).toMatchObject({ around: 8_000_000 });
  });
});

describe("trả lời câu hỏi ngân sách: số trần cũng là tiền", () => {
  it.each([
    ["500000", 500_000],
    ["500.000", 500_000],
    ["300", 300_000],
    ["khoảng 300", 300_000],
    ["1500", 1_500_000],
  ])("%s → khoảng %d", (t, v) => {
    expect(parseBudget(t, { answer: true })).toMatchObject({ around: v });
  });

  it("dưới 400 → tối đa 400.000", () => {
    expect(parseBudget("dưới 400", { answer: true })).toMatchObject({ max: 400_000 });
  });

  it("từ 300 đến 500 → 300.000 – 500.000", () => {
    expect(parseBudget("từ 300 đến 500", { answer: true })).toMatchObject({ min: 300_000, max: 500_000 });
  });

  it("số nhỏ (4 người, 2 cái) không phải tiền", () => {
    expect(parseBudget("2", { answer: true })).toBeUndefined();
    expect(parseBudget("chưa biết", { answer: true })).toBeUndefined();
  });

  it("ngoài câu trả lời, số trần vẫn không tính là tiền", () => {
    expect(parseBudget("máy lọc cho phòng 300")).toBeUndefined();
  });
});
