import { describe, expect, it } from "vitest";
import { parseEnv } from "./env";

describe("parseEnv", () => {
  it("chạy được khi không đặt biến nào (tính năng phụ tự tắt)", () => {
    const env = parseEnv({});
    expect(env.TRYON_ENABLED).toBe(false);
    expect(env.CLAUDE_EFFORT).toBe("low");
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

  it("báo lỗi rõ khi giá trị sai", () => {
    expect(() => parseEnv({ CLAUDE_EFFORT: "max" })).toThrow(/CLAUDE_EFFORT/);
  });
});
