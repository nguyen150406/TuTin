import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, describe, expect, it } from "vitest";
import type { Db } from "@/lib/db";
import * as schema from "@/lib/db/schema";
import { noAi } from "./ai/gemini";
import { register } from "./auth";
import { productCatalog, productImage, setProductImage } from "./catalog";
import { seedDemoShop } from "./demo";
import { analyzeFile, commitImport, firstHttpsImage } from "./importer";

const now = new Date("2026-12-03T10:00:00+07:00");
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
let db: Db;
let shop: string;
beforeAll(async () => {
  const d = drizzle(new PGlite(), { schema });
  await migrate(d, { migrationsFolder: "./drizzle" });
  db = d as unknown as Db;
  shop = (await register(db, { email: "anh@vi-du.vn", password: "matkhau123", shop_name: "Shop ảnh" })).id;
  await seedDemoShop(db, shop, now);
}, 60_000);

describe("danh mục sản phẩm có ảnh", () => {
  it("liệt kê đủ 18 sản phẩm mẫu, kể cả món hết hàng, kèm số bán 30 ngày", async () => {
    const c = await productCatalog(db, shop, { now });
    expect(c.items).toHaveLength(18);
    const sdp = c.items.find((p) => p.sku === "MC-SDP20K")!;
    expect(sdp.status).toBe("het_hang");
    expect(c.items.find((p) => p.sku === "MC-CAPC1M")!.units).toBeGreaterThan(0);
    expect(c.items.every((p) => p.image === null)).toBe(true);
    expect(c.categories).toContain("Gia dụng");
  });

  it("tải ảnh lên → có link ảnh, đọc lại đúng ảnh; xóa → hết ảnh; ảnh sai bị từ chối", async () => {
    await setProductImage(db, shop, "MC-BGN750", PNG);
    const p = (await productCatalog(db, shop, { now })).items.find((x) => x.sku === "MC-BGN750")!;
    expect(p.image).toMatch(/^\/api\/ban-hang\/san-pham\/anh\?sku=MC-BGN750&v=\d+$/);
    expect(p.own_image).toBe(true);
    expect(await productImage(db, shop, "MC-BGN750")).toBe(PNG);
    await expect(setProductImage(db, shop, "MC-BGN750", "data:text/html;base64,PHNjcmlwdD4=")).rejects.toThrow(/Ảnh không hợp lệ/);
    await expect(setProductImage(db, shop, "KHONG-CO", PNG)).rejects.toThrow(/Không tìm thấy/);
    await setProductImage(db, shop, "MC-BGN750", null);
    expect(await productImage(db, shop, "MC-BGN750")).toBeNull();
  });

  it("file sản phẩm có cột link ảnh → ảnh tự gắn; ảnh người bán tải lên không bị file ghi đè", async () => {
    expect(firstHttpsImage("https://cdn.vi-du.vn/a.jpg, https://cdn.vi-du.vn/b.jpg")).toBe("https://cdn.vi-du.vn/a.jpg");
    expect(firstHttpsImage("http://khong-an-toan.vn/a.jpg")).toBeNull();
    await setProductImage(db, shop, "MC-DAO5", PNG);
    const csv = "SKU,Tên sản phẩm,Giá bán,Tồn kho,Link ảnh sản phẩm\nMC-QMINI,Quạt mini để bàn sạc USB,159000,38,https://cdn.vi-du.vn/quat.jpg\nMC-DAO5,Bộ dao inox 5 món,329000,72,https://cdn.vi-du.vn/dao.jpg\n";
    const preview = await analyzeFile("san_pham", { name: "san-pham.csv", content: csv, encoding: "text" }, noAi);
    expect(preview.mapping.image).toBe("Link ảnh sản phẩm");
    await commitImport(db, shop, { channel: "shopee", kind: "san_pham", fileName: "san-pham.csv", preview });
    expect(await productImage(db, shop, "MC-QMINI")).toBe("https://cdn.vi-du.vn/quat.jpg");
    expect(await productImage(db, shop, "MC-DAO5")).toBe(PNG);
  });
});
