import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AdviceCard } from "@/components/advice-card";
import { ProfileInUseView } from "@/components/personal/profile-in-use";
import type { Profile } from "@/lib/personal/profile";
import type { AdviceResult } from "@/lib/schema/check";

// Cho người dùng thấy TuTin dùng gì trong hồ sơ khi tư vấn (03/12).

const AT = "2026-12-03T00:00:00.000Z";
const ME: Profile = { gender: "nu", height_cm: 158, weight_kg: 50, fit: "rong" };

const option = (name: string, category: "quan_ao" | "giay" | "khac"): AdviceResult["options"][number] => ({
  product: { name, platform: "tiki", category, url: `https://tiki.vn/${encodeURIComponent(name)}.html`, price: { vnd: 390_000 }, seller_name: "Tiki Trading" },
  verdict: "nen_mua",
  headline: "Đáng mua",
  reasons: [{ text: "Tiki Trading bán", source_ids: ["s1"] }],
  scam_signals: [],
  cheaper: [],
  sources: [{ id: "s1", title: "Tiki", url: "https://tiki.vn/x.html", kind: "san", fetched_at: AT }],
  confidence: "vua",
});
const advice: AdviceResult = {
  mode: "tu_van",
  partial: false,
  need_summary: "Áo khoác nữ dưới 500k",
  assumptions: [],
  options: [option("Áo khoác nữ chống nắng UV", "quan_ao"), option("Bình giữ nhiệt Lock&Lock 500ml", "khac")],
  sources: [],
};
const card = (profile?: Profile) => renderToStaticMarkup(createElement(AdviceCard, { advice, onCheck: () => {}, onNew: () => {}, profile }));
const count = (s: string, sub: string) => s.split(sub).length - 1;

describe("kết quả tư vấn nói rõ hồ sơ đã dùng", () => {
  it("ghi tóm tắt hồ sơ đã gửi kèm, và size gợi ý cho món quần áo (không cho món khác loại)", () => {
    const h = card(ME);
    expect(h).toContain("Đã chọn theo hồ sơ: nữ · cao 1m58 · có số đo · thích mặc rộng");
    expect(h).toContain("gửi kèm câu hỏi, không lưu");
    expect(count(h, "Size gợi ý cho bạn:")).toBe(1);
  });

  it("không gửi hồ sơ (công tắc tắt / chưa có) thì không có dòng hồ sơ, không có size", () => {
    const h = card(undefined);
    expect(h).not.toContain("Đã chọn theo hồ sơ");
    expect(h).not.toContain("Size gợi ý");
  });
});

describe("dòng trạng thái hồ sơ trên ô hỏi Tư vấn", () => {
  const view = (profile: Profile | undefined, on: boolean) => renderToStaticMarkup(createElement(ProfileInUseView, { profile, on, onEnable: () => {} }));

  it("đang dùng: tóm tắt + link Sửa tới /ho-so", () => {
    const h = view(ME, true);
    expect(h).toContain("Đang dùng hồ sơ:");
    expect(h).toContain("nữ · cao 1m58 · có số đo · thích mặc rộng");
    expect(h).toMatch(/<a[^>]*href="\/ho-so"[^>]*>[^<]*Sửa/);
  });

  it("chưa có hồ sơ: mời thêm", () => {
    for (const p of [undefined, {}]) {
      const h = view(p, true);
      expect(h).toContain("Chưa có hồ sơ");
      expect(h).toMatch(/<a[^>]*href="\/ho-so"[^>]*>[^<]*Thêm hồ sơ/);
    }
  });

  it("công tắc tắt: báo đang tắt và có nút Bật lại", () => {
    const h = view(ME, false);
    expect(h).toContain("Đang tắt dùng hồ sơ khi tư vấn");
    expect(h).toMatch(/<button[^>]*>[^<]*Bật lại/);
    expect(h).not.toContain("Đang dùng hồ sơ:");
  });
});
