import { z } from "zod";
import { isAdviceRequest, runAdvice } from "@/lib/agent/advice";
import { runCheck, type RunDeps, type RunOutcome } from "@/lib/agent/runner";
import { routeByRules, runCase, type Route } from "@/lib/agents/orchestrator";
import type { AgentServices } from "@/lib/agents/types";
import { countActive, familyEnabled, familyStore, serverSecret } from "@/lib/family";
import { OwnerKey } from "@/lib/family/service";
import { Platform } from "@/lib/schema/check";
import { scanPii } from "@/lib/services/pii";
import { getDb } from "@/lib/db";
import { ProfileSchema } from "@/lib/personal/profile";
import { IMAGE_ONLY_INPUT } from "@/lib/ui/image";
import { env } from "@/lib/env";
import { dbLimitStore, gate, memoryLimitStore, type Client, type LimitConfig, type LimitStore } from "@/lib/limits";
import { estimateCost } from "@/lib/limits/cost";
import { createLlm, UnavailableLlm, type LlmClient } from "@/lib/llm";
import type { CheckEvent } from "@/lib/schema/events";
import { getCheckEvidence, rememberEvidence } from "./evidence";
import { defaultRepo, latestRecord, type CheckRepo, type SaveExtra } from "./repo";
import { checkStore, type CheckRecord, type CheckStore } from "./store";
import { errorText, traceForLog } from "@/lib/log";

// Điểm vào một lượt kiểm (SAA-26, SAA-13): tạo / mở lại bản ghi, chạy runner ở nền, phát sự kiện vào kho,
// lưu vào Postgres khi lượt dừng (nếu có DATABASE_URL).
// Lượt chạy KHÔNG phụ thuộc kết nối của client: mất kết nối thì runner vẫn chạy và lưu kết quả,
// client lấy lại bằng GET /api/check/[id] (docs/02 mục 8).

/** Gợi ý từ form chế độ bảo vệ (người dùng tự điền, không xác minh) – lib/agents/types.ts CaseHints. */
export const CaseHintsSchema = z.object({
  task: z.enum(["auto", "thanh_toan", "sau_mua", "gia_dinh"]).optional(),
  for_relative: z.boolean().optional(),
  order_paid: z.boolean().optional(),
  expected_name: z.string().trim().min(1).max(80).optional(),
  platform: Platform.optional(),
  received_at: z.iso.date().optional(),
  return_days: z.number().int().min(1).max(365).optional(),
  family_owner: OwnerKey.optional(),
});

/**
 * Ảnh chụp màn hình đã nén trên trình duyệt (F4, ≤ 1 MB): data URI jpeg / png / webp.
 * Chỉ truyền cho runner trong bộ nhớ: không lưu vào bản ghi, DB hay log.
 */
export const ImageDataUri = z
  .string()
  .max(1_500_000)
  .regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/);


