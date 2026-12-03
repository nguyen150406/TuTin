import { describe, expect, it } from "vitest";
import { parseMeasure, profileBrief, profileSummary } from "./profile";

describe("parseMeasure (ô số đo trên trang Hồ sơ)", () => {
  it("số lẻ dấu phẩy hoặc chấm, có hay không có đơn vị", () => {
    expect(parseMeasure("24,5", "foot_cm")).toBe(24.5);
    expect(parseMeasure("24.5", "foot_cm")).toBe(24.5);
    expect(parseMeasure(" 24,5 cm ", "foot_cm")).toBe(24.5);
    expect(parseMeasure("65kg", "weight_kg")).toBe(65);
    expect(parseMeasure("65,5 kg", "weight_kg")).toBe(65.5);
    expect(parseMeasure("86cm", "chest_cm")).toBe(86);
    expect(parseMeasure("1995", "birth_year")).toBe(1995);
  });

  it("chiều cao viết kiểu Việt Nam: 1m70, 1m7, 1m65, 1,7 / 1.70 (mét) → cm", () => {
    expect(parseMeasure("1m70", "height_cm")).toBe(170);
    expect(parseMeasure("1m7", "height_cm")).toBe(170);
    expect(parseMeasure("1m65", "height_cm")).toBe(165);
    expect(parseMeasure("1m05", "height_cm")).toBe(105);
    expect(parseMeasure("1,7", "height_cm")).toBe(170);
    expect(parseMeasure("1.70 m", "height_cm")).toBe(170);
    expect(parseMeasure("165", "height_cm")).toBe(165);
    expect(parseMeasure("165cm", "height_cm")).toBe(165);
  });

  it("chữ, số âm, nhiều dấu → NaN (ô báo nhập lại)", () => {
    expect(parseMeasure("abc", "height_cm")).toBeNaN();
    expect(parseMeasure("-65", "weight_kg")).toBeNaN();
    expect(parseMeasure("1.2.3", "foot_cm")).toBeNaN();
    expect(parseMeasure("1m70", "weight_kg")).toBeNaN();
  });
});

describe("profileSummary", () => {
  it("số lẻ dùng dấu phẩy kiểu Việt Nam", () => {
    expect(profileSummary({ gender: "nu", height_cm: 160, weight_kg: 50.5, foot_cm: 24.5 })).toBe("nữ, cao 1m6, 50,5 kg, chân dài 24,5 cm");
  });
});

describe("profileBrief (dòng ngắn cho người dùng thấy TuTin dùng gì trong hồ sơ)", () => {
  const now = new Date("2026-12-03T00:00:00Z");
  it("giới tính · tuổi · chiều cao · có số đo · kiểu mặc · tối đa 2 sở thích; không liệt kê từng số đo", () => {
    expect(profileBrief({ gender: "nu", birth_year: 1992, height_cm: 158, weight_kg: 50, waist_cm: 68, fit: "rong", interests: ["Thể thao", "Làm đẹp", "Du lịch"] }, now)).toBe(
      "nữ · 34 tuổi · cao 1m58 · có số đo · thích mặc rộng · quan tâm thể thao, làm đẹp",
    );
    expect(profileBrief({ gender: "nam", height_cm: 170 }, now)).toBe("nam · cao 1m7");
    expect(profileBrief({ foot_cm: 24.5 }, now)).toBe("có số đo");
    expect(profileBrief({}, now)).toBe("");
  });
});
