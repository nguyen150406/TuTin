import { createHash, randomBytes, randomUUID, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { and, eq, gt, lt } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/lib/db";
import { ban_hang_accounts, ban_hang_sessions } from "@/lib/db/schema";

// Tài khoản người bán: email + mật khẩu (scrypt), phiên = token ngẫu nhiên trong cookie httpOnly (DB chỉ giữ SHA-256).
// "Dùng thử": mỗi lượt bấm tạo một tài khoản riêng có dữ liệu mẫu, nên mỗi giám khảo thao tác không đè lên nhau.

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;
export const SESSION_DAYS = 30;
export const DEMO_TTL_DAYS = 7;
const DAY = 86_400_000;

export class BhError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export type Account = { id: string; email: string; shop_name: string; is_demo: boolean; created_at: Date };

export const RegisterInput = z.object({
  email: z.email("Email chưa đúng").max(120).transform((s) => s.trim().toLowerCase()),
  password: z.string().min(8, "Mật khẩu cần ít nhất 8 ký tự").max(100),
  /** Tài khoản TuTin dùng chung hai chế độ: người mua đăng ký không cần tên shop (mặc định lấy từ email). */
  shop_name: z
    .string()
    .trim()
    .max(80)
    .optional()
    .refine((v) => !v || v.length >= 2, "Tên shop cần ít nhất 2 ký tự"),
});
export const LoginInput = z.object({
  email: z.email("Email chưa đúng").max(120).transform((s) => s.trim().toLowerCase()),
  password: z.string().min(1).max(100),
});

export async function hashPassword(pw: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scrypt(pw, salt, 32);
  return `${salt.toString("hex")}:${hash.toString("hex")}`;
}

export async function verifyPassword(pw: string, stored: string | null): Promise<boolean> {
  if (!stored) return false;
  const [saltHex, hashHex] = stored.split(":");
  if (!saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, "hex");
  const got = await scrypt(pw, Buffer.from(saltHex, "hex"), expected.length);
  return got.length === expected.length && timingSafeEqual(got, expected);
}

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
const pub = (a: typeof ban_hang_accounts.$inferSelect): Account => ({ id: a.id, email: a.email, shop_name: a.shop_name, is_demo: a.is_demo, created_at: a.created_at });

/** Tên mặc định khi đăng ký không ghi tên shop: phần trước @ (≥ 2 ký tự), không thì "Shop của tôi". */
const defaultName = (email: string) => {
  const local = email.split("@")[0].slice(0, 80);
  return local.length >= 2 ? local : "Shop của tôi";
};

export async function register(db: Db, input: z.infer<typeof RegisterInput>): Promise<Account> {
  const exists = await db.select({ id: ban_hang_accounts.id }).from(ban_hang_accounts).where(eq(ban_hang_accounts.email, input.email)).limit(1);
  if (exists.length) throw new BhError(409, "email_da_co", "Email này đã đăng ký, bạn đăng nhập nhé.");
  const [row] = await db
    .insert(ban_hang_accounts)
    .values({ id: randomUUID(), email: input.email, password_hash: await hashPassword(input.password), shop_name: input.shop_name || defaultName(input.email) })
    .returning();
  return pub(row);
}

export async function login(db: Db, input: z.infer<typeof LoginInput>): Promise<Account> {
  const [row] = await db.select().from(ban_hang_accounts).where(eq(ban_hang_accounts.email, input.email)).limit(1);
  // Luôn chạy scrypt để thời gian trả lời không lộ email có tồn tại hay không.
  const ok = await verifyPassword(input.password, row?.password_hash ?? "00:00");
  if (!row || !ok) throw new BhError(401, "sai_dang_nhap", "Email hoặc mật khẩu chưa đúng.");
  return pub(row);
}

export async function createSession(db: Db, accountId: string, now = new Date()): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  await db.insert(ban_hang_sessions).values({ token_hash: sha256(token), account_id: accountId, expires_at: new Date(now.getTime() + SESSION_DAYS * DAY) });
  return token;
}

export async function accountFromToken(db: Db, token: string | undefined, now = new Date()): Promise<Account | null> {
  if (!token || token.length > 200) return null;
  const rows = await db
    .select({ a: ban_hang_accounts })
    .from(ban_hang_sessions)
    .innerJoin(ban_hang_accounts, eq(ban_hang_sessions.account_id, ban_hang_accounts.id))
    .where(and(eq(ban_hang_sessions.token_hash, sha256(token)), gt(ban_hang_sessions.expires_at, now)))
    .limit(1);
  return rows[0] ? pub(rows[0].a) : null;
}

export async function logout(db: Db, token: string | undefined): Promise<void> {
  if (token) await db.delete(ban_hang_sessions).where(eq(ban_hang_sessions.token_hash, sha256(token)));
}

/** Tạo tài khoản dùng thử (chưa có dữ liệu; nạp dữ liệu mẫu ở lib/ban-hang/demo). Dọn tài khoản dùng thử quá hạn. */
export async function createDemoAccount(db: Db, now = new Date(), shopName = "Minh Châu Home (shop mẫu)"): Promise<Account> {
  await db
    .delete(ban_hang_accounts)
    .where(and(eq(ban_hang_accounts.is_demo, true), lt(ban_hang_accounts.created_at, new Date(now.getTime() - DEMO_TTL_DAYS * DAY))))
    .catch(() => {});
  const [row] = await db
    .insert(ban_hang_accounts)
    .values({ id: randomUUID(), email: `dung-thu-${randomBytes(5).toString("hex")}@mau.tutin`, password_hash: null, shop_name: shopName, is_demo: true, created_at: now })
    .returning();
  return pub(row);
}
