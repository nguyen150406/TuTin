import path from "node:path";
import { drizzle } from "drizzle-orm/postgres-js";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

/**
 * Bản migration mới nhất trong drizzle/ đã áp vào DB chưa (cùng phép so của Drizzle: chỉ áp migration có `when` lớn hơn
 * bản cuối trong drizzle.__drizzle_migrations). `lastApplied` lỗi (DB mới, chưa có bảng) → ném lỗi cho người gọi.
 */
export async function migrationsUpToDate(lastApplied: () => Promise<number | undefined>, folder: string): Promise<boolean> {
  const newest = Math.max(...readMigrationFiles({ migrationsFolder: folder }).map((m) => m.folderMillis));
  const last = await lastApplied();
  return last !== undefined && last >= newest;
}

/** Lỗi Postgres "không có bảng / schema" – DB chưa từng chạy migration. */
const missingTable = (e: unknown) => ["42P01", "3F000"].includes(String((e as { code?: unknown })?.code ?? (e as { cause?: { code?: unknown } })?.cause?.code));

/**
 * Áp migration lúc khởi động. Lỗi không làm sập server: app vẫn chạy (kho bộ nhớ),
 * /api/health báo db=false để Render / uptime monitor thấy.
 *
 * Vercel chạy hàm này ở MỖI lần khởi động máy chủ (cold start) và request đầu tiên phải chờ. Bản mới nhất đã áp (gần như
 * mọi lần) → chỉ một truy vấn trên pool chung của app – kết nối đó dùng lại luôn cho request – thay vì mở kết nối riêng
 * rồi chạy 4 câu lệnh của migrator (đo trên Vercel: db_migrated ~2,8 giây).
 */
export async function migrateOnStartup(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) return;
  const folder = path.join(process.cwd(), "drizzle");
  const started = Date.now();
  try {
    const { getSql } = await import("./index");
    const sql = getSql();
    if (sql) {
      const last = async () => {
        const rows = await sql<{ created_at: string }[]>`select created_at from drizzle.__drizzle_migrations order by created_at desc limit 1`;
        return rows[0] ? Number(rows[0].created_at) : undefined;
      };
      if (await migrationsUpToDate(last, folder)) {
        console.log(JSON.stringify({ msg: "db_migrate_skipped", ms: Date.now() - started }));
        return;
      }
    }
  } catch (e) {
    // DB mới (chưa có bảng migration) → chạy migrator bên dưới. Lỗi khác (DB không kết nối được…) → migrator cũng sẽ lỗi:
    // báo luôn, không chờ thêm một lần quá giờ kết nối nữa.
    if (!missingTable(e)) {
      console.error(JSON.stringify({ msg: "db_migrate_failed", stage: "check", error: e instanceof Error ? e.message.slice(0, 300) : String(e) }));
      return;
    }
  }
  const client = postgres(url, { max: 1, connect_timeout: 10, onnotice: () => {} });
  try {
    await migrate(drizzle(client), { migrationsFolder: folder });
    console.log(JSON.stringify({ msg: "db_migrated", ms: Date.now() - started }));
  } catch (e) {
    console.error(JSON.stringify({ msg: "db_migrate_failed", error: e instanceof Error ? e.message : String(e) }));
  } finally {
    await client.end({ timeout: 5 });
  }
}
