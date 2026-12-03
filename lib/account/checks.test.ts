import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, describe, expect, it } from "vitest";
import type { Db } from "@/lib/db";
import * as schema from "@/lib/db/schema";
import { createSession, register } from "@/lib/ban-hang/auth";
import { SAMPLE_NEN_MUA } from "@/lib/schema/fixtures";
import { clearChecks, linkCheck, linkForSession, listChecks } from "./checks";

let db: Db;
beforeAll(async () => {
  const d = drizzle(new PGlite(), { schema });
  await migrate(d, { migrationsFolder: "./drizzle" });
  db = d as unknown as Db;
}, 30_000);

const check = (id: string, at: string, done = true) =>
  db.insert(schema.checks).values({ id, input: "https://tiki.vn/x", status: done ? "done" : "running", verdict: done ? "nen_mua" : null, result: done ? SAMPLE_NEN_MUA : null, created_at: new Date(at) });

describe("món đã kiểm của tài khoản", () => {
  it("gắn lượt kiểm vào tài khoản; chỉ liệt kê lượt có kết quả, mới nhất trước; gắn trùng không lỗi; xóa được", async () => {
    const a = await register(db, { email: "mua@vi-du.vn", password: "matkhau123" });
    const other = await register(db, { email: "khac@vi-du.vn", password: "matkhau123" });
    const [c1, c2, c3] = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()];
    await check(c1, "2026-12-01T01:00:00Z");
    await check(c2, "2026-12-02T01:00:00Z");
    await check(c3, "2026-12-03T01:00:00Z", false);
    await linkCheck(db, a.id, c1);
    await linkCheck(db, a.id, c2);
    await linkCheck(db, a.id, c2);
    await linkCheck(db, a.id, c3);
    await linkCheck(db, other.id, c1);

    const list = await listChecks(db, a.id);
    expect(list.map((x) => x.id)).toEqual([c2, c1]);
    expect(list[0]).toMatchObject({ name: SAMPLE_NEN_MUA.product.name, verdict: "nen_mua", mode: "tham_dinh" });

    await clearChecks(db, a.id);
    expect(await listChecks(db, a.id)).toEqual([]);
    expect((await listChecks(db, other.id)).map((x) => x.id)).toEqual([c1]);
  });

  it("linkForSession: phiên hợp lệ → gắn; không có / sai phiên → bỏ qua, không lỗi", async () => {
    const a = await register(db, { email: "phien@vi-du.vn", password: "matkhau123" });
    const token = await createSession(db, a.id);
    const id = crypto.randomUUID();
    await check(id, "2026-12-03T02:00:00Z");
    expect(await linkForSession(db, undefined, id)).toBe(false);
    expect(await linkForSession(db, "token-bia", id)).toBe(false);
    expect(await linkForSession(db, token, id)).toBe(true);
    expect((await listChecks(db, a.id)).map((x) => x.id)).toEqual([id]);
  });
});
