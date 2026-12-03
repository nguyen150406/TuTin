import { describe, expect, it } from "vitest";
import { dataUriBytes, fitSize, MAX_IMAGE_CHARS } from "./image";

describe("fitSize (F4: cạnh dài ≤ 1600 px)", () => {
  it("ảnh lớn thu nhỏ giữ tỉ lệ; ảnh nhỏ giữ nguyên", () => {
    expect(fitSize(4000, 3000)).toEqual({ width: 1600, height: 1200 });
    expect(fitSize(800, 600)).toEqual({ width: 800, height: 600 });
    expect(fitSize(1000, 3000)).toEqual({ width: 533, height: 1600 });
    expect(fitSize(1170, 2532)).toEqual({ width: 739, height: 1600 }); // ảnh chụp màn hình iPhone
  });
});

describe("dataUriBytes", () => {
  it("ước lượng số byte của ảnh từ chuỗi base64", () => {
    expect(dataUriBytes("data:image/jpeg;base64,AAAA")).toBe(3);
    expect(dataUriBytes(`data:image/jpeg;base64,${"A".repeat(4000)}`)).toBe(3000);
  });
  it("giới hạn gửi đi khớp giới hạn server (1.500.000 ký tự)", () => {
    expect(MAX_IMAGE_CHARS).toBeLessThanOrEqual(1_500_000);
  });
});
