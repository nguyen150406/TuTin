import { describe, expect, it } from "vitest";
import type { ShopData } from "../analytics";
import type { Channel, OrderStatus } from "../channels";
import { DEMO_FEES, DEMO_PRODUCTS, generateDemoOrders } from "../demo";
import { pickIntent, runSellerAgent } from "./agent";
import { AiError, KeyPoolProvider, noAi, type AiProvider, type GenRequest, type GenResult } from "./gemini";

const now = new Date("2026-12-03T10:00:00+07:00");
const data: ShopData = {
  now,
  fees: DEMO_FEES,
  products: DEMO_PRODUCTS.map((p) => ({ sku: p.sku, name: p.name, category: p.category, cost_vnd: p.cost, price_vnd: p.price, stock: p.stock })),
  lines: generateDemoOrders(now).map((l) => ({ ...l, channel: l.channel as Channel, status: l.status as OrderStatus, placed_at: l.placed_at as Date, sku: l.sku!, product_name: l.product_name!, quantity: l.quantity!, gross_vnd: Number(l.gross_vnd), commission_vnd: l.commission_vnd ?? null, payment_fee_vnd: l.payment_fee_vnd ?? null, service_fee_vnd: l.service_fee_vnd ?? null, shipping_fee_vnd: l.shipping_fee_vnd ?? null })),
};
const res = (over: Partial<GenResult>): GenResult => ({ text: "", functionCalls: [], modelContent: { role: "model", parts: [] }, usage: { input: 10, output: 5 }, model: "fake", ...over });

/** Gemini giả: lần 1 gọi công cụ dự báo nhập hàng, lần 2 trả lời dựa trên kết quả công cụ nhận được. */
function scripted(): AiProvider & { seen: GenRequest[] } {
  const seen: GenRequest[] = [];
  return {
    configured: true,
    model: "fake",
    seen,
    async generate(req) {
      seen.push(structuredClone(req));
      if (seen.length === 1) return res({ functionCalls: [{ name: "du_bao_nhap_hang", args: { horizon_days: 30 } }], modelContent: { role: "model", parts: [{ functionCall: { name: "du_bao_nhap_hang", args: { horizon_days: 30 } } }] } });
      const fr = req.contents.at(-1)!.parts[0].functionResponse!.response as { result: { items: { name: string; reorder_qty: number }[] } };
      const top = fr.result.items[0];
      return res({ text: `Cần nhập gấp **${top.name}**: ${top.reorder_qty} cái.` });
    },
  };
}

describe("trợ lý AI người bán", () => {
  it("gọi công cụ rồi trả lời bằng đúng số liệu công cụ trả về", async () => {
    const ai = scripted();
    const r = await runSellerAgent({ message: "Cần nhập gì?", history: [], shopName: "Shop mẫu", data }, ai);
    expect(r.mode).toBe("ai");
    expect(r.rounds).toBe(2);
    expect(r.used[0]).toMatch(/Dự báo nhập hàng 30 ngày/);
    expect(r.text).toMatch(/Sạc dự phòng 20\.000mAh/); // hết hàng → đứng đầu danh sách
    expect(r.cards[0].type).toBe("kho");
    expect(ai.seen[0].tools!.map((t) => t.name)).toContain("chan_doan_doanh_thu");
    expect(ai.seen[0].system).toContain("Shop mẫu");
  });

  it("công cụ không tồn tại / tham số sai → báo lỗi cho model, không sập", async () => {
    let n = 0;
    const ai: AiProvider = {
      configured: true,
      model: "fake",
      async generate(req) {
        n++;
        if (n === 1) return res({ functionCalls: [{ name: "xoa_du_lieu", args: {} }, { name: "tong_quan_shop", args: { days: 5000 } }] });
        const errs = req.contents.at(-1)!.parts.map((p) => (p.functionResponse!.response as { error?: string }).error);
        return res({ text: errs.every(Boolean) ? "đã nhận lỗi" : "sai" });
      },
    };
    const r = await runSellerAgent({ message: "x", history: [], shopName: "S", data }, ai);
    expect(r.text).toBe("đã nhận lỗi");
    expect(r.used).toHaveLength(0);
  });

  it("Gemini hết hạn mức → chế độ tự động trả lời từ cùng số liệu", async () => {
    const quota: AiProvider = {
      configured: true,
      model: "fake",
      async generate() {
        throw new AiError("het_han_muc", "hết hạn mức", { retryable: true });
      },
    };
    const r = await runSellerAgent({ message: "Sắp hết hàng món nào?", history: [], shopName: "S", data }, quota);
    expect(r.mode).toBe("tu_dong");
    expect(r.fallback_reason).toBe("het_han_muc");
    expect(r.text).toMatch(/cần nhập/);
    const none = await runSellerAgent({ message: "Sàn nào thu phí cao?", history: [], shopName: "S", data }, noAi);
    expect(none.text).toMatch(/Phí sàn/);
  });

  it("chế độ tự động viết số thập phân kiểu Việt (14,9%, 3,69/ngày), không viết 14.9%", async () => {
    for (const message of ["Sắp hết hàng món nào?", "Sàn nào thu phí cao?", "Vì sao doanh thu giảm?", "Món nào bán chạy?", "Tình hình shop thế nào?"]) {
      const r = await runSellerAgent({ message, history: [], shopName: "S", data }, noAi);
      expect(r.mode).toBe("tu_dong");
      expect(r.text.split("\n").filter((l) => /\d\.\d{1,2}(?!\d)/.test(l))).toEqual([]);
    }
  });

  it("chọn công cụ theo từ khóa khi không có AI", () => {
    expect(pickIntent("tuần sau nhập thêm gì")).toBe("du_bao_nhap_hang");
    expect(pickIntent("Vì sao doanh thu giảm")).toBe("chan_doan_doanh_thu");
    expect(pickIntent("hoa hồng tiktok bao nhiêu")).toBe("phi_va_hoa_hong");
    expect(pickIntent("món nào bán chạy")).toBe("hieu_qua_san_pham");
    expect(pickIntent("tình hình shop")).toBe("tong_quan_shop");
  });

  it("nhóm khóa: khóa hết hạn mức tạm nghỉ, chuyển ngay sang khóa kế tiếp", async () => {
    const calls: string[] = [];
    const pool = new KeyPoolProvider(["k1", "k2"], "m", (key) => ({
      configured: true,
      model: "m",
      async generate() {
        calls.push(key);
        if (key === "k1") throw new AiError("het_han_muc", "429", { retryable: true });
        return res({ text: "ok" });
      },
    }));
    expect((await pool.generate({ system: "", contents: [] })).text).toBe("ok");
    expect((await pool.generate({ system: "", contents: [] })).text).toBe("ok");
    expect(calls).toEqual(["k1", "k2", "k2"]); // k1 đang nghỉ nên lần 2 đi thẳng k2
  });
});
