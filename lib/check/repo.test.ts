import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, describe, expect, it } from "vitest";
import type { runCheck } from "@/lib/agent/runner";
import type { Db } from "@/lib/db";
import * as schema from "@/lib/db/schema";
import type { LlmClient } from "@/lib/llm";
import { SAMPLE_NEN_MUA } from "@/lib/schema/fixtures";
import { adminRow } from "./admin";
import { getCheckEvidence, rememberEvidence } from "./evidence";
import { dbRepo, EVIDENCE_MS, type CheckRepo } from "./repo";
import { startCheck } from "./service";
import { CheckStore } from "./store";

// Chạy migration thật (drizzle/) trên Postgres nhúng (PGlite) – không cần DB ngoài, chạy được trong CI.

let repo: CheckRepo;

beforeAll(async () => {
  const db = drizzle(new PGlite(), { schema });
  await migrate(db, { migrationsFolder: "./drizzle" });
  repo = dbRepo(db as unknown as Db);
}, 30_000);

const fakeLlm = (() => ({}) as LlmClient) as () => LlmClient;
let runs = 0;
const fakeRun: typeof runCheck = async (input, emit, deps) => {
  runs++;
  const key = "tiki:279323604";
  const hit = await deps.cache?.(key);
  const result = hit ?? SAMPLE_NEN_MUA;
  emit({ event: "result", data: result });
  emit({ event: "done", data: {} });
  return { status: "result", result, notes: [], usage: { input_tokens: 10, output_tokens: 2 }, rounds: hit ? 0 : 1, toolCalls: 0, ms: 5, submitted: !hit, trace: [], cacheKey: key, cached: Boolean(hit), usageByModel: {}, searches: 0 };
};

describe("dbRepo (SAA-13)", () => {
  it("lưu → đọc lại đủ sự kiện; cập nhật cùng id không tạo bản mới", async () => {
    const store = new CheckStore();
    const r = store.create("https://tiki.vn/x");
    store.append(r.id, { event: "accepted", data: { check_id: r.id, cached: false } });
    store.append(r.id, { event: "ask", data: { question: "Tên?", quick_replies: [] } });
    await repo.save(r);
    store.resume(r.id, "Redmi");
    store.append(r.id, { event: "result", data: SAMPLE_NEN_MUA });
    store.append(r.id, { event: "done", data: {} });
    await repo.save(r, { cacheKey: "k1", cacheable: true, trace: ["vòng 1"], rounds: 1 });
    const back = await repo.load(r.id);
    expect(back?.status).toBe("done");
    expect(back?.answer).toBe("Redmi");
    expect(back?.events.map((e) => e.event)).toEqual(["accepted", "ask", "result", "done"]);
    expect(await repo.load("khong-phai-uuid")).toBeUndefined();
    expect(await repo.load(crypto.randomUUID())).toBeUndefined();
  });

  it("cache: chỉ trả bản còn hạn, đánh dấu cacheable", async () => {
    const store = new CheckStore();
    const r = store.create("x");
    store.append(r.id, { event: "result", data: SAMPLE_NEN_MUA });
    store.append(r.id, { event: "done", data: {} });
    await repo.save(r, { cacheKey: "k2", cacheable: true });
    const r2 = store.create("y");
    store.append(r2.id, { event: "result", data: { ...SAMPLE_NEN_MUA, partial: true } });
    await repo.save(r2, { cacheKey: "k3", cacheable: false });

    expect((await repo.findCached("k2"))?.id).toBe(r.id);
    expect(await repo.findCached("k3")).toBeUndefined();
    expect(await repo.findCached("k2", new Date(Date.now() + 25 * 3600 * 1000))).toBeUndefined();
  });
});

