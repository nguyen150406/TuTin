import { timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";

// Trang quản trị /quan-tri (SAA-49): xem lại từng lượt kiểm và nhật ký agent. Bảo vệ bằng HTTP Basic
// (tên đăng nhập tùy ý, mật khẩu = ADMIN_SECRET hoặc CRON_SECRET). Không có mật khẩu → trang không tồn tại.

export function adminSecret(): string | undefined {
  const e = env();
  return e.ADMIN_SECRET ?? e.CRON_SECRET;
}

/** Kiểm header Authorization: Basic base64(user:pass). */
export function adminAuthorized(header: string | null | undefined, secret = adminSecret()): boolean {
  if (!secret || !header?.startsWith("Basic ")) return false;
  let decoded: string;
  try {
    decoded = Buffer.from(header.slice(6), "base64").toString("utf8");
  } catch {
    return false;
  }
  const pass = Buffer.from(decoded.slice(decoded.indexOf(":") + 1));
  const want = Buffer.from(secret);
  return decoded.includes(":") && pass.length === want.length && timingSafeEqual(pass, want);
}
