import { cookies } from "next/headers";
import { ZodError, type ZodType } from "zod";
import { defaultLimitStore } from "@/lib/check/service";
import type { Db } from "@/lib/db";
import { env } from "@/lib/env";
import { clientIp, hashIp, vnDay } from "@/lib/limits";
import { AiError } from "./ai/gemini";
import { accountFromToken, BhError, SESSION_DAYS, type Account } from "./auth";
import { NoDbError, sellerDb } from "./db";
import { errorText } from "@/lib/log";

// Hàm dùng chung cho /api/ban-hang/*: phiên đăng nhập trong cookie, lỗi chuẩn {code, message}, giới hạn lượt theo IP.

export const SESSION_COOKIE = "tt_ban_hang";
export const noStore = { "Cache-Control": "no-store" };

export async function setSessionCookie(token: string) {
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_DAYS * 86_400,
  });
}

export async function clearSessionCookie() {
  (await cookies()).delete(SESSION_COOKIE);
}

export async function sessionToken(): Promise<string | undefined> {
  return (await cookies()).get(SESSION_COOKIE)?.value;
}

/** Tài khoản đang đăng nhập; chưa đăng nhập → BhError 401. */
export async function requireAccount(): Promise<{ db: Db; account: Account }> {
  const db = await sellerDb();
  const account = await accountFromToken(db, await sessionToken());
  if (!account) throw new BhError(401, "chua_dang_nhap", "Bạn cần đăng nhập tài khoản TuTin.");
  return { db, account };
}

const INVALID = "Dữ liệu gửi lên chưa hợp lệ, bạn kiểm tra lại nhé.";

/** Đọc JSON và kiểm theo schema. Câu báo lỗi riêng trong schema được giữ; chỗ không có câu riêng dùng câu chung tiếng Việt
 * (không để lộ câu mặc định tiếng Anh của Zod như "Too small: expected string…" ra form). */
export async function parseBody<T>(req: Request, schema: ZodType<T>): Promise<T> {
  const raw = await req.json().catch(() => undefined);
  const r = schema.safeParse(raw, { error: () => INVALID });
  if (!r.success) throw new BhError(400, "loi_dau_vao", r.error.issues[0]?.message ?? INVALID);
  return r.data;
}

/** Giới hạn số lượt mỗi IP mỗi ngày (giờ VN) cho thao tác tốn tài nguyên. Kho giới hạn lỗi → cho qua. */
export async function limitPerIp(req: Request, key: string, perDay: number) {
  const ip = clientIp(req.headers);
  const bucket = ip ? hashIp(ip, env().CRON_SECRET) : "khong-ro-ip";
  const ok = await defaultLimitStore()
    .reserve(`ban-hang-${key}:${bucket}`, vnDay(), perDay)
    .catch(() => true);
  if (!ok) throw new BhError(429, "qua_nhieu", "Hôm nay bạn đã thao tác quá nhiều lần, mai thử lại nhé.");
}

export function bhError(e: unknown, op: string): Response {
  if (e instanceof BhError) return Response.json({ code: e.code, message: e.message }, { status: e.status, headers: noStore });
  if (e instanceof NoDbError) return Response.json({ code: "chua_co_db", message: e.message }, { status: 503, headers: noStore });
  // So theo hình dạng, không chỉ instanceof: khi dev nạp lại module, lỗi có thể đến từ bản AiError cũ.
  if (e instanceof AiError || (e instanceof Error && typeof (e as AiError).code === "string" && typeof (e as AiError).opts === "object")) {
    const ae = e as AiError;
    return Response.json({ code: `ai_${ae.code}`, message: ae.message }, { status: ae.code === "het_han_muc" ? 429 : 503, headers: noStore });
  }
  if (e instanceof ZodError) return Response.json({ code: "loi_dau_vao", message: e.issues[0]?.message ?? "Dữ liệu chưa hợp lệ" }, { status: 400, headers: noStore });
  const cause = e instanceof Error && e.cause instanceof Error ? e.cause.message : undefined;
  console.error(JSON.stringify({ msg: `ban_hang_${op}_failed`, error: errorText(e), cause }));
  return Response.json({ code: "loi_he_thong", message: "Có lỗi phía máy chủ, bạn thử lại nhé." }, { status: 500, headers: noStore });
}
