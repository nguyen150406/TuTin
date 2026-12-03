import type { Usage } from "@/lib/llm/types";

// Chi phí ước tính cho hạn mức DAILY_SPEND_CAP_USD (SAA-46). Đây là trần an toàn, không phải hóa đơn:
// gói free Groq / Tavily thực tế 0 đ nhưng vẫn tính theo giá trả phí để hạn mức có tác dụng khi lên gói trả phí.
// Giá USD / 1 triệu token (vào, ra). Kiểm lại trên trang giá nhà cung cấp trước khi nộp (01/12).
export const PRICES_PER_MTOK: Record<string, { in: number; out: number }> = {
  // Groq (groq.com/pricing) – ước tính
  "openai/gpt-oss-120b": { in: 0.15, out: 0.6 },
  "openai/gpt-oss-20b": { in: 0.075, out: 0.3 },
  // Anthropic
  "claude-opus-5-5": { in: 4, out: 20 },
  "claude-sonnet-5-5": { in: 2, out: 10 },
  "claude-haiku-5-5": { in: 0.1, out: 0.5 },
  // Gemini (ai.google.dev/gemini-api/docs/pricing, giá trả phí 12/2026). Gói free thực tế 0 đ.
  "gemini-3.8-flash": { in: 0.75, out: 3.75 },
  "gemini-3.5-flash-lite": { in: 0.3, out: 2.5 },
  "gemini-4-hydrogen": { in: 1.5, out: 7.5 },
};

/** Model lạ: tính theo giá cao để không vượt ngân sách khi đổi model mà quên cập nhật bảng. */
export const UNKNOWN_MODEL_PRICE = { in: 5, out: 25 };

/** Một lượt tìm kiếm Tavily cơ bản (1 credit, giá trả theo lượt) – ước tính. */
export const SEARCH_USD = 0.008;

export function estimateCost(usageByModel: Record<string, Usage>, searches: number): number {
  let usd = searches * SEARCH_USD;
  for (const [model, u] of Object.entries(usageByModel)) {
    const p = PRICES_PER_MTOK[model] ?? UNKNOWN_MODEL_PRICE;
    usd += (u.input_tokens * p.in + u.output_tokens * p.out) / 1_000_000;
  }
  return usd;
}
