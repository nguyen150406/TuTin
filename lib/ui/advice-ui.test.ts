import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Ask, ErrorView } from "@/components/check-app";
import { ProfileView } from "@/components/personal/profile-page";
import { profileForAnswer, profileForRequest } from "@/lib/ui/profile";

// Màn hình của chế độ tư vấn (QA 03/12).

function withStorage(items: Record<string, string>, fn: () => void) {
  const m = new Map(Object.entries(items));
  const storage = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
  const g = globalThis as Record<string, unknown>;
  const had = { window: g.window, localStorage: g.localStorage };
  g.window = globalThis;
  g.localStorage = storage;
  try {
    fn();
  } finally {
    g.window = had.window;
    g.localStorage = had.localStorage;
  }
}

describe("hồ sơ gửi kèm khi trả lời câu tư vấn hỏi lại", () => {
  const profile = JSON.stringify({ gender: "nu", height_cm: 158 });

  it("'áo khoác nữ' (không giống câu tư vấn) được máy chủ chuyển sang tư vấn: trả lời câu hỏi ngân sách vẫn gửi hồ sơ", () => {
    withStorage({ "tutin:profile": profile }, () => {
      expect(profileForRequest("áo khoác nữ")).toBeUndefined();
      expect(profileForAnswer("ngan_sach")).toEqual({ gender: "nu", height_cm: 158 });
      expect(profileForAnswer("nhu_cau")).toEqual({ gender: "nu", height_cm: 158 });
      // Câu hỏi tên mẫu (lượt kiểm một món) thì không gửi.
      expect(profileForAnswer("ten")).toBeUndefined();
      expect(profileForAnswer(undefined)).toBeUndefined();
    });
  });

  it("công tắc 'Dùng hồ sơ khi tư vấn' tắt thì không gửi", () => {
    withStorage({ "tutin:profile": profile, "tutin:dung-ho-so": "0" }, () => {
      expect(profileForAnswer("ngan_sach")).toBeUndefined();
    });
  });

  it("trình duyệt chặn localStorage (ném lỗi) thì coi như không có hồ sơ, không làm hỏng lượt hỏi", () => {
    const g = globalThis as Record<string, unknown>;
    const had = { window: g.window, localStorage: g.localStorage };
    g.window = globalThis;
    Object.defineProperty(globalThis, "localStorage", { configurable: true, get: () => { throw new Error("SecurityError"); } });
    try {
      expect(() => profileForRequest("cần mua tai nghe dưới 1 triệu")).not.toThrow();
      expect(profileForAnswer("ngan_sach")).toBeUndefined();
    } finally {
      Object.defineProperty(globalThis, "localStorage", { configurable: true, writable: true, value: had.localStorage });
      g.window = had.window;
    }
  });
});

describe("câu tư vấn hỏi lại trên điện thoại 390px", () => {
  it.each(["ngan_sach", "nhu_cau"] as const)("chữ gợi ý trong ô (%s) đủ ngắn, không bị cắt", (kind) => {
    const out = renderToStaticMarkup(createElement(Ask, { question: "?", quickReplies: ["A", "B"], kind, onAnswer: () => {}, onSkip: () => {} }));
    const placeholder = out.match(/placeholder="([^"]*)"/)?.[1] ?? "";
    expect(placeholder.length).toBeGreaterThan(0);
    // Ô rộng ~300px, chữ 18px: khoảng 30 ký tự là hết (thấy "Hoặc gõ ngắn: dùng để làm gì, cho ai" bị cắt).
    expect(placeholder.length).toBeLessThanOrEqual(30);
  });
});

describe("lỗi tư vấn không có lựa chọn", () => {
  it("hiện lý do máy chủ gửi (vd mức giá quá thấp), nút sửa câu hỏi – không nói 'link' hay 'ở đâu khác'", () => {
    const message = "Trên Tiki chưa có món hợp nhu cầu này ở mức tối đa 10.000 đ. Bạn thử nới ngân sách nhé.";
    const out = renderToStaticMarkup(
      createElement(ErrorView, { code: "khong_co_lua_chon", message, input: "cần mua tai nghe dưới 10k", isCase: false, onRetry: () => {}, onNew: () => {}, onPick: () => {} }),
    );
    expect(out).toContain("TuTin chưa tìm được món hợp nhu cầu này.");
    expect(out).toContain("tối đa 10.000 đ");
    expect(out).toContain("Sửa câu hỏi");
    expect(out).not.toContain("Nhập link khác");
    expect(out).not.toContain("ở đâu khác");
  });
});

describe("công tắc 'Dùng hồ sơ khi tư vấn' nói rõ hồ sơ gửi cho ai", () => {
  const profile = { gender: "nu" as const, height_cm: 158 };

  it("máy chủ chạy Gemini: ghi rõ hồ sơ được gửi cho Google Gemini", () => {
    const out = renderToStaticMarkup(createElement(ProfileView, { profile, personalize: true, gemini: true }));
    expect(out).toMatch(/gửi kèm[^<]*cho Google Gemini/);
    expect(out).toContain("không lưu trên máy chủ");
  });

  it("mô hình khác: nói chung là mô hình AI, không nhắc Google", () => {
    const out = renderToStaticMarkup(createElement(ProfileView, { profile, personalize: true }));
    expect(out).toMatch(/gửi kèm[^<]*cho mô hình AI/);
    expect(out).not.toContain("Google");
  });
});
