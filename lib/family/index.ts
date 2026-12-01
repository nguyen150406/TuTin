import { getDb } from "@/lib/db";
import { env } from "@/lib/env";
import { defaultMailer } from "@/lib/mail";
import { dbFamilyStore, memoryFamilyStore, type FamilyDeps, type FamilyStore } from "./service";

// Bật / tắt tính năng người thân nhận cảnh báo. Cần gửi được email (RESEND_API_KEY + EMAIL_FROM) và APP_URL.
// Không có DB → kho bộ nhớ (chỉ hợp khi chạy thử máy mình: mất liên kết khi khởi động lại).
// Thiếu cấu hình → chỉ còn chia sẻ thủ công (link phiếu kiểm đã che PII), đúng phương án dự phòng mục 13.

export { countActive } from "./service";

export function familyEnabled(): boolean {
  const e = env();
  return Boolean(e.RESEND_API_KEY && e.EMAIL_FROM && e.APP_URL);
}

/** Khóa bí mật cho HMAC khóa thiết bị / dấu vân tay STK. Production nên đặt CRON_SECRET (≥ 16 ký tự). */
export function serverSecret(): string {
  return env().CRON_SECRET ?? "tutin-dev-secret-change-me";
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
  return { store: familyStore(), mailer, appUrl, secret: serverSecret() };
}
