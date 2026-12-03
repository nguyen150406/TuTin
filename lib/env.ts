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
  LLM_PROVIDER: z.enum(["groq", "anthropic", "gemini"]).default("groq"),
  LLM_MODEL: z.string().min(1).optional(),
  LLM_EFFORT: z.enum(["low", "medium", "high"]).default("low"),
  // Model dự phòng khi model chính báo giới hạn tốc độ (429). "none" = tắt.
  LLM_FALLBACK_MODEL: z.string().min(1).optional(),
  GROQ_API_KEY: z.string().min(1).optional(),
  ANTHROPIC_API_KEY: z.string().min(1).optional(),
  // Gemini (LLM_PROVIDER=gemini) dùng chung GEMINI_API_KEY khai báo ở phần người bán bên dưới.
  // Gói free: Google được dùng nội dung để cải thiện sản phẩm.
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
  // ---- Chế độ bảo vệ multi-agent (TuTin_Data_Strategy_Tavily_VietQR.md mục 15) ----
  // Casso VietQR Account Lookup: tắt tới khi nhà cung cấp cho phép đúng use case (mục 5.2). Token chỉ có scope lookup.
  CASSO_LOOKUP_ENABLED: bool.default(false),
  CASSO_ACCESS_TOKEN: z.string().min(1).optional(),
  // Nguồn cảnh báo STK / SĐT của đối tác: chưa có quyền → tắt (trạng thái NOT_AUTHORIZED, không giả lập).
  SCAM_PROVIDER_ENABLED: bool.default(false),
  // Kiểm URL: Safe Browsing chỉ cho mục đích phi thương mại; thương mại hóa → web_risk.
  URL_REPUTATION_PROVIDER: z.enum(["disabled", "safe_browsing", "web_risk"]).default("disabled"),
  GOOGLE_API_KEY: z.string().min(1).optional(),
  // Ngân sách Tavily mỗi phiên bảo vệ (credit) và số vòng xác minh bổ sung.
  SEARCH_MAX_CREDITS_PER_SESSION: z.coerce.number().int().min(0).max(20).default(6),
  SEARCH_MAX_ROUNDS: z.coerce.number().int().min(0).max(3).default(2),
  // ---- Phần người bán (/ban-hang): agent dùng Gemini, tách khỏi LLM_PROVIDER của phần người mua ----
  // Một khóa hoặc nhiều khóa cách nhau dấu phẩy; khóa bị 429 / hết hạn mức thì tạm nghỉ và chuyển khóa kế tiếp.
  GEMINI_API_KEY: z.string().min(1).optional(),
  GEMINI_API_KEYS: z
    .string()
    .optional()
    .transform((v) => (v ? v.split(",").map((s) => s.trim()).filter(Boolean) : [])),
  GEMINI_MODEL: z.string().min(1).default("gemini-3.5-flash-lite"),
  // Model đọc ảnh (ảnh → niêm yết). Để trống = dùng GEMINI_MODEL.
  GEMINI_MODEL_VISION: z.string().min(1).optional(),
  // Video quảng cáo AI: lồng tiếng (TTS) và ảnh cảnh dựng từ ảnh sản phẩm. Model tạo ảnh cần khóa đã bật thanh toán.
  // Khóa riêng cho lồng tiếng + ảnh cảnh của video (một hoặc nhiều, cách nhau dấu phẩy). Có thì dùng trước, hết lượt mới
  // quay về GEMINI_API_KEY(S). Hạn mức Gemini tính theo dự án Google Cloud: khóa mới phải ở dự án khác mới có lượt riêng.
  GEMINI_MEDIA_API_KEYS: z
    .string()
    .optional()
    .transform((v) => (v ? v.split(",").map((s) => s.trim()).filter(Boolean) : [])),
  GEMINI_TTS_MODEL: z.string().min(1).default("gemini-2.5-flash-preview-tts"),
  GEMINI_IMAGE_MODEL: z.string().min(1).default("gemini-2.5-flash-image"),
  // Thu tiền đơn ngoài sàn qua cổng thanh toán MoMo (lib/ban-hang/momo.ts). Thiếu khóa thì tính năng tắt.
  // Mặc định môi trường thử nghiệm của MoMo; chạy thật đổi MOMO_API_URL sang https://payment.momo.vn + khóa production.
  MOMO_PARTNER_CODE: z.string().min(1).optional(),
  MOMO_ACCESS_KEY: z.string().min(1).optional(),
  MOMO_SECRET_KEY: z.string().min(1).optional(),
  MOMO_API_URL: z.url().default("https://test-payment.momo.vn"),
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
  // Thử thật 03/12 (gói free): 3.5 Flash-Lite trả lời ~2 giây; 3.8 Flash / 4 Hydrogen hay báo 503 "high demand" → làm dự phòng.
  gemini: "gemini-3.5-flash-lite",
};