export const CheckRequest = z.union([
  z
    .object({
      input: z.string().trim().max(4000).default(""),
      /** Payload mã QR đã giải mã TRÊN TRÌNH DUYỆT (ảnh không gửi lên server). */
      qr: z.array(z.string().trim().min(1).max(1000)).max(3).optional(),
      hints: CaseHintsSchema.optional(),
      image: ImageDataUri.optional(),
      /** Hồ sơ trên máy (F6), chỉ gửi kèm câu tư vấn; chỉ truyền cho agent, không lưu, không log. */
      profile: ProfileSchema.optional(),
    })
    .refine((v) => v.input.length > 0 || (v.qr?.length ?? 0) > 0 || Boolean(v.image), { message: "Cần chữ, mã QR hoặc ảnh" }),
  z.object({ check_id: z.uuid(), answer: z.string().trim().min(1).max(200), profile: ProfileSchema.optional() }),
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
  /** Service cho các agent chế độ bảo vệ (test thay được). Bỏ trống = theo biến môi trường. */
  services?: AgentServices;
  runCase?: typeof runCase;
  /** Chế độ tư vấn (test thay được). */
  advise?: typeof runAdvice;
  /** Lưu tiến trình vào DB tối đa mỗi bấy nhiêu ms trong lúc chạy (máy chủ khác đọc được). Mặc định 4 giây. */
  snapshotMs?: number;
};

/** Service xác định mà các agent được gọi, cấu hình theo biến môi trường (Data Strategy mục 15). */
export function defaultServices(): AgentServices {
  const e = env();
  return {
    lookup: { enabled: e.CASSO_LOOKUP_ENABLED, accessToken: e.CASSO_ACCESS_TOKEN },
    scamProvider: { enabled: e.SCAM_PROVIDER_ENABLED },
    urlReputation: { provider: e.URL_REPUTATION_PROVIDER, apiKey: e.GOOGLE_API_KEY },
    fingerprintSecret: serverSecret(),
    searchCredits: e.SEARCH_MAX_CREDITS_PER_SESSION,
    searchRounds: e.SEARCH_MAX_ROUNDS,
    familyActiveLinks: familyEnabled() ? (key) => countActive(key, { store: familyStore(), secret: serverSecret() }) : undefined,
  };
}

const RESUME_LOADS = 4;
const RESUME_RETRY_MS = 400;
const SNAPSHOT_MS = 4_000;

/**
 * done: lượt chạy xong hẳn (đã lưu DB, ghi hạn mức) – route giữ máy chủ bằng after() tới lúc này.
 * saved: bản ghi cuối (kết quả / câu hỏi / lỗi) đã nằm trong DB – luồng SSE chờ mốc này mới gửi "done".
 */
export type Started = { record: CheckRecord; done: Promise<void>; saved: Promise<void> } | { error: { status: number; code: string; message: string } };

export { defaultRepo };

const g = globalThis as unknown as { __tutinLimits?: LimitStore };

/** Hàng đợi lưu DB của từng lượt trên máy chủ này (lần lưu sau chỉ chạy khi lần trước xong). */
const saveQueues = new Map<string, Promise<void>>();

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
  let route: Route | undefined;
  const image = "input" in req ? req.image : undefined;
  if ("input" in req && image) {
    // Ảnh chụp màn hình (F4) luôn vào luồng thẩm định sản phẩm; bản ghi chỉ giữ chữ người dùng gõ như lượt thẩm định thường.
    record = store.create(req.input || IMAGE_ONLY_INPUT);
  } else if ("input" in req) {
    // Orchestrator định tuyến bằng luật trước (đồng bộ): lượt bảo vệ (tin nhắn, QR, đơn hàng) chỉ lưu chữ ĐÃ CHE PII.
    route = routeByRules(req.input, req.hints ?? {}, req.qr?.length ?? 0);
    const isCase = route.kind === "case" || route.kind === "ambiguous";
    record = store.create(isCase ? scanPii(req.input).masked || "(mã QR)" : req.input);
  } else {
    // Vercel nhiều máy chủ: bản "đang hỏi" trong bộ nhớ máy này có thể đã cũ (câu trả lời trước chạy tiếp ở máy khác rồi
    // tư vấn hỏi câu thứ hai) → lấy bản mới nhất trong DB, không thì mất câu trả lời trước.
    const mem = store.get(req.check_id);
    if (repo && mem?.status === "ask") {
      const latest = await latestRecord(req.check_id, store, repo);
      if (latest && latest !== mem) store.hydrate(latest);
    }
    record = store.resume(req.check_id, req.answer);
    const live = record ? undefined : store.get(req.check_id);
    // Bấm trả lời hai lần liền (người lớn tuổi hay chạm hai lần): lượt trả lời đầu đang chạy trên máy này, DB vẫn ghi
    // "chờ trả lời" vì chỉ lưu khi lượt dừng → không nạp lại từ DB để chạy lượt thứ hai, chỉ theo dõi lượt đang chạy.
    if (live?.status === "running") return { record: live, done: Promise.resolve(), saved: Promise.resolve() };
    if (!record && repo) {
      // Server đã khởi động lại, hoặc (Vercel) câu trả lời rơi vào máy chủ khác: lấy từ DB. Máy chủ hỏi lưu bản ghi ngay sau
      // khi gửi câu hỏi, nên người bấm nhanh có thể tới trước bản lưu (DB chưa có, hoặc mới có bản "đang chạy" lưu lúc bắt đầu)
      // → đọc lại vài lần trước khi báo không tìm thấy.
      let saved: CheckRecord | undefined;
      for (let i = 0; i < RESUME_LOADS && (!saved || saved.status === "running"); i++) {
        if (i) await new Promise((ok) => setTimeout(ok, RESUME_RETRY_MS));
        saved = await repo.load(req.check_id).catch(() => undefined);
      }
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
  // Lưu DB theo hàng đợi (lần sau chỉ chạy khi lần trước xong, nên bản cũ không đè bản mới): bản "đang chạy" lúc bắt đầu,
  // tiến trình mỗi vài giây, bản cuối. Vercel chạy nhiều máy chủ: luồng của người dùng đứt (chuyển app, mạng chập chờn) thì
  // lần hỏi lại có thể rơi vào máy khác – máy đó đọc DB thấy lượt đang chạy thay vì báo "Lượt kiểm này đã hết hạn".
  // Hàng đợi theo id lượt: lượt trả lời trên cùng máy xếp sau bản lưu còn dở của lượt hỏi.
  const persist = (extra?: SaveExtra): Promise<void> => {
    if (!repo) return Promise.resolve();
    const next = (saveQueues.get(r.id) ?? Promise.resolve()).then(() =>
      repo.save(r, extra).catch((e) => console.error(JSON.stringify({ msg: "check_save_failed", check_id: r.id, error: errorText(e) }))),
    );
    saveQueues.set(r.id, next);
    void next.then(() => {
      if (saveQueues.get(r.id) === next) saveQueues.delete(r.id);
    });
    return next;
  };
  const snapshotMs = deps.snapshotMs ?? SNAPSHOT_MS;
  let lastSnapshot = Date.now();
  const emit = (e: CheckEvent) => {
    store.append(r.id, e);
    if (repo && e.event !== "done" && Date.now() - lastSnapshot >= snapshotMs) {
      lastSnapshot = Date.now();
      void persist();
    }
  };
  store.append(r.id, { event: "accepted", data: { check_id: r.id, cached: false } });
  void persist();
  let markSaved = () => {};
  const saved = new Promise<void>((ok) => (markSaved = ok));

  // Chạy nền: lỗi bất ngờ vẫn kết thúc luồng bằng error + done.
  const done = (async () => {
    let out: RunOutcome | undefined;
    // Lượt tư vấn (kể cả lượt mới hỏi lại ngân sách, chưa có kết quả) ghi log là tu_van.
    let adviceRan = false;
    try {
      const isCaseRoute = route?.kind === "case" || route?.kind === "ambiguous";
      let llm: LlmClient;
      try {
        llm = (deps.llm ?? createLlm)();
      } catch (e) {
        // Lượt bảo vệ vẫn chạy được bằng luật khi chưa cấu hình LLM; luồng thẩm định giữ hành vi cũ (báo lỗi).
        if (!isCaseRoute) throw e;
        llm = new UnavailableLlm("none", e instanceof Error ? e.message : "Chưa cấu hình LLM");
      }
      // Nhớ id lượt gốc khi trả kết quả từ cache, để chép bằng chứng của lượt đó (hỏi tiếp F2 cần bằng chứng).
      let cachedFrom: string | undefined;
      const cache = repo
        ? (key: string) =>
            repo.findCached(key).then((h) => {
              cachedFrom = h?.id;
              return h?.result;
            })
        : undefined;
      // Câu tư vấn ("cần mua X khoảng Y tiền", SAA-33) và lượt bảo vệ: không có cache, nên hết lượt thì báo luôn.
      // Câu tư vấn chỉ đi qua runAdvice, nên câu trả lời của lượt tư vấn luôn là trả lời câu TuTin hỏi lại (F6).
      // Lượt gõ loại hàng chung đã được chuyển sang tư vấn rồi hỏi ngân sách / mục đích: câu trả lời vẫn đi tư vấn.
      const lastAsk = r.events.findLast((e) => e.event === "ask");
      const adviceAsk = lastAsk?.event === "ask" && (lastAsk.data.kind === "ngan_sach" || lastAsk.data.kind === "nhu_cau");
      const advice = !image && (isAdviceRequest(r.input) || (Boolean(r.answer) && adviceAsk));
      const answers = r.answer ? r.answer.split("\n") : [];
      // Bước và mục kế hoạch của tư vấn mang tiền tố "a" để không đè / không gộp với bước cùng mã của lượt kiểm một món
      // (khi chuyển sang tư vấn giữa chừng): màn tiến trình gộp bước theo plan_step_id, cùng "p1…p4" thì tư vấn hiện "xong" sẵn.
      const pre = (id: string) => `a${id}`;
      const adviceEmit = (e: CheckEvent) =>
        emit(
          e.event === "step"
            ? { ...e, data: { ...e.data, id: pre(e.data.id), plan_step_id: e.data.plan_step_id && pre(e.data.plan_step_id) } }
            : e.event === "plan"
              ? { ...e, data: { steps: e.data.steps.map((x) => ({ ...x, id: pre(x.id) })) } }
              : e,
        );
      const advise = (a: string[]) => {
        adviceRan = true;
        return (deps.advise ?? runAdvice)(r.input, adviceEmit, { ...deps.runDeps, llm }, { answers: a, profile: req.profile });
      };
      const caseRoute = route?.kind === "case" || route?.kind === "ambiguous" ? route : undefined;
      if ((advice || caseRoute) && gated?.cacheOnly) {
        emit({ event: "error", data: gated.cacheOnly });
        emit({ event: "done", data: {} });
      } else if (caseRoute && "input" in req) {
        // Chữ thô chỉ sống trong bộ nhớ của lượt chạy; Orchestrator tự che trước khi gửi LLM / tìm kiếm.
        out = await (deps.runCase ?? runCase)(
          { raw: req.input, qrs: req.qr ?? [], hints: req.hints ?? {}, route: caseRoute },
          emit,
          { ...deps.runDeps, llm, cache, services: deps.services ?? defaultServices() },
        );
      } else if (advice) out = await advise(answers);
      else {
        // Có ảnh: runner nhận chữ người dùng gõ (có thể rỗng) và ảnh; ảnh hết tồn tại khi lượt chạy xong.
        const text = image && "input" in req ? req.input : r.input;
        out = await (deps.run ?? runCheck)({ text, nameHint: answers.at(-1), image }, emit, { cache, cacheOnly: gated?.cacheOnly, ...deps.runDeps, llm });
        // Lượt "lọc tên" thấy người dùng chỉ gõ một loại hàng ("áo nam") → tư vấn vài lựa chọn thay vì kiểm một món ngẫu nhiên.
        if (out.status === "advise") {
          const first = out;
          const next = await advise([]);
          out = {
            ...next,
            usage: { input_tokens: first.usage.input_tokens + next.usage.input_tokens, output_tokens: first.usage.output_tokens + next.usage.output_tokens },
            rounds: first.rounds + next.rounds,
            searches: first.searches + next.searches,
            ms: first.ms + next.ms,
            trace: [...first.trace, ...next.trace],
          };
        }
      }
      if (out?.cached && !out.evidence && cachedFrom) out.evidence = (await getCheckEvidence(cachedFrom, { repo: repo ?? null })) ?? undefined;
      if (out) log(r.id, out, gated?.cacheOnly?.code, adviceRan);
    } catch (e) {
      console.error(JSON.stringify({ msg: "check_failed", check_id: r.id, error: errorText(e) }));
      emit({ event: "error", data: { code: "loi_he_thong", message: "Có lỗi hệ thống, bạn thử lại sau nhé" } });
      emit({ event: "done", data: {} });
    }
    if (out?.evidence) rememberEvidence(r.id, out.evidence);
    const res = out?.result;
    await persist({
      cacheKey: out?.cacheKey,
      // Chỉ dùng lại kết quả agent chạy đủ: không dở, có kết luận, không phải bản lấy từ cache.
      cacheable: Boolean(res && !res.partial && res.verdict !== "chua_du_du_lieu" && !out?.cached),
      trace: out?.trace,
      durationMs: out?.ms,
      rounds: out?.rounds,
      tokensIn: out?.usage.input_tokens,
      tokensOut: out?.usage.output_tokens,
      evidence: out?.evidence,
    });
    markSaved();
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
          .catch((e) => console.error(JSON.stringify({ msg: "usage_record_failed", error: errorText(e) })));
      }
    }
    // Chờ luôn việc dọn bằng chứng (after() giữ máy chủ tới khi done xong; không chờ thì Vercel có thể đóng băng giữa chừng).
    if (repo) await maybePurgeEvidence(repo);
  })().finally(markSaved);
  return { record: r, done, saved };
}

