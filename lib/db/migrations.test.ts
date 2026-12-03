import { copyFileSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { describe, expect, it } from "vitest";
import { migrationsUpToDate } from "./migrate";

// DB chính thức (03/12): PR #48 áp 0005_cho_mau (when 1796234629394, bảng cho_mau_orders thiếu 10 cột),
// rồi PR #49 tạo lại 0005 với when mới hơn → Drizzle chạy lại 0005, CREATE TABLE trùng → lỗi,
// và mọi migration sau (0006–0009 phần người bán) bị kẹt. Migration phải chạy được trên cả DB đó lẫn DB mới.

const DRIZZLE = path.join(process.cwd(), "drizzle");
const PR48_WHEN = 1796234629394;

type Journal = { entries: { idx: number; tag: string; when: number }[] } & Record<string, unknown>;

/** Thư mục migration như lúc PR #48 deploy: 0000–0004 hiện tại + 0005 bản PR #48. */
function pr48Folder(): string {
  const dir = mkdtempSync(path.join(tmpdir(), "tutin-pr48-"));
  mkdirSync(path.join(dir, "meta"));
  const journal = JSON.parse(readFileSync(path.join(DRIZZLE, "meta/_journal.json"), "utf8")) as Journal;
  const entries = journal.entries.filter((e) => e.idx <= 5).map((e) => (e.idx === 5 ? { ...e, when: PR48_WHEN } : e));
  writeFileSync(path.join(dir, "meta/_journal.json"), JSON.stringify({ ...journal, entries }));
  for (const e of entries.filter((x) => x.idx < 5)) copyFileSync(path.join(DRIZZLE, `${e.tag}.sql`), path.join(dir, `${e.tag}.sql`));
  copyFileSync(path.join(process.cwd(), "lib/db/fixtures/0005_cho_mau_pr48.sql"), path.join(dir, "0005_cho_mau.sql"));
  return dir;
}

async function columns(pg: PGlite, table: string): Promise<string[]> {
  const r = await pg.query<{ column_name: string }>("select column_name from information_schema.columns where table_name = $1", [table]);
  return r.rows.map((x) => x.column_name);
}

describe("migration (drizzle/)", () => {
  it("DB đã áp 0005 bản PR #48 → áp tiếp được, có đủ cột Chợ Mẫu và bảng phần người bán", async () => {
    const pg = new PGlite();
    const db = drizzle(pg);
    await migrate(db, { migrationsFolder: pr48Folder() });
    expect(await columns(pg, "cho_mau_orders")).not.toContain("quantity");

    await migrate(db, { migrationsFolder: DRIZZLE });
    expect(await columns(pg, "cho_mau_orders")).toEqual(expect.arrayContaining(["quantity", "shipping_vnd", "voucher", "checkout_id", "received_at"]));
    expect(await columns(pg, "ban_hang_accounts")).not.toHaveLength(0);
    await pg.close();
  }, 60_000);

  it("DB mới → áp hết từ đầu", async () => {
    const pg = new PGlite();
    await migrate(drizzle(pg), { migrationsFolder: DRIZZLE });
    expect(await columns(pg, "cho_mau_orders")).toContain("received_at");
    expect(await columns(pg, "ban_hang_accounts")).not.toHaveLength(0);
    await pg.close();
  }, 60_000);

  it("khởi động máy chủ (Vercel mỗi lần cold start): bản mới nhất đã áp → chỉ cần một truy vấn, không chạy lại migrator", async () => {
    const pg = new PGlite();
    const last = async () => {
      const r = await pg.query<{ created_at: string }>("select created_at from drizzle.__drizzle_migrations order by created_at desc limit 1");
      return r.rows[0] ? Number(r.rows[0].created_at) : undefined;
    };
    // DB mới: chưa có bảng migration → truy vấn lỗi "không có bảng" → phải chạy migrator.
    expect(await migrationsUpToDate(last, DRIZZLE).catch((e: { code?: string }) => e.code)).toBe("42P01");
    await migrate(drizzle(pg), { migrationsFolder: DRIZZLE });
    expect(await migrationsUpToDate(last, DRIZZLE)).toBe(true);
    // Bản deploy có migration mới hơn bản đã áp → chưa mới nhất.
    expect(await migrationsUpToDate(async () => PR48_WHEN, DRIZZLE)).toBe(false);
    expect(await migrationsUpToDate(async () => undefined, DRIZZLE)).toBe(false);
    await pg.close();
  }, 60_000);

  it("0010 (món đã kiểm của tài khoản) chạy lại lần hai không lỗi", async () => {
    const pg = new PGlite();
    await migrate(drizzle(pg), { migrationsFolder: DRIZZLE });
    const sql = readFileSync(path.join(DRIZZLE, "0010_account_checks.sql"), "utf8");
    for (const stmt of sql.split("--> statement-breakpoint")) await pg.exec(stmt);
    expect(await columns(pg, "account_checks")).toEqual(expect.arrayContaining(["account_id", "check_id", "created_at"]));
    await pg.close();
  }, 60_000);
});