export function llmModel(e: Env): string {
  return e.LLM_MODEL ?? DEFAULT_MODEL[e.LLM_PROVIDER];
}

// Gói free Groq giới hạn token mỗi phút theo từng model → các model khác làm dự phòng khi gặp 429 (mỗi model một hạn mức).
// qwen3.8-27b: thử thật 30/11 gọi công cụ đúng, lý do hơi dài – chỉ dùng khi hai model kia đều hết hạn mức.
export const DEFAULT_FALLBACK_MODEL: Record<Env["LLM_PROVIDER"], string | undefined> = {
  groq: "openai/gpt-oss-20b,qwen/qwen3.8-27b",
  anthropic: undefined,
  // Gói free Gemini: hạn mức theo từng model (xem trong AI Studio) → hết lượt model này thì sang model kia.
  gemini: "gemini-3.8-flash,gemini-4-hydrogen",
};

/** Các model dự phòng theo thứ tự (LLM_FALLBACK_MODEL cách nhau bằng dấu phẩy; "none" = tắt). Mỗi model Groq có hạn mức token/phút riêng. */
export function llmFallbackModels(e: Env): string[] {
  const raw = e.LLM_FALLBACK_MODEL ?? DEFAULT_FALLBACK_MODEL[e.LLM_PROVIDER] ?? "";
  if (raw.trim() === "none") return [];
  const main = llmModel(e);
  return [...new Set(raw.split(",").map((m) => m.trim()).filter((m) => m && m !== main))];
}

/**
 * Như parseEnv nhưng không ném lỗi: biến đặt sai (vd APP_URL thiếu https://, CRON_SECRET < 16 ký tự) bị bỏ như chưa đặt –
 * tính năng cần biến đó tự tắt, phần còn lại của app vẫn chạy. Trả về tên các biến bị bỏ (không có giá trị).
 */
export function parseEnvLenient(source: Record<string, string | undefined>): { env: Env; invalid: string[] } {
  const invalid: string[] = [];
  let src = { ...source };
  for (;;) {
    try {
      return { env: parseEnv(src), invalid };
    } catch {
      const r = envSchema.safeParse(Object.fromEntries(Object.entries(src).filter(([, v]) => v !== undefined && v !== "")));
      const bad = r.success ? [] : [...new Set(r.error.issues.map((i) => String(i.path[0])))].filter((k) => k in src && !invalid.includes(k));
      // Lỗi không gắn được với biến nào (không nên xảy ra) → báo như cũ.
      if (!bad.length) return { env: parseEnv(src), invalid };
      invalid.push(...bad);
      src = Object.fromEntries(Object.entries(src).filter(([k]) => !bad.includes(k)));
    }
  }
}

/** Mã commit đang chạy (cho /api/health): Render hoặc Vercel tự đặt biến này. */
export function deployCommit(source: Record<string, string | undefined> = process.env): string {
  return (source.RENDER_GIT_COMMIT ?? source.VERCEL_GIT_COMMIT_SHA)?.slice(0, 7) ?? "local";
}

let cached: Env | undefined;

export function env(): Env {
  if (!cached) {
    // Một biến đặt sai trên Vercel / Render không được làm mọi trang báo lỗi 500: bỏ biến đó, ghi tên vào log.
    const { env: parsed, invalid } = parseEnvLenient(process.env);
    if (invalid.length) console.error(JSON.stringify({ msg: "env_invalid", vars: invalid }));
    cached = parsed;
  }
  return cached;
}