let lastPurge = 0;
/** Xóa bằng chứng quá 24 giờ, tối đa mỗi giờ một lần trên mỗi máy chủ (chưa có cron – SAA-34 sẽ có). */
async function maybePurgeEvidence(repo: CheckRepo, now = Date.now()): Promise<void> {
  if (now - lastPurge < 3600_000) return;
  lastPurge = now;
  await repo
    .purgeEvidence()
    .then((n) => n && console.log(JSON.stringify({ msg: "evidence_purged", rows: n })))
    .catch((e) => console.error(JSON.stringify({ msg: "evidence_purge_failed", error: errorText(e) })));
}

function log(id: string, out: RunOutcome, limited?: string, advice = false): void {
  // Log một dòng JSON cho Render. Không ghi chữ người dùng.
  console.log(
    JSON.stringify({
      msg: "check_done",
      check_id: id,
      status: out.status,
      verdict: out.result?.verdict ?? out.case?.verdict,
      mode: out.case ? "bao_ve" : out.advice || advice ? "tu_van" : "tham_dinh",
      agents: out.case?.agents,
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
      // Trace đầy đủ nằm trong bảng checks (trang /quan-tri); log bỏ phần trong ngoặc kép (nhu cầu người dùng gõ).
      trace: traceForLog(out.trace),
    }),
  );
}
