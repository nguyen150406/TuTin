import { z } from "zod";
import { runCheck, type RunDeps } from "@/lib/agent/runner";
import { createLlm, type LlmClient } from "@/lib/llm";
import type { CheckEvent } from "@/lib/schema/events";
import { checkStore, type CheckRecord, type CheckStore } from "./store";

// Điểm vào một lượt kiểm (SAA-26): tạo / mở lại bản ghi, chạy runner ở nền, phát sự kiện vào kho.
// Lượt chạy KHÔNG phụ thuộc kết nối của client: mất kết nối thì runner vẫn chạy và lưu kết quả,
// client lấy lại bằng GET /api/check/[id] (docs/02 mục 8).

export const CheckRequest = z.union([
  z.object({ input: z.string().trim().min(1).max(2000) }),
  z.object({ check_id: z.uuid(), answer: z.string().trim().min(1).max(200) }),
]);
export type CheckRequest = z.infer<typeof CheckRequest>;

export type StartDeps = {
  store?: CheckStore;
  llm?: () => LlmClient;
  run?: typeof runCheck;
  runDeps?: Omit<RunDeps, "llm">;
};

export type Started = { record: CheckRecord } | { error: { status: number; code: string; message: string } };

export function startCheck(req: CheckRequest, deps: StartDeps = {}): Started {
  const store = deps.store ?? checkStore;
  let record: CheckRecord | undefined;
  if ("input" in req) record = store.create(req.input);
  else {
    record = store.resume(req.check_id, req.answer);
    if (!record) return { error: { status: 404, code: "khong_tim_thay", message: "Không tìm thấy lượt kiểm đang chờ trả lời" } };
  }
  const r = record;
  const emit = (e: CheckEvent) => store.append(r.id, e);
  emit({ event: "accepted", data: { check_id: r.id, cached: false } });

  // Chạy nền: lỗi bất ngờ vẫn kết thúc luồng bằng error + done.
  void (async () => {
    try {
      const llm = (deps.llm ?? createLlm)();
      const out = await (deps.run ?? runCheck)({ text: r.input, nameHint: r.answer }, emit, { ...deps.runDeps, llm });
      log(r.id, out);
    } catch (e) {
      console.error(JSON.stringify({ msg: "check_failed", check_id: r.id, error: e instanceof Error ? e.message : String(e) }));
      emit({ event: "error", data: { code: "loi_he_thong", message: "Có lỗi hệ thống, bạn thử lại sau nhé" } });
      emit({ event: "done", data: {} });
    }
  })();
  return { record: r };
}

function log(id: string, out: Awaited<ReturnType<typeof runCheck>>): void {
  // Log một dòng JSON cho Render (SAA-13 ghi vào check_steps). Không ghi chữ người dùng.
  console.log(
    JSON.stringify({
      msg: "check_done",
      check_id: id,
      status: out.status,
      verdict: out.result?.verdict,
      partial: out.result?.partial,
      submitted: out.submitted,
      rounds: out.rounds,
      tool_calls: out.toolCalls,
      ms: out.ms,
      tokens_in: out.usage.input_tokens,
      tokens_out: out.usage.output_tokens,
      notes: out.notes.length,
      error: out.error,
      trace: out.trace,
    }),
  );
}
