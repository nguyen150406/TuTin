import { describe, expect, it } from "vitest";
import { deployCommit, llmFallbackModels, llmModel, parseEnv, parseEnvLenient } from "./env";

describe("model dự phòng", () => {
  it("mặc định gpt-oss-20b rồi qwen; nhận danh sách cách dấu phẩy, bỏ trùng và trùng model chính; none = tắt", () => {
    expect(llmFallbackModels(parseEnv({}))).toEqual(["openai/gpt-oss-20b", "qwen/qwen3.8-27b"]);
    expect(llmFallbackModels(parseEnv({ LLM_FALLBACK_MODEL: "openai/gpt-oss-20b, qwen/qwen3.8-27b,openai/gpt-oss-120b,qwen/qwen3.8-27b" }))).toEqual([
      "openai/gpt-oss-20b",
      "qwen/qwen3.8-27b",
    ]);
    expect(llmFallbackModels(parseEnv({ LLM_FALLBACK_MODEL: "none" }))).toEqual([]);
    expect(llmFallbackModels(parseEnv({ LLM_PROVIDER: "anthropic" }))).toEqual([]);
    // Gemini gói free: mỗi model một hạn mức → hai model còn lại làm dự phòng.
    expect(llmFallbackModels(parseEnv({ LLM_PROVIDER: "gemini" }))).toEqual(["gemini-3.8-flash", "gemini-4-hydrogen"]);
  });
});

describe("parseEnv", () => {
  it("chạy được khi không đặt biến nào (tính năng phụ tự tắt)", () => {
    const env = parseEnv({});
    expect(env.TRYON_ENABLED).toBe(false);
    expect(env.LLM_PROVIDER).toBe("groq");
    expect(env.LLM_EFFORT).toBe("low");
    expect(env.SEARCH_PROVIDER).toBe("tavily");
    expect(env.JUDGE_CODES).toEqual([]);
    expect(env.ANTHROPIC_API_KEY).toBeUndefined();
  });

  it("đọc công tắc, danh sách mã giám khảo và số", () => {
    const env = parseEnv({
      TRYON_ENABLED: "true",
      JUDGE_CODES: "abc, def ,",
      DAILY_SPEND_CAP_USD: "12.5",
    });
    expect(env.TRYON_ENABLED).toBe(true);
    expect(env.JUDGE_CODES).toEqual(["abc", "def"]);
    expect(env.DAILY_SPEND_CAP_USD).toBe(12.5);
  });

  it("coi chuỗi rỗng là chưa đặt", () => {
    expect(parseEnv({ APP_URL: "" }).APP_URL).toBeUndefined();
  });

  it("lấy APP_URL từ RENDER_EXTERNAL_URL khi chưa đặt", () => {
    const render = { RENDER_EXTERNAL_URL: "https://tutin.onrender.com" };
    expect(parseEnv(render).APP_URL).toBe("https://tutin.onrender.com");
    expect(parseEnv({ ...render, APP_URL: "https://tutin.vn" }).APP_URL).toBe(
      "https://tutin.vn",
    );
  });

  it("chọn model mặc định theo nhà cung cấp, LLM_MODEL đè lên", () => {
    expect(llmModel(parseEnv({}))).toBe("openai/gpt-oss-120b");
    expect(llmModel(parseEnv({ LLM_PROVIDER: "anthropic" }))).toBe("claude-opus-5-5");
    expect(llmModel(parseEnv({ LLM_PROVIDER: "gemini" }))).toBe("gemini-3.5-flash-lite");
    expect(llmModel(parseEnv({ LLM_MODEL: "qwen/qwen3.8-27b" }))).toBe(
      "qwen/qwen3.8-27b",
    );
  });

  it("báo lỗi rõ khi giá trị sai", () => {
    expect(() => parseEnv({ LLM_EFFORT: "max" })).toThrow(/LLM_EFFORT/);
    expect(() => parseEnv({ LLM_PROVIDER: "openai" })).toThrow(/LLM_PROVIDER/);
  });
});

describe("chạy trên máy chủ (Vercel / Render)", () => {
  it("một biến đặt sai (APP_URL thiếu https://, CRON_SECRET quá ngắn) không làm sập cả app: bỏ biến đó, báo tên", () => {
    const { env, invalid } = parseEnvLenient({ APP_URL: "tutin-one.vercel.app", CRON_SECRET: "ngan", LLM_PROVIDER: "gemini", JUDGE_CODES: "gk1" });
    expect(invalid.sort()).toEqual(["APP_URL", "CRON_SECRET"]);
    expect(env.APP_URL).toBeUndefined();
    expect(env.CRON_SECRET).toBeUndefined();
    expect(env.LLM_PROVIDER).toBe("gemini");
    expect(env.JUDGE_CODES).toEqual(["gk1"]);
    expect(parseEnvLenient({ LLM_PROVIDER: "gemini" }).invalid).toEqual([]);
  });

  it("mã commit đang chạy: Render hoặc Vercel", () => {
    expect(deployCommit({ RENDER_GIT_COMMIT: "abcdef1234" })).toBe("abcdef1");
    expect(deployCommit({ VERCEL_GIT_COMMIT_SHA: "1234567890" })).toBe("1234567");
    expect(deployCommit({})).toBe("local");
  });
});
