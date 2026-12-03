import { describe, expect, it } from "vitest";
import type { ChatRequest, ChatResponse, LlmClient } from "@/lib/llm";
import { readScreenshot, screenshotText, SCREENSHOT_URL } from "./screenshot";

const IMG = "data:image/jpeg;base64,AAAA";

function llm(args: unknown, seen: ChatRequest[] = [], provider: LlmClient["provider"] = "gemini"): LlmClient {
  return {
    provider,
    model: "gemini-test",
    parallelTools: true,
    async chat(req): Promise<ChatResponse> {
      seen.push(req);
      if (args instanceof Error) throw args;
      return {
        message: { role: "assistant", content: "", tool_calls: [{ id: "c1", name: "doc_anh", arguments: JSON.stringify(args) }] },
        stop: "tool_calls",
        usage: { input_tokens: 900, output_tokens: 80 },
        model: "gemini-test",
        ms: 5,
      };
    },
  };
}

describe("readScreenshot (F4)", () => {
  it("gửi ảnh cho model, ép gọi doc_anh, trả dữ kiện đã che số tài khoản / số điện thoại", async () => {
    const seen: ChatRequest[] = [];
    const out = await readScreenshot(
      IMG,
      llm(
        {
          ten_san_pham: "Tai nghe AirPods Pro 2",
          gia_vnd: 450000,
          ten_shop: "Shop Táo Xịn",
          nen_tang: "tiktok",
          chu_dang_ngo: ["Chuyển khoản trước qua STK 0123456789 nhé", "Hàng auth 100%", "Chốt nhanh kẻo hết", "Inbox riêng giá sỉ", "Chỉ còn 3 suất", "Không cho kiểm hàng"],
          co_stk: true,
          co_sdt: null,
        },
        seen,
      ),
    );
    expect(seen[0].messages[0]).toMatchObject({ role: "user", images: [IMG] });
    expect(seen[0].toolChoice).toEqual({ name: "doc_anh" });
    expect(out.error).toBeUndefined();
    expect(out.facts).toMatchObject({ ten_san_pham: "Tai nghe AirPods Pro 2", gia_vnd: 450000, ten_shop: "Shop Táo Xịn", nen_tang: "tiktok", co_stk: true, co_sdt: false });
    expect(out.facts!.chu_dang_ngo).toHaveLength(5);
    expect(out.facts!.chu_dang_ngo[0]).not.toMatch(/\d{5,}/);
    expect(out.usage.input_tokens).toBe(900);
  });

  it("link trên ảnh chỉ nhận khi là http(s) hợp lệ", async () => {
    const ok = await readScreenshot(IMG, llm({ ten_san_pham: "X", link: "https://tiki.vn/p123456789.html", chu_dang_ngo: [] }));
    expect(ok.facts?.link).toBe("https://tiki.vn/p123456789.html");
    const bad = await readScreenshot(IMG, llm({ ten_san_pham: "X", link: "tiki vn san pham", chu_dang_ngo: [] }));
    expect(bad.facts?.link).toBeUndefined();
  });

  it("model trả sai mẫu hoặc lỗi → error, không có facts", async () => {
    expect((await readScreenshot(IMG, llm({ gia_vnd: "bốn trăm" }))).error).toBeTruthy();
    const thrown = await readScreenshot(IMG, llm(new Error("429")));
    expect(thrown.facts).toBeUndefined();
    expect(thrown.error).toBeTruthy();
  });
});

describe("screenshotText", () => {
  it("chữ ghi vào sổ có giá dạng 450.000 đ, câu trích trong «», không lộ số dài", () => {
    const t = screenshotText({ ten_san_pham: "AirPods Pro 2", gia_vnd: 450000, ten_shop: "Shop Táo", nen_tang: "tiktok", chu_dang_ngo: ["chuyển khoản trước"], co_stk: true, co_sdt: true });
    expect(t).toContain("Sản phẩm: AirPods Pro 2");
    expect(t).toContain("Giá trên ảnh: 450.000 đ");
    expect(t).toContain("Shop: Shop Táo");
    expect(t).toContain("«chuyển khoản trước»");
    expect(t).toContain("số tài khoản");
    expect(t).toContain("số điện thoại");
    expect(t).not.toMatch(/\d{8,}/);
    expect(SCREENSHOT_URL).toBe("tutin:anh-chup");
  });
});
