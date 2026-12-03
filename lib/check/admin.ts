import { desc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { checks } from "@/lib/db/schema";

// Đọc cho trang quản trị (SAA-49). Không lấy cột evidence (lớn, chỉ cho TryOn).

export type AdminRow = {
  id: string;
  input: string;
  status: string;
  verdict: string | null;
  duration_ms: number | null;
  rounds: number | null;
  tokens_in: number | null;
  tokens_out: number | null;
  created_at: Date;
  cached: boolean;
};

const cols = {
  id: checks.id,
  input: checks.input,
  status: checks.status,
  verdict: checks.verdict,
  duration_ms: checks.duration_ms,
  rounds: checks.rounds,
  tokens_in: checks.tokens_in,
  tokens_out: checks.tokens_out,
  created_at: checks.created_at,
  trace: checks.trace,
};

export async function listRecent(limit = 50): Promise<AdminRow[] | undefined> {
  const db = getDb();
  if (!db) return undefined;
  const rows = await db.select(cols).from(checks).orderBy(desc(checks.created_at)).limit(limit);
  return rows.map(adminRow);
}

/** Lượt đang chạy cũng được lưu (lúc bắt đầu, chưa có trace / số vòng) → chỉ gắn nhãn cache cho lượt đã dừng. */
export function adminRow({ trace, ...r }: Omit<AdminRow, "cached"> & { trace: string[] | null }): AdminRow {
  return { ...r, cached: r.status !== "running" && !trace?.length && r.rounds === null };
}

export async function loadDetail(id: string) {
  const db = getDb();
  if (!db || !/^[0-9a-f-]{36}$/i.test(id)) return undefined;
  const [row] = await db.select({ ...cols, answer: checks.answer, events: checks.events, result: checks.result }).from(checks).where(eq(checks.id, id)).limit(1);
  return row;
}
