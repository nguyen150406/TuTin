import { WARM_EXAMPLES } from "@/lib/ui/examples";
import { startCheck, type StartDeps } from "./service";
import { checkStore } from "./store";

// Làm nóng cache cho ví dụ Thử nhanh (gọi bởi workflow dinh-ky.yml): còn cache 24h thì runner trả ngay, không tốn gì;
// hết hạn thì chạy lại một lượt. Chạy lần lượt (Groq gói free giới hạn token mỗi phút).

export type WarmResult = { url: string; status: string; cached: boolean; ms: number };

/** Nghỉ giữa hai lượt phải chạy agent: Groq gói free tính token theo phút, chạy dồn thì người dùng thật đang kiểm sẽ gặp 429. */
export const WARM_PAUSE_MS = 45_000;

export async function warmExamples(
  deps: StartDeps = {},
  urls = WARM_EXAMPLES.map((e) => e.url),
  timeoutMs = 120_000,
  pauseMs = WARM_PAUSE_MS,
): Promise<WarmResult[]> {
  const out: WarmResult[] = [];
  for (const url of urls) {
    const prev = out.at(-1);
    if (prev && !prev.cached && pauseMs > 0) await new Promise((r) => setTimeout(r, pauseMs));
    const t0 = Date.now();
    const started = await startCheck({ input: url }, deps);
    if ("error" in started) {
      out.push({ url, status: started.error.code, cached: false, ms: Date.now() - t0 });
      continue;
    }
    await Promise.race([started.done, new Promise((r) => setTimeout(r, timeoutMs))]);
    const events = (deps.store ?? checkStore).get(started.record.id)?.events ?? [];
    const accepted = events.find((e) => e.event === "accepted");
    const result = events.find((e) => e.event === "result");
    const error = events.find((e) => e.event === "error");
    const cached = events.some((e) => e.event === "step" && /gần đây/.test(e.data.label));
    out.push({ url, status: result ? "result" : error?.event === "error" ? error.data.code : accepted ? "timeout" : "unknown", cached, ms: Date.now() - t0 });
  }
  console.log(JSON.stringify({ msg: "warm_examples", results: out.map((r) => ({ status: r.status, cached: r.cached, ms: r.ms })) }));
  return out;
}
