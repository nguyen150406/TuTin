import { z } from "zod";

// Biến môi trường phía server, kiểm bằng Zod. Danh sách đầy đủ: docs/08-van-hanh.md mục 5.
// Thiếu key của tính năng phụ (email, affiliate) thì tính năng đó tự tắt, app vẫn chạy.

const bool = z
  .enum(["true", "false", "1", "0"])
  .transform((v) => v === "true" || v === "1");

export const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  APP_URL: z.url().optional(),
  DATABASE_URL: z.url().optional(),
  ANTHROPIC_API_KEY: z.string().min(1).optional(),
  CLAUDE_EFFORT: z.enum(["low", "medium", "high"]).default("low"),
  CLAUDE_FAST_MODE: bool.default(false),
  CRON_SECRET: z.string().min(16).optional(),
  RESEND_API_KEY: z.string().min(1).optional(),
  EMAIL_FROM: z.string().min(3).optional(),
  JUDGE_CODES: z
    .string()
    .optional()
    .transform((v) => (v ? v.split(",").map((s) => s.trim()).filter(Boolean) : [])),
  DAILY_SPEND_CAP_USD: z.coerce.number().positive().default(5),
  TRYON_ENABLED: bool.default(false),
});

export type Env = z.infer<typeof envSchema>;

export function parseEnv(source: Record<string, string | undefined>): Env {
  // Chuỗi rỗng coi như không đặt (Dashboard / .env hay để trống).
  const cleaned = Object.fromEntries(
    Object.entries(source).filter(([, v]) => v !== undefined && v !== ""),
  );
  // Trên Render không cần đặt APP_URL: lấy địa chỉ *.onrender.com do Render cấp.
  cleaned.APP_URL ??= cleaned.RENDER_EXTERNAL_URL;
  const result = envSchema.safeParse(cleaned);
  if (!result.success) {
    const issues = result.error.issues
      .map((i) => `${i.path.join(".")}: ${i.message}`)
      .join("; ");
    throw new Error(`Biến môi trường không hợp lệ – ${issues}`);
  }
  return result.data;
}

let cached: Env | undefined;

export function env(): Env {
  cached ??= parseEnv(process.env);
  return cached;
}
