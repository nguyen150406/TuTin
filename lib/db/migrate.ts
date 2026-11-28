import path from "node:path";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

/**
 * Áp migration lúc khởi động. Lỗi không làm sập server: app vẫn chạy (kho bộ nhớ),
 * /api/health báo db=false để Render / uptime monitor thấy.
 */
export async function migrateOnStartup(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) return;
  const client = postgres(url, { max: 1, connect_timeout: 10, onnotice: () => {} });
  const started = Date.now();
  try {
    await migrate(drizzle(client), { migrationsFolder: path.join(process.cwd(), "drizzle") });
    console.log(JSON.stringify({ msg: "db_migrated", ms: Date.now() - started }));
  } catch (e) {
    console.error(JSON.stringify({ msg: "db_migrate_failed", error: e instanceof Error ? e.message : String(e) }));
  } finally {
    await client.end({ timeout: 5 });
  }
}
