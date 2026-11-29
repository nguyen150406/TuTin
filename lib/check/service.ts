import { z } from "zod";
import { isAdviceRequest, runAdvice } from "@/lib/agent/advice";
import { runCheck, type RunDeps, type RunOutcome } from "@/lib/agent/runner";
import { getDb } from "@/lib/db";
import { env } from "@/lib/env";
import { dbLimitStore, gate, memoryLimitStore, type Client, type LimitConfig, type LimitStore } from "@/lib/limits";
import { estimateCost } from "@/lib/limits/cost";
import { createLlm, type LlmClient } from "@/lib/llm";
import type { CheckEvent } from "@/lib/schema/events";
import { rememberEvidence } from "./evidence";
import { defaultRepo, type CheckRepo } from "./repo";
import { checkStore, type CheckRecord, type CheckStore } from "./store";

// Điểm vào một lượt kiểm (SAA-26, SAA-13): tạo / mở lại bản ghi, chạy runner ở nền, phát sự kiện vào kho,
// lưu vào Postgres khi lượt dừng (nếu có DATABASE_URL).
// Lượt chạy KHÔNG phụ thuộc kết nối của client: mất kết nối thì runner vẫn chạy và lưu kết quả,
// client lấy lại bằng GET /api/check/[id] (docs/02 mục 8).

export const CheckRequest = z.union([
  z.object({ input: z.string().trim().min(1).max(2000) }),
  z.object({ check_id: z.uuid(), answer: z.string().trim().min(1).max(200) }),
]);
export type CheckRequest = z.infer<typeof CheckRequest>;

export type StartDeps = {
  store?: CheckStore;
  /** null = không dùng DB (test); bỏ trống = theo DATABASE_URL. */
  repo?: CheckRepo | null;
  llm?: () => LlmClient;
  run?: typeof runCheck;
  runDeps?: Omit<RunDeps, "llm">;
  /** Giới hạn lượt / hạn mức chi (SAA-46). null = tắt (test); bỏ trống = DB nếu có, không thì bộ nhớ. */
  limits?: LimitStore | null;
  limitConfig?: LimitConfig;
  /** Người gọi (IP đã băm / mã giám khảo) – route tính từ request. */
  client?: Client;
};

export type Started = { record: CheckRecord; done: Promise<void> } | { error: { status: number; code: string; message: string } };

export { defaultRepo };

const g = globalThis as unknown as { __tutinLimits?: LimitStore };

export function defaultLimitStore(): LimitStore {
  const db = getDb();
  if (db) return dbLimitStore(db);
  g.__tutinLimits ??= memoryLimitStore();
  return g.__tutinLimits;
}

function defaultLimitConfig(): LimitConfig {
  const e = env();
  return { perIp: e.CHECKS_PER_IP_PER_DAY, perCode: e.CHECKS_PER_CODE_PER_DAY, capUsd: e.DAILY_SPEND_CAP_USD };
}

