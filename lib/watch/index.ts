import { timingSafeEqual } from "node:crypto";
import { getDb } from "@/lib/db";
import { env } from "@/lib/env";
import { defaultMailer } from "@/lib/mail";

export * from "./service";

/** Canh giá chỉ bật khi có DB, mailer (RESEND_API_KEY + EMAIL_FROM) và APP_URL cho link trong email. */
export function watchEnabled(): boolean {
  return Boolean(env().DATABASE_URL && env().RESEND_API_KEY && env().EMAIL_FROM && env().APP_URL);
}

export function watchRuntime() {
  const db = getDb();
  const mailer = defaultMailer();
  const appUrl = env().APP_URL;
  return db && mailer && appUrl ? { db, mailer, appUrl } : undefined;
}

/** Header `Authorization: Bearer <CRON_SECRET>` (so sánh thời gian hằng). Chưa đặt CRON_SECRET → luôn từ chối. */
export function cronAuthorized(h: Headers, secret = env().CRON_SECRET): boolean {
  const got = h.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!secret || !got) return false;
  const a = Buffer.from(got);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}
