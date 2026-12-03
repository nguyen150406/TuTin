import { encodeEvent, type CheckEvent } from "@/lib/schema/events";
import type { CheckStore } from "./store";

// Luồng text/event-stream cho một lượt kiểm (docs/02 mục 8): phát lại sự kiện đã có, rồi theo dõi
// tới "done". Client ngắt kết nối chỉ hủy theo dõi, không dừng lượt chạy.

export const SSE_HEADERS = {
  "Content-Type": "text/event-stream; charset=utf-8",
  "Cache-Control": "no-cache, no-transform",
  "X-Accel-Buffering": "no",
  Connection: "keep-alive",
} as const;

export function checkStream(store: CheckStore, id: string, opts: { signal?: AbortSignal; pingMs?: number } = {}): ReadableStream<Uint8Array> {
  const enc = new TextEncoder();
  let cleanup = () => {};
  return new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      const close = () => {
        if (closed) return;
        closed = true;
        cleanup();
        try {
          controller.close();
        } catch {
          /* đã đóng */
        }
      };
      const send = (e: CheckEvent) => {
        if (closed) return;
        controller.enqueue(enc.encode(encodeEvent(e)));
        if (e.event === "done") close();
      };

      // Phát lại + đăng ký trong cùng một nhịp (không await ở giữa) nên không lỡ sự kiện nào.
      const record = store.get(id);
      const unsubscribe = store.subscribe(id, send);
      const ping = setInterval(() => !closed && controller.enqueue(enc.encode(": ping\n\n")), opts.pingMs ?? 15_000);
      const onAbort = () => close();
      opts.signal?.addEventListener("abort", onAbort);
      cleanup = () => {
        unsubscribe();
        clearInterval(ping);
        opts.signal?.removeEventListener("abort", onAbort);
      };
      // Trả lời câu hỏi (cùng check_id): chỉ phát lại từ lần "accepted" mới nhất, không phát lại câu hỏi và "done" cũ.
      const events = record?.events ?? [];
      const from = events.findLastIndex((e) => e.event === "accepted");
      for (const e of from > 0 ? events.slice(from) : events) send(e);
      if (!record) close();
    },
    cancel() {
      cleanup();
    },
  });
}
