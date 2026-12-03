import { and, desc, eq, isNotNull } from "drizzle-orm";
import { accountFromToken } from "@/lib/ban-hang/auth";
import type { Db } from "@/lib/db";
import { account_checks, checks } from "@/lib/db/schema";

// Món đã kiểm của tài khoản TuTin: chỉ gắn khi người mua đã đăng nhập lúc bấm Kiểm tra (spec khung chung, mục 2).
// Chỉ giữ id lượt kiểm; tên món / kết luận đọc từ bảng checks. Ảnh chụp và câu hỏi tiếp không nằm ở đây.

export type CheckedItem = { id: string; name: string; verdict: string | null; mode: string; created_at: string };

export async function linkCheck(db: Db, accountId: string, checkId: string): Promise<void> {
  await db.insert(account_checks).values({ account_id: accountId, check_id: checkId }).onConflictDoNothing();
}

/** Gắn lượt kiểm vào tài khoản của phiên đăng nhập (cookie). Không có / sai phiên → false. */
export async function linkForSession(db: Db, token: string | undefined, checkId: string): Promise<boolean> {
  const account = await accountFromToken(db, token);
  if (!account) return false;
  await linkCheck(db, account.id, checkId);
  return true;
}

/** Lượt đã có kết quả, mới nhất trước. */
export async function listChecks(db: Db, accountId: string, limit = 30): Promise<CheckedItem[]> {
  const rows = await db
    .select({ id: checks.id, input: checks.input, mode: checks.mode, verdict: checks.verdict, result: checks.result, created_at: checks.created_at })
    .from(account_checks)
    .innerJoin(checks, eq(account_checks.check_id, checks.id))
    .where(and(eq(account_checks.account_id, accountId), isNotNull(checks.result)))
    .orderBy(desc(checks.created_at))
    .limit(limit);
  return rows.map((r) => ({ id: r.id, name: nameOf(r.result, r.input), verdict: r.verdict, mode: r.mode, created_at: r.created_at.toISOString() }));
}

export async function clearChecks(db: Db, accountId: string): Promise<void> {
  await db.delete(account_checks).where(eq(account_checks.account_id, accountId));
}

function nameOf(result: unknown, input: string): string {
  const r = result as { mode?: string; product?: { name?: string }; headline?: string } | null;
  if (r?.mode === "tham_dinh" && r.product?.name) return r.product.name;
  if (r?.headline) return r.headline;
  return input.slice(0, 80);
}
