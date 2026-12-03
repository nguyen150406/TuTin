import { describe, expect, it } from "vitest";
import { noAi, type AiProvider, type GenRequest } from "./ai/gemini";
import { bulkRows, generateListing } from "./listing";
import { checkListing } from "./listing-rules";
import { generateScript, normalizeScript } from "./video";

const fake = (json: unknown, seen?: GenRequest[]): AiProvider => ({
  configured: true,
  model: "f",
  async generate(req) {
    seen?.push(req);
    return { text: JSON.stringify(json), functionCalls: [], modelContent: { role: "model", parts: [] }, usage: { input: 1, output: 1 }, model: "f" };
  },
});

describe("kiểm nội dung niêm yết", () => {
  it("bắt hàng nhái, liên hệ ngoài sàn, chữa bệnh, từ tuyệt đối", () => {
    const r = checkListing({ title: "Kem trị mụn tốt nhất hàng F1 – inbox zalo 0912 345 678", description: "Chữa khỏi mụn sau 3 ngày" });
    const rules = r.issues.map((i) => i.rule);
    expect(r.blocking).toBe(true);
    for (const x of ["HANG_NHAI", "NGOAI_SAN", "CHUA_BENH", "TUYET_DOI"]) expect(rules).toContain(x);
    const ok = checkListing({ title: "Bình gốm men lam vẽ tay Bát Tràng cao 30cm cắm hoa", description: "**Giới thiệu**\n".padEnd(200, "x") });
    expect(ok.blocking).toBe(false);
    expect(ok.score).toBeGreaterThanOrEqual(90);
  });
});

describe("AI soạn niêm yết", () => {
  const draft = {
    recognized: true,
    product_type: "Bình gốm men lam",
    brand: null,
    category: "Nhà cửa > Trang trí",
    sku_suggestion: "gốm bình lam 30",
    short_description: "Bình gốm vẽ tay",
    highlights: ["Vẽ tay", "Men lam"],
    description: "**Giới thiệu**\nBình gốm.",
    attributes: [{ name: "Chiều cao", value: "30cm", source: "seller" }],
    usage_instructions: ["Rửa bằng nước ấm"],
    search_keywords: ["bình gốm", "bát tràng"],
    needs_confirmation: [],
    confidence: "high",
    channels: {
      shopee: { title: "Bình gốm men lam vẽ tay Bát Tràng 30cm cắm hoa trang trí", description: "**Giới thiệu**\nBình gốm men lam.", hashtags: [] },
      tiktok: { title: "Bình gốm men lam vẽ tay xinh xắn", description: "Đẹp lắm nha", hashtags: ["binhgom", "#decor nha"] },
    },
  };
  it("gửi ảnh cho model, chuẩn hóa SKU và hashtag, kiểm từng sàn", async () => {
    const seen: GenRequest[] = [];
    const r = await generateListing({ image: { mimeType: "image/jpeg", data: "x".repeat(200) }, hints: { name: "bình gốm", price_vnd: 350000 }, channels: ["shopee", "tiktok"] }, fake(draft, seen));
    expect(r.mode).toBe("ai");
    expect(seen[0].contents[0].parts[1].inlineData?.mimeType).toBe("image/jpeg");
    expect(r.draft.sku_suggestion).toBe("GOM-BINH-LAM-30");
    expect(r.draft.channels.tiktok!.hashtags).toEqual(["#binhgom", "#decornha"]);
    expect(Object.keys(r.checks).sort()).toEqual(["shopee", "tiktok"]);
    expect(r.draft.price_vnd).toBe(350000);
    const grid = bulkRows([{ sku: "GOM-01", price_vnd: 350000, stock: 5, draft: r.draft }], "tiktok");
    expect(grid[0]).toContain("Hashtag");
    expect(grid[1][1]).toBe("Bình gốm men lam vẽ tay xinh xắn");
    expect(bulkRows([{ sku: "GOM-01", price_vnd: 350000, stock: 5, draft: r.draft }], "shopee")[1][2]).not.toContain("**");
  });
  it("không có AI → bản nháp từ thông tin người bán, ghi rõ cần kiểm tra", async () => {
    const r = await generateListing({ image: null, hints: { name: "Bộ chén trà gốm 6 món" }, channels: ["shopee"] }, noAi);
    expect(r.mode).toBe("tu_dong");
    expect(r.draft.channels.shopee!.title).toBe("Bộ chén trà gốm 6 món");
    expect(r.draft.needs_confirmation[0]).toMatch(/chưa phân tích ảnh/);
  });
});

describe("kịch bản video", () => {
  const req = { product: { name: "Quạt mini để bàn", price_vnd: 159000, highlights: ["Sạc USB", "3 tốc độ"], description: "" }, request: "vui nhộn", duration: 15 as const, format: "9:16" as const, shop_name: "Minh Châu" };
  it("tổng thời lượng đúng yêu cầu, nhãn hợp lệ", () => {
    const s = normalizeScript({ title: "x", palette: "la", scenes: [{ kind: "mo_dau", headline: "Nóng quá?", sub: "", seconds: 9, motion: "spin" }, { kind: "x", headline: "Mát ngay", sub: "", seconds: 9, motion: "zoom_out" }, { kind: "keu_goi", headline: "Đặt ngay", sub: "", seconds: 9, motion: "pan_left" }], caption: "c", hashtags: ["quat mini"] }, req);
    expect(s.scenes.reduce((a, x) => a + x.seconds, 0)).toBeCloseTo(15, 5);
    expect(s.scenes[0].motion).toBe("zoom_in");
    expect(s.scenes[1].kind).toBe("diem_noi_bat");
    expect(s.palette).toBe("xanh_tin_cay");
    expect(s.hashtags).toEqual(["#quatmini"]);
  });
  it("AI dùng từ tuyệt đối → cảnh báo; không có AI → kịch bản mẫu có cảnh giá", async () => {
    const r = await generateScript(req, fake({ title: "t", palette: "cam_nang_dong", scenes: [{ kind: "mo_dau", headline: "Quạt tốt nhất", sub: "", seconds: 3, motion: "zoom_in" }, { kind: "diem_noi_bat", headline: "Sạc USB", sub: "", seconds: 6, motion: "pan_left" }, { kind: "keu_goi", headline: "Đặt ngay", sub: "", seconds: 6, motion: "zoom_out" }], caption: "Mát", hashtags: [] }));
    expect(r.mode).toBe("ai");
    expect(r.issues.map((i) => i.rule)).toContain("TUYET_DOI");
    const t = await generateScript(req, noAi);
    expect(t.mode).toBe("tu_dong");
    expect(t.script.scenes.some((s) => s.kind === "gia" && s.headline.includes("159.000"))).toBe(true);
    expect(t.script.scenes.reduce((a, x) => a + x.seconds, 0)).toBeCloseTo(15, 5);
  });
});
