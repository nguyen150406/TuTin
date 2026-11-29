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
  // LLM không gắn nhà cung cấp (D29, docs/02 mục 4). Để trống LLM_MODEL = mặc định của nhà cung cấp.
  LLM_PROVIDER: z.enum(["groq", "anthropic"]).default("groq"),
  LLM_MODEL: z.string().min(1).optional(),
  LLM_EFFORT: z.enum(["low", "medium", "high"]).default("low"),
  // Model dự phòng khi model chính báo giới hạn tốc độ (429). "none" = tắt.
  LLM_FALLBACK_MODEL: z.string().min(1).optional(),
  GROQ_API_KEY: z.string().min(1).optional(),
  ANTHROPIC_API_KEY: z.string().min(1).optional(),
  // Công cụ search_web (docs/02 mục 7).
  SEARCH_PROVIDER: z.enum(["tavily", "exa"]).default("tavily"),
  SEARCH_API_KEY: z.string().min(1).optional(),
  CRON_SECRET: z.string().min(16).optional(),
  // Mật khẩu trang /quan-tri (SAA-49). Không đặt thì dùng CRON_SECRET; không có cả hai thì trang tắt.
  ADMIN_SECRET: z.string().min(16).optional(),
  RESEND_API_KEY: z.string().min(1).optional(),
  EMAIL_FROM: z.string().min(3).optional(),
  JUDGE_CODES: z
    .string()
    .optional()
    .transform((v) => (v ? v.split(",").map((s) => s.trim()).filter(Boolean) : [])),
  DAILY_SPEND_CAP_USD: z.coerce.number().positive().default(5),
  // Giới hạn lượt chạy agent mỗi ngày (giờ VN); lượt trả từ cache không tính (docs/02 mục 11).
  CHECKS_PER_IP_PER_DAY: z.coerce.number().int().nonnegative().default(15),
  CHECKS_PER_CODE_PER_DAY: z.coerce.number().int().nonnegative().default(100),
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

// Model mặc định khi không đặt LLM_MODEL. Model cho bản nộp chốt ngày 01/12 (D29).
export const DEFAULT_MODEL: Record<Env["LLM_PROVIDER"], string> = {
  groq: "openai/gpt-oss-120b",
  anthropic: "claude-opus-5-5",
};

export function llmModel(e: Env): string {
  return e.LLM_MODEL ?? DEFAULT_MODEL[e.LLM_PROVIDER];
}

// Gói free Groq giới hạn token mỗi phút theo từng model → các model khác làm dự phòng khi gặp 429 (mỗi model một hạn mức).
// qwen3.8-27b: thử thật 30/11 gọi công cụ đúng, lý do hơi dài – chỉ dùng khi hai model kia đều hết hạn mức.
export const DEFAULT_FALLBACK_MODEL: Record<Env["LLM_PROVIDER"], string | undefined> = {
  groq: "openai/gpt-oss-20b,qwen/qwen3.8-27b",
  anthropic: undefined,
};

/** Các model dự phòng theo thứ tự (LLM_FALLBACK_MODEL cách nhau bằng dấu phẩy; "none" = tắt). Mỗi model Groq có hạn mức token/phút riêng. */
export function llmFallbackModels(e: Env): string[] {
  const raw = e.LLM_FALLBACK_MODEL ?? DEFAULT_FALLBACK_MODEL[e.LLM_PROVIDER] ?? "";
  if (raw.trim() === "none") return [];
  const main = llmModel(e);
  return [...new Set(raw.split(",").map((m) => m.trim()).filter((m) => m && m !== main))];
}

let cached: Env | undefined;

export function env(): Env {
  cached ??= parseEnv(process.env);
  return cached;
}
