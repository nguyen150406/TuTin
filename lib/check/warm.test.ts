import { describe, expect, it } from "vitest";
import type { runCheck } from "@/lib/agent/runner";
import type { LlmClient } from "@/lib/llm";
import { SAMPLE_NEN_MUA } from "@/lib/schema/fixtures";
import { WARM_EXAMPLES, EXAMPLES } from "@/lib/ui/examples";
import { CheckStore } from "./store";
import { warmExamples } from "./warm";

const llm = (() => ({}) as LlmClient) as () => LlmClient;

describe("làm nóng ví dụ Thử nhanh", () => {
  it("không làm nóng ví dụ phải hỏi tên (Shopee / TikTok)", () => {
    expect(WARM_EXAMPLES.length).toBeGreaterThan(0);
    expect(WARM_EXAMPLES.every((e) => !/shopee|tiktok/.test(e.url))).toBe(true);
    expect(EXAMPLES.filter((e) => e.needsName).every((e) => /shopee|tiktok/.test(e.url))).toBe(true);
  });

  it("chạy lần lượt; báo món nào lấy từ cache, món nào lỗi", async () => {
    const seen: string[] = [];
    const run: typeof runCheck = async (input, emit) => {
      seen.push(input.text);
      if (input.text === "b") {
        emit({ event: "error", data: { code: "qua_tai", message: "429" } });
        emit({ event: "done", data: {} });
        return { status: "error", notes: [], usage: { input_tokens: 0, output_tokens: 0 }, rounds: 0, toolCalls: 0, ms: 1, submitted: false, trace: [], usageByModel: {}, searches: 0 };
      }
      if (input.text === "a") emit({ event: "step", data: { id: "x", label: "Dùng kết quả TuTin đã kiểm tra gần đây", status: "done", plan_step_id: "p1" } });
      emit({ event: "result", data: SAMPLE_NEN_MUA });
      emit({ event: "done", data: {} });
      return { status: "result", result: SAMPLE_NEN_MUA, notes: [], usage: { input_tokens: 0, output_tokens: 0 }, rounds: 1, toolCalls: 0, ms: 1, submitted: true, trace: [], usageByModel: {}, searches: 0, cached: input.text === "a" };
    };
    const out = await warmExamples({ store: new CheckStore(), repo: null, limits: null, llm, run }, ["a", "b", "c"], 120_000, 0);
    expect(seen).toEqual(["a", "b", "c"]);
    expect(out.map((r) => [r.status, r.cached])).toEqual([
      ["result", true],
      ["qua_tai", false],
      ["result", false],
    ]);
  });
});
