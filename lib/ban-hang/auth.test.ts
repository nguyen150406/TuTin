import { PGlite } from "@electric-sql/pglite";
import { count, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, describe, expect, it } from "vitest";
import type { Db } from "@/lib/db";
import * as schema from "@/lib/db/schema";
import { accountFromToken, BhError, createDemoAccount, createSession, login, logout, register, RegisterInput, verifyPassword } from "./auth";
import { DEMO_PRODUCTS, generateDemoOrders, generateDemoPayouts, seedDemoShop } from "./demo";

let db: Db;
beforeAll(async () => {
  const d = drizzle(new PGlite(), { schema });
  await migrate(d, { migrationsFolder: "./drizzle" });
  db = d as unknown as Db;
}, 30_000);

describe("tài khoản TuTin dùng chung (người mua đăng ký không cần tên shop)", () => {
  it("không có tên shop → lấy phần trước @ làm tên; quá ngắn → 'Shop của tôi'", async () => {
    const a = await register(db, RegisterInput.parse({ email: "Lan.Nguyen@vi-du.vn", password: "matkhau123" }));
    expect(a.shop_name).toBe("lan.nguyen");
    const b = await register(db, RegisterInput.parse({ email: "x@vi-du.vn", password: "matkhau123", shop_name: "" }));
    expect(b.shop_name).toBe("Shop của tôi");
  });
});

describe("tài khoản người bán", () => {
  it("đăng ký → đăng nhập → phiên → đăng xuất", async () => {
    const a = await register(db, { email: "shop@vi-du.vn", password: "matkhau123", shop_name: "Shop Ví Dụ" });
    expect(a.shop_name).toBe("Shop Ví Dụ");
    await expect(register(db, { email: "shop@vi-du.vn", password: "khac12345", shop_name: "X" })).rejects.toMatchObject({ code: "email_da_co" });
    await expect(login(db, { email: "shop@vi-du.vn", password: "sai-mat-khau" })).rejects.toBeInstanceOf(BhError);
    await expect(login(db, { email: "khong-co@vi-du.vn", password: "matkhau123" })).rejects.toMatchObject({ code: "sai_dang_nhap" });
    const logged = await login(db, { email: "shop@vi-du.vn", password: "matkhau123" });
    const token = await createSession(db, logged.id);
    expect((await accountFromToken(db, token))?.id).toBe(a.id);
    expect(await accountFromToken(db, "token-bia")).toBeNull();
    expect(await accountFromToken(db, token, new Date(Date.now() + 31 * 86_400_000))).toBeNull(); // hết hạn
    await logout(db, token);
    expect(await accountFromToken(db, token)).toBeNull();
  });

  it("mật khẩu lưu dạng băm có muối", async () => {
    const [row] = await db.select().from(schema.ban_hang_accounts).where(eq(schema.ban_hang_accounts.email, "shop@vi-du.vn"));
    expect(row.password_hash).not.toContain("matkhau123");
    expect(await verifyPassword("matkhau123", row.password_hash)).toBe(true);
    expect(await verifyPassword("matkhau124", row.password_hash)).toBe(false);
  });
});

describe("dữ liệu mẫu", () => {
  const now = new Date("2026-12-03T10:00:00+07:00");

  it("tất định, đủ 4 sàn và có các tình huống cài sẵn", () => {
    const a = generateDemoOrders(now);
    expect(generateDemoOrders(now)).toEqual(a);
    expect(new Set(a.map((l) => l.channel))).toEqual(new Set(["shopee", "tiktok", "lazada", "tiki"]));
    expect(a.length).toBeGreaterThan(2000);
    // Quạt mini tăng vọt trên TikTok ở 4 tuần cuối
    const fanTT = (from: number, to: number) => a.filter((l) => l.sku === "MC-QMINI" && l.channel === "tiktok" && +l.placed_at! >= +now - from * 86_400_000 && +l.placed_at! < +now - to * 86_400_000).length;
    expect(fanTT(28, 0)).toBeGreaterThan(fanTT(56, 28) * 3);
    // Tai nghe trả hàng nhiều trên TikTok
    const tws = a.filter((l) => l.sku === "MC-TWS5" && l.channel === "tiktok");
    expect(tws.filter((l) => l.status === "tra_hang").length / tws.length).toBeGreaterThan(0.08);
  });

  it("quyết toán có khoản sai cài sẵn", () => {
    const lines = generateDemoOrders(now);
    const p = generateDemoPayouts(lines, now);
    const codes = p.shopee.map((x) => x.order_code);
    expect(codes.length - new Set(codes).size).toBe(1); // một đơn trả trùng
    expect(p.tiktok.filter((x) => x.status_text === "Hoàn tiền").length).toBe(2);
    expect(p.shopee.filter((x) => Number(x.shipping_fee_vnd) > 0).length).toBe(1);
  });

  it("nút Dùng thử tạo shop riêng có đủ dữ liệu", async () => {
    const acc = await createDemoAccount(db, now);
    expect(acc.is_demo).toBe(true);
    const r = await seedDemoShop(db, acc.id, now);
    expect(r.products).toBe(DEMO_PRODUCTS.length);
    const [{ n }] = await db.select({ n: count() }).from(schema.ban_hang_orders).where(eq(schema.ban_hang_orders.account_id, acc.id));
    expect(n).toBe(r.orderLines);
    const imports = await db.select().from(schema.ban_hang_imports).where(eq(schema.ban_hang_imports.account_id, acc.id));
    expect(imports).toHaveLength(8);
    // Tài khoản dùng thử thứ hai không đụng dữ liệu tài khoản đầu
    const acc2 = await createDemoAccount(db, now);
    await seedDemoShop(db, acc2.id, now);
    const [{ n: n1 }] = await db.select({ n: count() }).from(schema.ban_hang_orders).where(eq(schema.ban_hang_orders.account_id, acc.id));
    expect(n1).toBe(r.orderLines);
  }, 30_000);
});
