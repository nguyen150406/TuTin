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

/** Chờ bản ghi lưu DB tối đa chừng này trước khi gửi "done" (DB treo thì vẫn kết thúc luồng). */
const HOLD_MAX_MS = 5_000;

/**
 * holdDone: mốc bản ghi cuối đã lưu DB (startCheck().saved). Vercel nhiều máy chủ: luồng đứt sau kết quả thì client hỏi lại,
 * rồi hỏi tiếp / chia sẻ / canh giá – các request đó có thể rơi vào máy khác chỉ đọc được DB → chỉ gửi "done" khi DB đã có
 * bản cuối (trừ lượt dừng ở câu hỏi, xem bên dưới).
 */
export function checkStream(
  store: CheckStore,
  id: string,
  opts: { signal?: AbortSignal; pingMs?: number; holdDone?: Promise<unknown>; holdMaxMs?: number } = {},
): ReadableStream<Uint8Array> {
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
      let finishing = false;
      const send = (e: CheckEvent) => {
        if (closed || finishing) return;
        // Dừng ở câu hỏi thì không chờ: giao diện coi "done" tới sau khi người dùng đã bấm trả lời là luồng mới kết thúc
        // sớm; câu trả lời rơi vào máy khác đã có bước đọc lại DB (lib/check/service.ts).
        if (e.event === "done" && opts.holdDone && store.get(id)?.status !== "ask") {
          finishing = true;
          let timer: ReturnType<typeof setTimeout> | undefined;
          const cap = new Promise((ok) => (timer = setTimeout(ok, opts.holdMaxMs ?? HOLD_MAX_MS)));
          void Promise.race([opts.holdDone.catch(() => {}), cap]).then(() => {
            clearTimeout(timer);
            if (closed) return;
            controller.enqueue(enc.encode(encodeEvent(e)));
            close();
          });
          return;
        }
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
