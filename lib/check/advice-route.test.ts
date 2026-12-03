import { describe, expect, it } from "vitest";
import { ADVICE_PLAN, type runAdvice } from "@/lib/agent/advice";
import { PLAN, type runCheck } from "@/lib/agent/runner";
import type { LlmClient } from "@/lib/llm";
import { fromView, planStatus } from "@/lib/ui/check-state";
import { startCheck } from "./service";
import { CheckStore, toView } from "./store";

// Định tuyến sang tư vấn giữa chừng (QA 03/12): lượt kiểm một món đã chạy vài bước rồi mới biết là loại hàng chung.

const fakeLlm = (() => ({}) as LlmClient) as () => LlmClient;
const base = { notes: [], usage: { input_tokens: 0, output_tokens: 0 }, rounds: 1, toolCalls: 0, ms: 1, submitted: false, trace: [], usageByModel: {}, searches: 0 };

describe("chuyển từ kiểm một món sang tư vấn", () => {
  it("màn tiến trình của tư vấn không lấy bước của lượt kiểm trước (cùng mã kế hoạch p1…p4)", async () => {
    const store = new CheckStore();
    const run: typeof runCheck = async (_input, emit) => {
      emit({ event: "plan", data: { steps: PLAN } });
      for (const p of PLAN) emit({ event: "step", data: { id: `t-${p.id}`, plan_step_id: p.id, status: "done", label: p.label, detail: "Đủ bằng chứng" } });
      return { ...base, status: "advise" };
    };
    const advise: typeof runAdvice = async (_text, emit) => {
      emit({ event: "plan", data: { steps: ADVICE_PLAN } });
      emit({ event: "step", data: { id: "t1", plan_step_id: "p1", status: "running", label: "Đọc nhu cầu của bạn" } });
      emit({ event: "ask", data: { kind: "ngan_sach", question: "Bạn định chi khoảng bao nhiêu?", quick_replies: ["Dưới 300.000 đ"] } });
      emit({ event: "done", data: {} });
      return { ...base, status: "ask" };
    };
    const s = await startCheck({ input: "áo nam" }, { store, repo: null, llm: fakeLlm, run, advise, limits: null });
    if ("error" in s) throw new Error("x");
    await s.done;
    const ui = fromView(toView(store.get(s.record.id)!));
    const rows = planStatus({ ...ui, phase: "running" });
    expect(rows.map((r) => r.step.label)).toEqual(ADVICE_PLAN.map((p) => p.label));
    // Chỉ bước "Hiểu nhu cầu" của tư vấn đã bắt đầu; các bước sau chưa làm (không "xong" nhờ bước của lượt kiểm cũ).
    expect(rows.map((r) => r.status)).toEqual(["running", "pending", "pending", "pending"]);
    expect(rows[0].children.map((c) => c.label)).toEqual(["Đọc nhu cầu của bạn"]);
  });
});
