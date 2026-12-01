import { getDb } from "@/lib/db";
import { env } from "@/lib/env";
import { defaultMailer } from "@/lib/mail";
import { dbFamilyStore, memoryFamilyStore, type FamilyDeps, type FamilyStore } from "./service";

// Bật / tắt tính năng người thân nhận cảnh báo. Cần gửi được email (RESEND_API_KEY + EMAIL_FROM) và APP_URL.
// Không có DB → kho bộ nhớ (chỉ hợp khi chạy thử máy mình: mất liên kết khi khởi động lại).
// Thiếu cấu hình → chỉ còn chia sẻ thủ công (link phiếu kiểm đã che PII), đúng phương án dự phòng mục 13.

export { countActive } from "./service";

const DEV_SECRET = "tutin-dev-secret-change-me";

/** Production thiếu CRON_SECRET: không dùng khóa mặc định ai cũng biết cho HMAC khóa thiết bị. */
const missingProdSecret = () => process.env.NODE_ENV === "production" && !env().CRON_SECRET;

export function familyEnabled(): boolean {
  const e = env();
  return Boolean(e.RESEND_API_KEY && e.EMAIL_FROM && e.APP_URL) && !missingProdSecret();
}

/** Khóa bí mật cho HMAC khóa thiết bị / dấu vân tay STK. Production phải đặt CRON_SECRET (≥ 16 ký tự). */
export function serverSecret(): string {
  return env().CRON_SECRET ?? DEV_SECRET;
}

const g = globalThis as unknown as { __tutinFamily?: FamilyStore };

export function familyStore(): FamilyStore {
  const db = getDb();
  if (db) return dbFamilyStore(db);
  g.__tutinFamily ??= memoryFamilyStore();
  return g.__tutinFamily;
}

export function familyDeps(): FamilyDeps | undefined {
  const mailer = defaultMailer();
  const appUrl = env().APP_URL;
  if (!mailer || !appUrl) return undefined;
  if (missingProdSecret()) {
    console.error(JSON.stringify({ msg: "family_disabled", reason: "CRON_SECRET chưa đặt trên production" }));
    return undefined;
  }
  return { store: familyStore(), mailer, appUrl, secret: serverSecret() };
}
