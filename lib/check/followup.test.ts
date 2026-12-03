import { describe, expect, it } from "vitest";
import type { CheckEvidence } from "@/lib/agent/ledger";
import type { runCheck } from "@/lib/agent/runner";
import type { ChatResponse, LlmClient } from "@/lib/llm";
import { memoryLimitStore, vnDay, type DayUsage } from "@/lib/limits";
import { SAMPLE_NEN_MUA } from "@/lib/schema/fixtures";
import { getCheckEvidence } from "./evidence";
import { askFollowup, HOI_PER_IP_PER_DAY } from "./followup";
import type { CheckRepo } from "./repo";
import { startCheck } from "./service";
import { CheckStore } from "./store";

const EVIDENCE: CheckEvidence = { pages: [{ url: SAMPLE_NEN_MUA.sources[0].url, text: "Giá đang bán, bảo hành 12 tháng", fetched_at: SAMPLE_NEN_MUA.sources[0].fetched_at }], structured: [] };

function answeringLlm(answer = "Bảo hành 12 tháng."): () => LlmClient {
  return () => ({
    provider: "gemini",
    model: "gemini-test",
    parallelTools: true,
    async chat(): Promise<ChatResponse> {
      return {
        message: { role: "assistant", content: "", tool_calls: [{ id: "c1", name: "tra_loi", arguments: JSON.stringify({ answer, source_urls: [SAMPLE_NEN_MUA.sources[0].url] }) }] },
        stop: "tool_calls",
        usage: { input_tokens: 800, output_tokens: 50 },
        model: "gemini-test",
        ms: 1,
      };
    },
  });
}

/** Kho có sẵn một lượt đã xong với kết quả thẩm định. */
function storeWithResult(): { store: CheckStore; id: string } {
  const store = new CheckStore();
  const r = store.create("https://tiki.vn/x-p1.html");
  store.append(r.id, { event: "result", data: SAMPLE_NEN_MUA });
  store.append(r.id, { event: "done", data: {} });
  return { store, id: r.id };
}

const base = (store: CheckStore, extra: Partial<Parameters<typeof askFollowup>[2]> = {}) => ({
  store,
  repo: null,
  llm: answeringLlm(),
  evidence: async () => EVIDENCE,
  limits: null,
  ...extra,
});

describe("askFollowup (F2, POST /api/check/[id]/hoi)", () => {
  it("trả lời câu hỏi, ghi chi phí (không tính là một lượt kiểm)", async () => {
    const { store, id } = storeWithResult();
    const limits = memoryLimitStore();
    const recorded: DayUsage[] = [];
    const spy = { ...limits, record: async (d: string, u: DayUsage) => (recorded.push(u), limits.record(d, u)) };
    const r = await askFollowup(id, { question: "Bảo hành bao lâu?" }, base(store, { limits: spy, client: { ipHash: "abc" } }));
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ answer: "Bảo hành 12 tháng.", sources: [{ url: SAMPLE_NEN_MUA.sources[0].url }] });
    expect(recorded).toHaveLength(1);
    expect(recorded[0]).toMatchObject({ checks: 0, cachedChecks: 0, tokensIn: 800, tokensOut: 50 });
    expect(recorded[0].costUsd).toBeGreaterThan(0);
  });

  it("câu hỏi sai mẫu → 400; không có lượt / không phải kết quả thẩm định → 404", async () => {
    const { store, id } = storeWithResult();
    expect((await askFollowup(id, { question: "" }, base(store))).status).toBe(400);
    expect((await askFollowup(crypto.randomUUID(), { question: "x" }, base(store))).status).toBe(404);
    expect((await askFollowup("khong-phai-uuid", { question: "x" }, base(store))).status).toBe(404);
    const running = store.create("https://tiki.vn/y");
    expect((await askFollowup(running.id, { question: "x" }, base(store))).status).toBe(404);
  });

  it("bằng chứng đã quá 24 giờ → 410 het_han (giao diện đổi sang Kiểm tra lại)", async () => {
    const { store, id } = storeWithResult();
    const r = await askFollowup(id, { question: "x" }, base(store, { evidence: async () => null }));
    expect(r.status).toBe(410);
    expect(r.body).toMatchObject({ code: "het_han" });
  });

  it(`mỗi IP tối đa ${HOI_PER_IP_PER_DAY} câu / ngày; hạn mức chi ngày hết → 429`, async () => {
    const { store, id } = storeWithResult();
    const limits = memoryLimitStore();
    for (let i = 0; i < HOI_PER_IP_PER_DAY; i++) await limits.reserve("hoi:ip:abc", vnDay(), HOI_PER_IP_PER_DAY);
    const full = await askFollowup(id, { question: "x" }, base(store, { limits, client: { ipHash: "abc" } }));
    expect(full.status).toBe(429);
    expect(full.body).toMatchObject({ code: "het_luot" });
    // Lượt kiểm sản phẩm không bị trừ khi hỏi tiếp.
    expect(await limits.reserve("ip:abc", vnDay(), 15)).toBe(true);

    const broke = memoryLimitStore();
    await broke.record(vnDay(), { checks: 0, cachedChecks: 0, tokensIn: 0, tokensOut: 0, searches: 0, costUsd: 99 });
    const capped = await askFollowup(id, { question: "x" }, base(store, { limits: broke, client: { ipHash: "abc" }, limitConfig: { perIp: HOI_PER_IP_PER_DAY, perCode: 100, capUsd: 5 } }));
    expect(capped.status).toBe(429);
    expect(capped.body).toMatchObject({ code: "qua_tai" });
  });

  it("model lỗi → 503 và trả lại câu hỏi đã giữ chỗ", async () => {
    const { store, id } = storeWithResult();
    const limits = memoryLimitStore();
    const boom = () => ({ ...answeringLlm()(), chat: async () => Promise.reject(new Error("429")) }) as LlmClient;
    const r = await askFollowup(id, { question: "x" }, base(store, { limits, client: { ipHash: "abc" }, llm: boom }));
    expect(r.status).toBe(503);
    for (let i = 0; i < HOI_PER_IP_PER_DAY; i++) expect(await limits.reserve("hoi:ip:abc", vnDay(), HOI_PER_IP_PER_DAY)).toBe(true);
  });
});

describe("lượt lấy từ cache có bằng chứng của lượt gốc (hỏi tiếp được)", () => {
  it("service chép bằng chứng của lượt gốc sang lượt mới", async () => {
    const store = new CheckStore();
    const repo: CheckRepo = {
      save: async () => {},
      load: async () => undefined,
      findCached: async () => ({ id: "goc-1", result: SAMPLE_NEN_MUA }),
      loadEvidence: async (id) => (id === "goc-1" ? EVIDENCE : undefined),
      purgeEvidence: async () => 0,
    };
    const run: typeof runCheck = async (_input, emit, deps) => {
      const hit = await deps.cache!("v3:tiki:1");
      emit({ event: "result", data: hit! });
      emit({ event: "done", data: {} });
      return { status: "result", result: hit, notes: [], usage: { input_tokens: 0, output_tokens: 0 }, rounds: 0, toolCalls: 0, ms: 1, submitted: false, trace: [], usageByModel: {}, searches: 0, cacheKey: "v3:tiki:1", cached: true };
    };
    const started = await startCheck({ input: "https://tiki.vn/x-p1.html" }, { store, repo, llm: answeringLlm(), run, limits: null });
    if ("error" in started) throw new Error("x");
    await started.done;
    expect(await getCheckEvidence(started.record.id, { repo: null })).toEqual(EVIDENCE);
  });
});
