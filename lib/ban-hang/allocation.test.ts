import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { apportion, planAllocation, toMoves, type AllocRow } from "./allocation";
import type { Line, ShopData } from "./analytics";
import { findStockColumns, fillStockTemplate, StockFileError } from "./stock-file";

const now = new Date("2026-12-03T10:00:00+07:00");
const DAY = 86_400_000;

/** `perDay` món/ngày trên mỗi sàn trong 28 ngày qua. */
function shop(perDay: Partial<Record<Line["channel"], number>>, stock: number, extra: Partial<ShopData> = {}): ShopData {
  const lines: Line[] = [];
  for (const [ch, n] of Object.entries(perDay) as [Line["channel"], number][])
    for (let d = 0; d < 28; d++)
      if (n > 0)
        lines.push({ channel: ch, order_code: `${ch}${d}`, placed_at: new Date(now.getTime() - d * DAY - 3600_000), status: "hoan_thanh", sku: "A", product_name: "Áo", quantity: n, gross_vnd: 100_000 * n, commission_vnd: 0, payment_fee_vnd: 0, service_fee_vnd: 0, shipping_fee_vnd: 0 });
  return { now, fees: {}, lines, products: [{ sku: "A", name: "Áo", category: null, cost_vnd: 50_000, price_vnd: 100_000, stock }], ...extra };
}

describe("apportion / toMoves", () => {
  it("chia nguyên, đúng tổng, theo trọng số", () => {
    expect(apportion(10, [3, 1])).toEqual([8, 2]);
    expect(apportion(7, [0, 0, 0]).reduce((a, b) => a + b, 0)).toBe(7);
    expect(apportion(0, [1, 2])).toEqual([0, 0]);
  });
  it("ghép bên thừa với bên thiếu, phần chênh đi về / ra kho", () => {
    expect(toMoves(new Map([["tiktok", 40], ["shopee", 5]]), new Map([["tiktok", 15], ["shopee", 30]]))).toEqual([{ from: "tiktok", to: "shopee", qty: 25 }]);
    expect(toMoves(new Map([["shopee", 5]]), new Map([["shopee", 20]]))).toEqual([{ from: null, to: "shopee", qty: 15 }]);
    expect(toMoves(new Map([["shopee", 20]]), new Map([["shopee", 8]]))).toEqual([{ from: "shopee", to: null, qty: 12 }]);
  });
});

