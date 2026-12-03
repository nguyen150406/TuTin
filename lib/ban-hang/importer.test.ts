import { PGlite } from "@electric-sql/pglite";
import { count, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import type { Db } from "@/lib/db";
import * as schema from "@/lib/db/schema";
import type { AiProvider } from "./ai/gemini";
import { noAi } from "./ai/gemini";
import { inventoryForecast, loadShopData, overview } from "./analytics";
import { register } from "./auth";
import { analyzeFile, commitImport, deleteImport, heuristicMapping, normStatus, parseDate, parseMoney, type RawFile } from "./importer";

// File đơn hàng "khó" giống file thật: 2 dòng tóm tắt trên tiêu đề, tiền kiểu 1.234.000đ, trạng thái đủ kiểu, dòng tổng cuối.
const ORDERS_CSV = [
  "Báo cáo đơn hàng,,,,,,,",
  "Từ 01/11/2026 đến 30/11/2026,,,,,,,",
  "Mã đơn hàng,Ngày đặt hàng,Trạng Thái Đơn Hàng,SKU phân loại hàng,Tên sản phẩm,Số lượng,Giá ưu đãi,Tổng giá bán (sản phẩm)",
  '2611010001,01/11/2026 09:15,Hoàn thành,GOM-01,Bình gốm men lam,1,"350.000đ","350.000đ"',
  '2611010002,01/11/2026 10:02,Đã hủy,GOM-02,Bộ chén trà 6 món,2,"180.000","360.000"',
  '2611020003,02/11/2026 20:40,Đang giao,GOM-01,Bình gốm men lam,1,"350.000","350.000"',
  '2611020003,02/11/2026 20:40,Đang giao,GOM-03,Đĩa gốm vẽ tay,3,"95.000","285.000"',
  '2611030004,03/11/2026 08:00,Trả hàng/Hoàn tiền,GOM-02,Bộ chén trà 6 món,1,"180.000","180.000"',
  "Tổng cộng,,,,,8,,1.525.000",
].join("\n");

const csv = (content: string, name = "don-hang.csv"): RawFile => ({ name, content, encoding: "text" });
let db: Db;
let accountId: string;
beforeAll(async () => {
  const d = drizzle(new PGlite(), { schema });
  await migrate(d, { migrationsFolder: "./drizzle" });
  db = d as unknown as Db;
  accountId = (await register(db, { email: "gom@vi-du.vn", password: "matkhau123", shop_name: "Nhà Gốm" })).id;
}, 30_000);

describe("chuẩn hóa giá trị", () => {
  it("tiền, ngày giờ VN, trạng thái", () => {
    expect(parseMoney("1.234.000đ")).toBe(1234000);
    expect(parseMoney("₫89.000")).toBe(89000);
    expect(parseMoney("(12.000)")).toBe(-12000);
    expect(parseMoney("1,234,000.00")).toBe(1234000);
    expect(parseDate("01/11/2026 09:15")!.toISOString()).toBe("2026-11-01T02:15:00.000Z");
    expect(parseDate("2026-11-05")!.toISOString()).toBe("2026-11-04T17:00:00.000Z");
    expect(normStatus("Trả hàng/Hoàn tiền")).toBe("tra_hang");
    expect(normStatus("Đã hủy")).toBe("huy");
    expect(normStatus("COMPLETED")).toBe("hoan_thanh");
    expect(normStatus("Đang giao")).toBe("dang_xu_ly");
  });
  it("luật từ khóa ánh xạ cột tiếng Việt / tiếng Anh", () => {
    expect(heuristicMapping("don_hang", ["Order ID", "Created Time", "Order Status", "Seller SKU", "Product Name", "Quantity", "Order Amount"])).toMatchObject({ order_code: "Order ID", placed_at: "Created Time", status: "Order Status", sku: "Seller SKU", quantity: "Quantity", gross: "Order Amount" });
    expect(heuristicMapping("san_pham", ["Mã SKU", "Tên sản phẩm", "Giá vốn", "Giá bán", "Tồn kho"])).toMatchObject({ cost: "Giá vốn", price: "Giá bán", stock: "Tồn kho" });
  });
});

describe("đọc file đơn hàng", () => {
  it("tìm đúng dòng tiêu đề, bỏ dòng tổng, ánh xạ không cần AI", async () => {
    const p = await analyzeFile("don_hang", csv(ORDERS_CSV), noAi);
    expect(p.header_row).toBe(3);
    expect(p.total_rows).toBe(5);
    expect(p.mapping_source).toBe("luat");
    expect(p.mapping).toMatchObject({ order_code: "Mã đơn hàng", placed_at: "Ngày đặt hàng", gross: "Tổng giá bán (sản phẩm)", unit_price: "Giá ưu đãi" });
    expect(p.quality).toBe(1);
    expect(p.sample[0]).toMatchObject({ order_code: "2611010001", gross: 350000, status: "hoan_thanh", quantity: 1 });
  });

  it("chỉ bỏ dòng tổng thật; sản phẩm tên \"Công tắc…\", \"Cổng…\", \"Tổng đài…\" không bị bỏ mất", async () => {
    const products = [
      "Tên sản phẩm,SKU,Giá vốn,Giá bán,Tồn kho",
      "Công tắc thông minh wifi,CT-01,120.000,219.000,40",
      "Cổng chuyển USB-C 7 in 1,UC-01,150.000,299.000,25",
      "Tổng đài điện thoại mini,TD-01,300.000,590.000,5",
      "Total Care bàn chải,TC-01,20.000,45.000,100",
      "Tổng cộng,,590.000,,170",
      "Tổng: 4 sản phẩm,,,,",
      "Total,,,,170",
    ].join("\n");
    const p = await analyzeFile("san_pham", csv(products, "san-pham.csv"), noAi);
    expect(p.total_rows).toBe(4);
    expect(p.sample.map((r) => r.sku)).toEqual(["CT-01", "UC-01", "TD-01", "TC-01"]);
  });

  it("gửi Gemini để nhận diện cột: ẩn tên, số điện thoại, địa chỉ người mua; giữ tiêu đề và số tiền", async () => {
    let sent = "";
    const spy: AiProvider = {
      configured: true,
      model: "f",
      generate: async (req) => {
        sent = JSON.stringify(req.contents);
        throw new SyntaxError("không cần trả lời");
      },
    };
    const file = [
      "Mã đơn hàng,Ngày đặt hàng,Trạng Thái Đơn Hàng,SKU phân loại hàng,Số lượng,Tổng giá bán (sản phẩm),Tên Người nhận,Số điện thoại,Địa chỉ nhận hàng,Người Mua,Ghi chú từ người mua,Phí vận chuyển mà người mua trả",
      '2611010001,01/11/2026 09:15,Hoàn thành,GOM-01,1,"350.000",Nguyễn Thị Hoa,0912345678,"12 Lý Thường Kiệt, Hà Nội",hoa.nguyen88,Gọi trước khi giao,"30.000"',
    ].join("\n");
    const p = await analyzeFile("don_hang", csv(file), spy);
    expect(p.mapping_source).toBe("luat");
    for (const secret of ["Nguyễn Thị Hoa", "0912345678", "Lý Thường Kiệt", "hoa.nguyen88", "Gọi trước"]) expect(sent).not.toContain(secret);
    for (const kept of ["Tên Người nhận", "Số điện thoại", "350.000", "30.000", "GOM-01", "2611010001"]) expect(sent).toContain(kept);
  });

  it("đọc được file Excel", async () => {
    const grid = ORDERS_CSV.split("\n").map((l) => l.match(/("[^"]*"|[^,]*)(,|$)/g)!.map((c) => c.replace(/,$/, "").replace(/^"|"$/g, "")));
    const ws = XLSX.utils.aoa_to_sheet(grid);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Orders");
    const b64 = Buffer.from(XLSX.write(wb, { type: "buffer", bookType: "xlsx" })).toString("base64");
    const p = await analyzeFile("don_hang", { name: "Order.all.xlsx", content: b64, encoding: "base64" }, noAi);
    expect(p.sheet).toBe("Orders");
    expect(p.total_rows).toBe(5);
    expect(p.quality).toBe(1);
  });

  it("ánh xạ AI sai bị luật đã kiểm chứng thắng; ánh xạ AI đúng được dùng", async () => {
    const wrong: AiProvider = { configured: true, model: "f", generate: async () => ({ text: JSON.stringify({ order_code: "Số lượng", placed_at: null, status: null, sku: null, product_name: null, quantity: null, gross: "Mã đơn hàng", unit_price: null, commission: null, payment_fee: null, service_fee: null, shipping_fee: null, notes: "" }), functionCalls: [], modelContent: { role: "model", parts: [] }, usage: { input: 0, output: 0 }, model: "f" }) };
    expect((await analyzeFile("don_hang", csv(ORDERS_CSV), wrong)).mapping_source).toBe("luat");
    const odd = "Số ĐH;Ngày giờ;Tình trạng;Mã hàng;Hàng;SL;Tiền\nA1;05/11/2026 10:00;Thành công;X1;Áo;2;200.000\nA2;05/11/2026 11:00;Hủy;X2;Quần;1;150.000";
    const good: AiProvider = { ...wrong, generate: async () => ({ ...(await wrong.generate({ system: "", contents: [] })), text: JSON.stringify({ order_code: "Số ĐH", placed_at: "Ngày giờ", status: "Tình trạng", sku: "Mã hàng", product_name: "Hàng", quantity: "SL", gross: "Tiền", unit_price: null, commission: null, payment_fee: null, service_fee: null, shipping_fee: null, notes: "Tiền là thành tiền cả dòng" }) }) };
    const p = await analyzeFile("don_hang", csv(odd, "xuat-tu-app.csv"), good);
    expect(p.mapping_source).toBe("ai");
    expect(p.notes).toMatch(/thành tiền/);
    expect(p.sample[1]).toMatchObject({ order_code: "A2", status: "huy", gross: 150000 });
  });
});

describe("lưu vào shop", () => {
  it("lưu đơn, tự tạo sản phẩm, nhập lại không nhân đôi, xóa được lần nhập", async () => {
    const p = await analyzeFile("don_hang", csv(ORDERS_CSV), noAi);
    const r1 = await commitImport(db, accountId, { channel: "shopee", kind: "don_hang", fileName: "don-hang.csv", preview: p });
    expect(r1.saved).toBe(5);
    const r2 = await commitImport(db, accountId, { channel: "shopee", kind: "don_hang", fileName: "don-hang.csv", preview: p });
    expect(r2.saved).toBe(5);
    const [{ n }] = await db.select({ n: count() }).from(schema.ban_hang_orders).where(eq(schema.ban_hang_orders.account_id, accountId));
    expect(n).toBe(5);
    const prods = await db.select().from(schema.ban_hang_products).where(eq(schema.ban_hang_products.account_id, accountId));
    expect(prods.map((x) => x.sku).sort()).toEqual(["GOM-01", "GOM-02", "GOM-03"]);

    // Nhập file sản phẩm: bổ sung giá vốn, tồn kho
    const sp = await analyzeFile("san_pham", csv("SKU,Tên sản phẩm,Giá vốn,Giá bán,Tồn kho\nGOM-01,Bình gốm men lam,190.000,350.000,4\nGOM-03,Đĩa gốm vẽ tay,40.000,95.000,60"), noAi);
    await commitImport(db, accountId, { channel: "khac", kind: "san_pham", fileName: "kho.csv", preview: sp });
    const data = await loadShopData(db, accountId, { now: new Date("2026-11-10T12:00:00+07:00"), days: 60 });
    const o = overview(data, 30);
    expect(o.current.revenue_vnd).toBe(350000 + 350000 + 285000); // bỏ đơn hủy và trả hàng
    expect(o.channels[0].channel).toBe("shopee");
    expect(inventoryForecast(data).items.find((i) => i.sku === "GOM-01")!.stock).toBe(4);

    // Quyết toán
    const qt = await analyzeFile("quyet_toan", csv("Mã đơn hàng,Ngày thanh toán,Tiền hàng,Hoa hồng,Phí thanh toán,Thực nhận\n2611010001,08/11/2026,350.000,-28.000,-14.000,308.000"), noAi);
    expect(qt.quality).toBe(1);
    const rq = await commitImport(db, accountId, { channel: "shopee", kind: "quyet_toan", fileName: "qt.csv", preview: qt });
    expect(rq.saved).toBe(1);
    await deleteImport(db, accountId, rq.import_id);
    const [{ n: np }] = await db.select({ n: count() }).from(schema.ban_hang_payouts).where(eq(schema.ban_hang_payouts.account_id, accountId));
    expect(np).toBe(0);
  }, 30_000);

  it("thiếu cột bắt buộc → báo rõ, không lưu", async () => {
    const p = await analyzeFile("don_hang", csv("Cột A,Cột B,Cột C\n1,2,3"), noAi);
    expect(p.missing_required.length).toBeGreaterThan(0);
    await expect(commitImport(db, accountId, { channel: "tiki", kind: "don_hang", fileName: "x.csv", preview: p })).rejects.toMatchObject({ code: "thieu_cot" });
  });
});
