import { mkdirSync, readFileSync, renameSync } from "node:fs";
import path from "node:path";
import { getDb, type Db } from "@/lib/db";
import * as schema from "@/lib/db/schema";

// CSDL cho phần người bán. Có DATABASE_URL (Render) → Postgres chung với TuTin.
// Máy dev không có DATABASE_URL → Postgres nhúng (PGlite) lưu ở .data/ban-hang, tự áp migration trong drizzle/
// (kể cả migration mới thêm khi server dev đang chạy – không phải khởi động lại).
// Production không có DB → báo lỗi rõ ràng (phần người bán cần lưu dữ liệu shop).

export class NoDbError extends Error {
  constructor() {
    super("Máy chủ chưa cấu hình cơ sở dữ liệu (DATABASE_URL) nên chưa lưu được dữ liệu shop.");
  }
}

const g = globalThis as unknown as { __banHangDb?: Promise<Db>; __banHangDbOverride?: Db | null; __banHangMigrations?: number; __banHangMigrating?: Promise<void> };
const MIGRATIONS = path.join(process.cwd(), "drizzle");
const migrationCount = () => {
  try {
    return (JSON.parse(readFileSync(path.join(MIGRATIONS, "meta", "_journal.json"), "utf8")) as { entries: unknown[] }).entries.length;
  } catch {
    return 0;
  }
};

async function embeddedDb(): Promise<Db> {
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  const { migrate } = await import("drizzle-orm/pglite/migrator");
  const dir = path.join(process.cwd(), ".data", "ban-hang");
  mkdirSync(dir, { recursive: true });
  let pg = new PGlite(dir);
  try {
    await pg.waitReady;
  } catch {
    // Postgres nhúng hỏng khi tiến trình dev bị tắt ngang: cất bản hỏng sang bên (không xóa) rồi tạo bản mới.
    const aside = `${dir}-hong-${Date.now()}`;
    renameSync(dir, aside);
    console.warn(JSON.stringify({ msg: "ban_hang_embedded_db_reset", moved_to: path.basename(aside) }));
    mkdirSync(dir, { recursive: true });
    pg = new PGlite(dir);
  }
  const db = drizzle(pg, { schema });
  g.__banHangMigrations = migrationCount();
  await migrate(db, { migrationsFolder: MIGRATIONS });
  console.log(JSON.stringify({ msg: "ban_hang_embedded_db", dir: ".data/ban-hang" }));
  return db as unknown as Db;
}

export async function sellerDb(): Promise<Db> {
  if (g.__banHangDbOverride) return g.__banHangDbOverride;
  const db = getDb();
  if (db) return db;
  if (process.env.NODE_ENV === "production") throw new NoDbError();
  g.__banHangDb ??= embeddedDb().catch((e) => {
    g.__banHangDb = undefined;
    throw e;
  });
  const ready = await g.__banHangDb;
  // Có migration mới từ lúc server dev khởi động → áp luôn (một lần).
  if (migrationCount() > (g.__banHangMigrations ?? 0)) {
    g.__banHangMigrating ??= (async () => {
      const { migrate } = await import("drizzle-orm/pglite/migrator");
      await migrate(ready as unknown as Parameters<typeof migrate>[0], { migrationsFolder: MIGRATIONS });
      g.__banHangMigrations = migrationCount();
      console.log(JSON.stringify({ msg: "ban_hang_embedded_db_migrated", migrations: g.__banHangMigrations }));
    })().finally(() => {
      g.__banHangMigrating = undefined;
    });
    await g.__banHangMigrating;
  }
  return ready;
}

/** Test: dùng DB riêng (PGlite trong bộ nhớ). */
export function setSellerDb(db: Db | null) {
  g.__banHangDbOverride = db;
}
