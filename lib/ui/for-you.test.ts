import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ForYouView } from "@/components/personal/for-you";

const NOW = new Date("2026-12-15T03:00:00.000Z");
const CHECK = "6b0c3c1e-0000-4000-8000-000000000009";
const spent = { id: "a", name: "Nồi chiên", price_vnd: 750_000, at: "2026-12-02T03:00:00.000Z" };
const base = { name: "Tai nghe Redmi Buds 6 Play", price: 297_000, category: "khac", checkId: CHECK, now: NOW, budget: undefined, purchases: [spent], profile: undefined };
const html = (extra: Partial<Parameters<typeof ForYouView>[0]> = {}) => renderToStaticMarkup(createElement(ForYouView, { ...base, ...extra }));

describe("Thẻ Cho bạn trên kết quả kiểm", () => {
  it("có ngân sách: nói còn bao nhiêu trước và sau khi mua; có nút Tôi đã mua món này", () => {
    const out = html({ budget: { monthly: 2_000_000 } });
    expect(out).toContain("Cho bạn");
    expect(out).toContain("Tháng 12 còn 1.250.000 đ. Mua món này xong còn 953.000 đ.");
    expect(out).toContain("Tôi đã mua món này");
  });

  it("vượt ngân sách → câu cảnh báo", () => {
    expect(html({ budget: { monthly: 1_000_000 } })).toContain("Mua món này sẽ vượt ngân sách 47.000 đ.");
  });

  it("chưa đặt ngân sách → mời đặt (link /ngan-sach), vẫn ghi được khoản đã mua", () => {
    const out = html();
    expect(out).toContain('href="/ngan-sach"');
    expect(out).toContain("Đặt ngân sách tháng");
    expect(out).toContain("Tôi đã mua món này");
  });

  it("đã ghi lượt này → hiện Đã ghi + Bỏ ghi, không còn nút ghi", () => {
    const out = html({ budget: { monthly: 2_000_000 }, purchases: [spent, { id: "b", name: base.name, price_vnd: 297_000, at: "2026-12-15T02:00:00.000Z", check_id: CHECK }] });
    expect(out).toContain("Đã ghi vào chi tiêu tháng 12: 297.000 đ");
    expect(out).toContain("Bỏ ghi");
    expect(out).not.toContain("Tôi đã mua món này");
    // Khoản vừa ghi đã nằm trong chi tiêu: không trừ giá món thêm lần nữa.
    expect(out).toContain("Tháng 12 còn 953.000 đ.");
    expect(out).not.toContain("Mua món này");
    expect(out).not.toContain("656.000");
  });

  it("đã ghi mà làm vượt ngân sách → nói đã vượt bao nhiêu, không nói \"Mua món này sẽ vượt\"", () => {
    const out = html({ budget: { monthly: 1_000_000 }, purchases: [spent, { id: "b", name: base.name, price_vnd: 297_000, at: "2026-12-15T02:00:00.000Z", check_id: CHECK }] });
    expect(out).toContain("Tháng 12 đã vượt ngân sách 47.000 đ.");
    expect(out).not.toContain("Mua món này");
  });

  it("không biết giá món, ngân sách đã vượt → nói đã vượt, không ghi số âm", () => {
    const out = html({ price: undefined, budget: { monthly: 500_000 } });
    expect(out).toContain("Tháng 12 đã vượt ngân sách 250.000 đ.");
    expect(out).not.toContain("-250.000");
  });


  it("quần áo: có số đo → size gợi ý; chưa có → mời thêm số đo (link /ho-so); món khác → không nói size", () => {
    const shirt = { name: "Áo polo nam", category: "quan_ao" };
    expect(html({ ...shirt, profile: { gender: "nam", height_cm: 172, weight_kg: 66 } })).toContain("Size gợi ý cho bạn: L");
    const none = html(shirt);
    expect(none).toContain('href="/ho-so"');
    expect(none).toContain("Thêm số đo");
    expect(html()).not.toContain("Size gợi ý");
  });
});

describe("Nhãn ngân sách trên từng lựa chọn tư vấn", () => {
  it("vừa / chạm ngưỡng / vượt; chưa đặt ngân sách thì không hiện", async () => {
    const { BudgetChipView } = await import("@/components/personal/for-you");
    const chip = (monthly: number | undefined) => renderToStaticMarkup(createElement(BudgetChipView, { price: 297_000, budget: monthly ? { monthly } : undefined, purchases: [spent], now: NOW }));
    expect(chip(2_000_000)).toContain("Vừa ngân sách tháng");
    expect(chip(1_200_000)).toContain("Chạm ngưỡng nhắc (87%)");
    expect(chip(1_000_000)).toContain("Vượt ngân sách 47.000 đ");
    expect(chip(undefined)).toBe("");
  });
});