describe("planAllocation", () => {
  it("lần đầu: giữ 10% dự phòng, chia theo tốc độ bán để số ngày đủ bán bằng nhau", () => {
    const p = planAllocation(shop({ shopee: 3, tiktok: 1 }, 100), []);
    const it = p.items[0];
    expect(it.reserve).toBe(10);
    expect(it.change).toBe(true);
    const t = Object.fromEntries(it.channels.map((c) => [c.channel, c.target]));
    expect(t.shopee + t.tiktok).toBe(90);
    expect(t.shopee).toBeGreaterThan(t.tiktok * 2.5);
    expect(it.reason).toMatch(/Chia lần đầu/);
  });

  it("chuyển hạn mức từ sàn bán chậm sang sàn bán chạy đang sắp hết", () => {
    const setAt = new Date(now.getTime() - 2 * DAY);
    // Đặt 2 ngày trước: Shopee 12, TikTok 78. Shopee bán 3/ngày → còn ~6; TikTok bán 1/ngày → còn ~76.
    const rows: AllocRow[] = [
      { sku: "A", channel: "shopee", qty: 12, set_at: setAt },
      { sku: "A", channel: "tiktok", qty: 78, set_at: setAt },
    ];
    const p = planAllocation(shop({ shopee: 3, tiktok: 1 }, 92), rows);
    const it = p.items[0];
    expect(it.change).toBe(true);
    expect(it.moves[0]).toMatchObject({ from: "tiktok", to: "shopee" });
    const sh = it.channels.find((c) => c.channel === "shopee")!;
    expect(sh.current).toBeLessThan(10);
    expect(sh.target).toBeGreaterThan(50);
    expect(it.reason).toMatch(/Shopee bán 3 món\/ngày/);
    // Tổng mở bán không vượt tồn kho trừ dự phòng.
    expect(it.channels.reduce((t, c) => t + c.target, 0)).toBeLessThanOrEqual(it.stock - it.reserve);
  });

  it("lý do chia lại viết số thập phân kiểu Việt (0,8 món/ngày), không viết 0.8", () => {
    const setAt = new Date(now.getTime() - 2 * DAY);
    const rows: AllocRow[] = [
      { sku: "A", channel: "shopee", qty: 12, set_at: setAt },
      { sku: "A", channel: "tiktok", qty: 78, set_at: setAt },
    ];
    const s = shop({ shopee: 3, tiktok: 1 }, 92);
    // TikTok chỉ bán trong 14 ngày gần nhất → tốc độ 0,6 × 1 + 0,4 × 0,5 = 0,8 món/ngày.
    s.lines = s.lines.filter((l) => l.channel !== "tiktok" || now.getTime() - l.placed_at.getTime() < 14 * DAY);
    const it = planAllocation(s, rows).items[0];
    expect(it.reason).toMatch(/TikTok Shop bán 0,8 món\/ngày/);
    expect(it.reason).not.toMatch(/\d\.\d{1,2}(?!\d)/);
  });

  it("lệch ít thì không bắt người bán sửa số trên sàn", () => {
    const setAt = new Date(now.getTime() - 3600_000 / 2);
    const rows: AllocRow[] = [
      { sku: "A", channel: "shopee", qty: 67, set_at: setAt },
      { sku: "A", channel: "tiktok", qty: 23, set_at: setAt },
    ];
    const it = planAllocation(shop({ shopee: 3, tiktok: 1 }, 100), rows).items[0];
    expect(it.change).toBe(false);
    expect(it.moves).toEqual([]);
  });

  it("sàn nào cũng còn đủ bán trên 30 ngày → không bắt người bán sửa số dù lệch nhiều", () => {
    const setAt = new Date(now.getTime() - 3600_000 / 2);
    const rows: AllocRow[] = [
      { sku: "A", channel: "shopee", qty: 450, set_at: setAt },
      { sku: "A", channel: "tiktok", qty: 450, set_at: setAt },
    ];
    const it = planAllocation(shop({ shopee: 3, tiktok: 1 }, 1000), rows).items[0];
    expect(it.change).toBe(false);
    expect(it.reason).toMatch(/trên 30 ngày/);
  });

  it("khóa sàn / khóa sản phẩm: trợ lý không đụng tới", () => {
    const setAt = new Date(now.getTime() - 2 * DAY);
    const rows: AllocRow[] = [
      { sku: "A", channel: "shopee", qty: 12, set_at: setAt },
      { sku: "A", channel: "tiktok", qty: 78, set_at: setAt },
    ];
    const lockedCh = planAllocation(shop({ shopee: 3, tiktok: 1 }, 92), rows, { locked_channels: ["tiktok"] }).items[0];
    const tk = lockedCh.channels.find((c) => c.channel === "tiktok")!;
    expect(tk.locked).toBe(true);
    expect(tk.target).toBe(tk.current);
    expect(lockedCh.moves.every((m) => m.from !== "tiktok" && m.to !== "tiktok")).toBe(true);
    const lockedSku = planAllocation(shop({ shopee: 3, tiktok: 1 }, 92), rows, { locked_skus: ["A"] }).items[0];
    expect(lockedSku.change).toBe(false);
    expect(lockedSku.reason).toMatch(/khóa/);
  });

  it("bán ngoài sàn qua QR MoMo nhiều → giữ lại trong kho đủ 7 ngày bán", () => {
    const it = planAllocation(shop({ shopee: 2, momo: 2 }, 100), []).items[0];
    expect(it.reserve).toBe(14);
    expect(it.channels.map((c) => c.channel)).toEqual(["shopee"]);
  });

  it("kho ít hơn tổng đang mở bán → thu bớt về", () => {
    const setAt = new Date(now.getTime() - 3600_000 / 2);
    const rows: AllocRow[] = [
      { sku: "A", channel: "shopee", qty: 60, set_at: setAt },
      { sku: "A", channel: "tiktok", qty: 30, set_at: setAt },
    ];
    const it = planAllocation(shop({ shopee: 2, tiktok: 1 }, 40), rows).items[0];
    expect(it.change).toBe(true);
    expect(it.channels.reduce((t, c) => t + c.target, 0)).toBeLessThanOrEqual(36);
  });
});

function book(rows: unknown[][]) {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), "Template");
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

describe("điền số tồn vào file mẫu của sàn", () => {
  it("tìm đúng cột SKU người bán và cột tồn kho, bỏ qua mã của sàn và số lượng bán", () => {
    const wb = XLSX.read(book([["Hướng dẫn: không sửa dòng tiêu đề"], ["Mã sản phẩm sàn (SKU ID)", "Seller SKU", "Số lượng bán", "Số lượng tồn kho"], ["111", "A", 5, 3]]), { type: "buffer" });
    expect(findStockColumns(wb)).toEqual({ sheet: "Template", headerRow: 1, skuCol: 1, stockCol: 3 });
  });

  it("điền số mới, giữ nguyên dòng khác, báo SKU thiếu", () => {
    const r = fillStockTemplate(book([["SKU phân loại", "Tên", "Kho hàng"], ["A", "Áo", 3], ["Z", "Khác", 9]]), "mau.xlsx", new Map([["A", 42], ["B", 7]]));
    expect(r).toMatchObject({ updated: 1, unchanged: 0, missing_skus: ["B"], unknown_skus: ["Z"], stock_header: "Kho hàng" });
    const out = XLSX.utils.sheet_to_json<unknown[]>(XLSX.read(r.buffer, { type: "buffer" }).Sheets.Template, { header: 1 });
    expect(out[1]).toEqual(["A", "Áo", 42]);
    expect(out[2]).toEqual(["Z", "Khác", 9]);
  });

  it("file không có cột tồn kho → báo lỗi rõ ràng", () => {
    expect(() => fillStockTemplate(book([["SKU", "Tên"], ["A", "Áo"]]), "x.xlsx", new Map([["A", 1]]))).toThrow(StockFileError);
  });
});