describe("bằng chứng cho TryOn (SAA-67)", () => {
  const ev = { product_url: "https://tiki.vn/a-p1.html", pages: [{ url: "https://tiki.vn/a-p1.html", text: "Size M: dài 70 cm", fetched_at: "2026-11-29T00:00:00.000Z" }], structured: [{ url: "https://tiki.vn/a-p1.html", price_vnd: 199000 }] };

  it("lưu cùng lượt kiểm; chỉ đọc được trong 24 giờ; lần lưu sau không xóa; dọn bản quá hạn", async () => {
    const store = new CheckStore();
    const r = store.create("https://tiki.vn/a-p1.html");
    store.append(r.id, { event: "result", data: SAMPLE_NEN_MUA });
    await repo.save(r, { evidence: ev });
    expect(await repo.loadEvidence(r.id)).toEqual(ev);
    await repo.save(r, { trace: ["lưu lại"] }); // không truyền evidence → giữ nguyên
    expect(await repo.loadEvidence(r.id)).toEqual(ev);
    const later = new Date(r.created_at + EVIDENCE_MS + 60_000);
    expect(await repo.loadEvidence(r.id, later)).toBeUndefined();
    expect(await repo.loadEvidence("khong-phai-uuid")).toBeUndefined();

    expect(await repo.purgeEvidence()).toBe(0); // chưa quá hạn
    expect(await repo.purgeEvidence(later)).toBeGreaterThanOrEqual(1);
    expect(await repo.loadEvidence(r.id)).toBeUndefined();
    expect((await repo.load(r.id))?.events).toHaveLength(1); // kết quả vẫn còn
  });

  it("getCheckEvidence: bộ nhớ trước, rồi DB; quá 24 giờ hoặc không có → null", async () => {
    const id = crypto.randomUUID();
    const now = Date.now();
    rememberEvidence(id, ev, now);
    expect(await getCheckEvidence(id, { repo: null, now })).toEqual(ev);
    expect(await getCheckEvidence(id, { repo: null, now: now + EVIDENCE_MS + 1 })).toBeNull();

    const store = new CheckStore();
    const r = store.create("x");
    await repo.save(r, { evidence: ev });
    expect(await getCheckEvidence(r.id, { repo })).toEqual(ev);
    expect(await getCheckEvidence(crypto.randomUUID(), { repo })).toBeNull();
    const broken = { ...repo, loadEvidence: async () => Promise.reject(new Error("db down")) };
    expect(await getCheckEvidence(crypto.randomUUID(), { repo: broken })).toBeNull();
  });
});

describe("startCheck + DB", () => {
  it("lượt thứ hai cùng món dùng cache; kết quả từ cache không được lưu làm cache mới", async () => {
    const store = new CheckStore();
    runs = 0;
    const first = await startCheck({ input: "https://tiki.vn/a-p279323604.html" }, { store, repo, llm: fakeLlm, run: fakeRun });
    if ("error" in first) throw new Error("x");
    await first.done;
    const second = await startCheck({ input: "https://tiki.vn/a-p279323604.html" }, { store, repo, llm: fakeLlm, run: fakeRun });
    if ("error" in second) throw new Error("x");
    await second.done;
    expect(runs).toBe(2);
    expect((await repo.findCached("tiki:279323604"))?.id).toBe(first.record.id);
  });

  it("trả lời ask sau khi server khởi động lại (kho bộ nhớ trống) → lấy từ DB", async () => {
    const asking: typeof runCheck = async (input, emit) => {
      if (!input.nameHint) {
        emit({ event: "ask", data: { question: "Tên?", quick_replies: [] } });
        emit({ event: "done", data: {} });
        return { status: "ask", notes: [], usage: { input_tokens: 0, output_tokens: 0 }, rounds: 0, toolCalls: 0, ms: 1, submitted: false, trace: [], usageByModel: {}, searches: 0 };
      }
      return fakeRun(input, emit, { llm: fakeLlm() });
    };
    const s1 = await startCheck({ input: "https://vt.tiktok.com/abc" }, { store: new CheckStore(), repo, llm: fakeLlm, run: asking });
    if ("error" in s1) throw new Error("x");
    await s1.done;

    const fresh = new CheckStore(); // giả lập khởi động lại
    const s2 = await startCheck({ check_id: s1.record.id, answer: "Redmi Buds 6 Play" }, { store: fresh, repo, llm: fakeLlm, run: asking });
    if ("error" in s2) throw new Error(`không mở lại được: ${s2.error.message}`);
    await s2.done;
    expect(fresh.view(s1.record.id)?.status).toBe("done");
    expect((await repo.load(s1.record.id))?.answer).toBe("Redmi Buds 6 Play");
  });
});

describe("trang quản trị (SAA-49)", () => {
  it("lượt đang chạy (đã lưu lúc bắt đầu, chưa có trace / số vòng) không bị gắn nhãn cache", () => {
    const base = { id: "x", input: "", verdict: null, duration_ms: null, tokens_in: null, tokens_out: null, created_at: new Date() };
    expect(adminRow({ ...base, status: "running", rounds: null, trace: null }).cached).toBe(false);
    expect(adminRow({ ...base, status: "done", rounds: null, trace: null }).cached).toBe(true);
    expect(adminRow({ ...base, status: "done", rounds: 2, trace: ["vòng 1"] }).cached).toBe(false);
  });
});
