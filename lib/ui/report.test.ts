import { describe, expect, it } from "vitest";
import type { CheckResult } from "@/lib/schema/check";
import { reportDraft, reportTargets, shouldOfferReport } from "./report";

const base: CheckResult = {
  mode: "tham_dinh",
  partial: false,
  product: { name: "Viên uống chữa khỏi tiểu đường", platform: "shopee", category: "khac", url: "https://shopee.vn/x-i.1.2", price: { vnd: 590000 }, seller_name: "Shop Thảo Dược" },
  verdict: "dung_mua",
  headline: "Hứa chữa khỏi bệnh",
  reasons: [],
  scam_signals: [{ code: "hua_chua_benh", severity: "nang", evidence: "Tên món ghi \"chữa khỏi tiểu đường\"", source_ids: ["s1"] }],
  cheaper: [],
  alternatives: [],
  sources: [{ id: "s1", title: "Shopee", url: "https://shopee.vn/x-i.1.2", kind: "san", fetched_at: "2026-11-30T03:05:00.000Z" }],
  confidence: "cao",
};

describe("reportDraft (SAA-38)", () => {
  it("có tên, link, người bán, dấu hiệu kèm nguồn, giờ kiểm (giờ VN) và link kết quả", () => {
    const t = reportDraft(base, "https://tutin.onrender.com/r/abc");
    expect(t).toContain("trên Shopee");
    expect(t).toContain("Link: https://shopee.vn/x-i.1.2");
    expect(t).toContain("Người bán: Shop Thảo Dược");
    expect(t).toContain("Giá đang bán: 590.000 đ");
    expect(t).toContain("- Tên món ghi \"chữa khỏi tiểu đường\" (mức nặng; nguồn: https://shopee.vn/x-i.1.2)");
    expect(t).toContain("10:05");
    expect(t).toContain("https://tutin.onrender.com/r/abc");
  });
  it("dấu hiệu lấy từ ảnh chụp màn hình (F4): ghi 'ảnh chụp màn hình', không in url nội bộ", () => {
    const shot = { ...base, scam_signals: [{ code: "chuyen_khoan_ngoai_san" as const, severity: "nang" as const, evidence: "Đòi chuyển khoản trước", source_ids: ["s2"] }], sources: [...base.sources, { id: "s2", title: "Ảnh bạn gửi", url: "tutin:anh-chup", kind: "anh_chup" as const, fetched_at: "2026-11-30T03:05:00.000Z" }] };
    const t = reportDraft(shot);
    expect(t).toContain("- Đòi chuyển khoản trước (mức nặng; nguồn: ảnh chụp màn hình)");
    expect(t).not.toContain("tutin:");
  });
  it("chỉ mời báo cáo khi Đừng mua hoặc có dấu hiệu nặng", () => {
    expect(shouldOfferReport(base)).toBe(true);
    expect(shouldOfferReport({ ...base, verdict: "can_nhac", scam_signals: [{ ...base.scam_signals[0], severity: "vua" }] })).toBe(false);
    expect(shouldOfferReport({ ...base, scam_signals: [] })).toBe(false);
  });
  it("nơi gửi: sàn → trong app; trang riêng → chongluadao + tinnhiemmang", () => {
    expect(reportTargets("shopee")[0].href).toBeUndefined();
    expect(reportTargets("khac").map((x) => x.href)).toEqual(["https://chongluadao.vn/report", "https://tinnhiemmang.vn/website-lua-dao"]);
  });
});
