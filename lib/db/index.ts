import { sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { env } from "@/lib/env";
import * as schema from "./schema";

// Kết nối Postgres (SAA-13). Không có DATABASE_URL → trả undefined: app vẫn chạy bằng kho bộ nhớ
// (không cache, mất kết quả khi khởi động lại). Một pool cho cả tiến trình (giữ qua hot reload).

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

const g = globalThis as unknown as { __tutinDb?: { db: Db; client: postgres.Sql } | null };

export function getDb(): Db | undefined {
  if (g.__tutinDb === undefined) {
    const url = env().DATABASE_URL;
    if (!url) g.__tutinDb = null;
    else {
      // Render free Postgres: tối đa ~97 kết nối; một instance web dùng pool nhỏ.
      const client = postgres(url, { max: 5, idle_timeout: 30, connect_timeout: 5, prepare: false });
      g.__tutinDb = { db: drizzle(client, { schema }) as unknown as Db, client };
    }
  }
  return g.__tutinDb?.db;
}

/** Client postgres của pool chung (để lib/db/migrate.ts kiểm migration bằng chính kết nối request sẽ dùng). */
export function getSql(): postgres.Sql | undefined {
  getDb();
  return g.__tutinDb?.client;
}

/** Kiểm DB cho /api/health: true / false, hoặc undefined nếu không cấu hình DB. */
export async function pingDb(timeoutMs = 2000): Promise<boolean | undefined> {
  const db = getDb();
  if (!db) return undefined;
  try {
    await Promise.race([db.execute(sql`select 1`), new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), timeoutMs))]);
    return true;
  } catch {
    return false;
  }
}

export { schema };