export async function startCheck(req: CheckRequest, deps: StartDeps = {}): Promise<Started> {
  const store = deps.store ?? checkStore;
  const repo = deps.repo === null ? undefined : (deps.repo ?? defaultRepo());
  let record: CheckRecord | undefined;
  if ("input" in req) record = store.create(req.input);
  else {
    record = store.resume(req.check_id, req.answer);
    if (!record && repo) {
      // Server đã khởi động lại giữa lúc hỏi và lúc trả lời: lấy từ DB.
      const saved = await repo.load(req.check_id).catch(() => undefined);
      if (saved?.status === "ask") {
        store.hydrate(saved);
        record = store.resume(req.check_id, req.answer);
      }
    }
    if (!record) return { error: { status: 404, code: "khong_tim_thay", message: "Không tìm thấy lượt kiểm đang chờ trả lời" } };
  }
  const r = record;
  const limits = deps.limits === null ? undefined : (deps.limits ?? defaultLimitStore());
  const gated = limits ? await gate(limits, deps.client ?? {}, deps.limitConfig ?? defaultLimitConfig()) : undefined;
  const emit = (e: CheckEvent) => store.append(r.id, e);
  emit({ event: "accepted", data: { check_id: r.id, cached: false } });

  // Chạy nền: lỗi bất ngờ vẫn kết thúc luồng bằng error + done.
  const done = (async () => {
    let out: RunOutcome | undefined;
    try {
      const llm = (deps.llm ?? createLlm)();
      const cache = repo ? (key: string) => repo.findCached(key).then((h) => h?.result) : undefined;
      // Câu tư vấn ("cần mua X khoảng Y tiền", SAA-33): không có cache, nên hết lượt thì báo luôn.
      const advice = !r.answer && isAdviceRequest(r.input);
      if (advice && gated?.cacheOnly) {
        emit({ event: "error", data: gated.cacheOnly });
        emit({ event: "done", data: {} });
      } else if (advice) out = await runAdvice(r.input, emit, { ...deps.runDeps, llm });
      else out = await (deps.run ?? runCheck)({ text: r.input, nameHint: r.answer }, emit, { cache, cacheOnly: gated?.cacheOnly, ...deps.runDeps, llm });
      if (out) log(r.id, out, gated?.cacheOnly?.code);
    } catch (e) {
      console.error(JSON.stringify({ msg: "check_failed", check_id: r.id, error: e instanceof Error ? e.message : String(e) }));
      emit({ event: "error", data: { code: "loi_he_thong", message: "Có lỗi hệ thống, bạn thử lại sau nhé" } });
      emit({ event: "done", data: {} });
    }
    if (gated && limits) {
      // Lượt không gọi model / không tìm kiếm (cache, hỏi tên, link lỗi) thì trả lại lượt.
      const ran = Boolean(out && (out.rounds > 0 || out.searches > 0));
      await gated.release(ran);
      if (out && (ran || out.cached)) {
        await limits
          .record(gated.day, {
            checks: ran ? 1 : 0,
            cachedChecks: out.cached ? 1 : 0,
            tokensIn: out.usage.input_tokens,
            tokensOut: out.usage.output_tokens,
            searches: out.searches,
            costUsd: estimateCost(out.usageByModel, out.searches),
          })
          .catch((e) => console.error(JSON.stringify({ msg: "usage_record_failed", error: e instanceof Error ? e.message : String(e) })));
      }
    }
    if (out?.evidence) rememberEvidence(r.id, out.evidence);
    if (repo) {
      maybePurgeEvidence(repo);
      const res = out?.result;
      await repo
        .save(r, {
          cacheKey: out?.cacheKey,
          // Chỉ dùng lại kết quả agent chạy đủ: không dở, có kết luận, không phải bản lấy từ cache.
          cacheable: Boolean(res && !res.partial && res.verdict !== "chua_du_du_lieu" && !out?.cached),
          trace: out?.trace,
          durationMs: out?.ms,
          rounds: out?.rounds,
          tokensIn: out?.usage.input_tokens,
          tokensOut: out?.usage.output_tokens,
          evidence: out?.evidence,
        })
        .catch((e) => console.error(JSON.stringify({ msg: "check_save_failed", check_id: r.id, error: e instanceof Error ? e.message : String(e) })));
    }
  })();
  return { record: r, done };
}

let lastPurge = 0;
/** Xóa bằng chứng quá 24 giờ, tối đa mỗi giờ một lần (chưa có cron – SAA-34 sẽ có). */
function maybePurgeEvidence(repo: CheckRepo, now = Date.now()): void {
  if (now - lastPurge < 3600_000) return;
  lastPurge = now;
  repo
    .purgeEvidence()
    .then((n) => n && console.log(JSON.stringify({ msg: "evidence_purged", rows: n })))
    .catch((e) => console.error(JSON.stringify({ msg: "evidence_purge_failed", error: e instanceof Error ? e.message : String(e) })));
}

function log(id: string, out: RunOutcome, limited?: string): void {
  // Log một dòng JSON cho Render. Không ghi chữ người dùng.
  console.log(
    JSON.stringify({
      msg: "check_done",
      check_id: id,
      status: out.status,
      verdict: out.result?.verdict,
      partial: out.result?.partial,
      cached: out.cached ?? false,
      submitted: out.submitted,
      rounds: out.rounds,
      tool_calls: out.toolCalls,
      ms: out.ms,
      tokens_in: out.usage.input_tokens,
      tokens_out: out.usage.output_tokens,
      searches: out.searches,
      cost_usd: Number(estimateCost(out.usageByModel, out.searches).toFixed(5)),
      limited,
      notes: out.notes.length,
      error: out.error,
      trace: out.trace,
    }),
  );
}
