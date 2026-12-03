import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, describe, expect, it } from "vitest";
import type { runAdvice } from "@/lib/agent/advice";
import type { runCheck, RunOutcome } from "@/lib/agent/runner";
import type { Db } from "@/lib/db";
import * as schema from "@/lib/db/schema";
import type { LlmClient } from "@/lib/llm";
import { SAMPLE_NEN_MUA } from "@/lib/schema/fixtures";
import { askFollowup } from "./followup";
import { dbRepo, latestRecord, type CheckRepo } from "./repo";
import { startCheck } from "./service";
import { CheckStore, pollView, toView, type CheckRecord } from "./store";

// Vercel chạy nhiều máy chủ serverless: mỗi máy chủ một kho bộ nhớ (CheckStore) riêng, chỉ Postgres là chung.
// Giả lập hai máy chủ A, B bằng hai CheckStore dùng chung một DB (PGlite).

let repo: CheckRepo;

beforeAll(async () => {
  const db = drizzle(new PGlite(), { schema });
  await migrate(db, { migrationsFolder: "./drizzle" });
  repo = dbRepo(db as unknown as Db);
}, 30_000);

const fakeLlm = (() => ({}) as LlmClient) as () => LlmClient;
const outcome = (o: Partial<RunOutcome>): RunOutcome => ({ status: "result", notes: [], usage: { input_tokens: 1, output_tokens: 1 }, rounds: 1, toolCalls: 0, ms: 1, submitted: true, trace: [], usageByModel: {}, searches: 0, ...o });

const until = async (cond: () => Promise<boolean> | boolean) => {
  for (let i = 0; i < 200 && !(await cond()); i++) await new Promise((r) => setTimeout(r, 5));
};

/** Runner dừng giữa chừng tới khi test cho chạy tiếp; chưa có tên (link TikTok) thì hỏi tên. */
function controllableRun() {
  let release!: () => void;
  const gate = new Promise<void>((ok) => (release = ok));
  const run: typeof runCheck = async (input, emit) => {
    if (!input.nameHint && input.text.includes("tiktok")) {
      emit({ event: "ask", data: { question: "Tên sản phẩm?", quick_replies: [] } });
      emit({ event: "done", data: {} });
      return outcome({ status: "ask", rounds: 0 });
    }
    emit({ event: "step", data: { id: "t1", status: "running", label: "Đọc link sản phẩm" } });
    await gate;
    emit({ event: "step", data: { id: "t1", status: "done", label: "Đọc link sản phẩm" } });
    emit({ event: "result", data: SAMPLE_NEN_MUA });
    emit({ event: "done", data: {} });
    return outcome({ result: SAMPLE_NEN_MUA });
  };
  return { run, release };
}

describe("nhiều máy chủ serverless (Vercel)", () => {
  it("lượt đang chạy ở máy A, luồng đứt → máy B hỏi lại thấy 'đang chạy' kèm các bước, không báo 'hết hạn'", async () => {
    const { run, release } = controllableRun();
    const a = new CheckStore();
    const b = new CheckStore();
    const s = await startCheck({ input: "https://tiki.vn/x-p1.html" }, { store: a, repo, llm: fakeLlm, run, limits: null, snapshotMs: 0 });
    if ("error" in s) throw new Error("x");
    await until(async () => (await repo.load(s.record.id))?.events.some((e) => e.event === "step") ?? false);

    const running = await latestRecord(s.record.id, b, repo);
    expect(running?.status).toBe("running");
    expect(toView(running!).steps.map((x) => x.label)).toEqual(["Đọc link sản phẩm"]);

    release();
    await s.done;
    const done = await latestRecord(s.record.id, b, repo);
    expect(done?.status).toBe("done");
    expect(toView(done!).result).toBeTruthy();
  });

  it("máy A hỏi tên, câu trả lời chạy xong ở máy B → máy A (bộ nhớ còn 'đang hỏi') trả bản mới nhất, hỏi tiếp không 404", async () => {
    const { run, release } = controllableRun();
    release();
    const a = new CheckStore();
    const s1 = await startCheck({ input: "https://vt.tiktok.com/abc" }, { store: a, repo, llm: fakeLlm, run, limits: null });
    if ("error" in s1) throw new Error("x");
    await s1.done;
    expect(a.get(s1.record.id)?.status).toBe("ask");

    const b = new CheckStore();
    const s2 = await startCheck({ check_id: s1.record.id, answer: "Redmi Buds 6 Play" }, { store: b, repo, llm: fakeLlm, run, limits: null });
    if ("error" in s2) throw new Error(s2.error.message);
    await s2.done;

    const latest = await latestRecord(s1.record.id, a, repo);
    expect(latest?.status).toBe("done");
    expect(toView(latest!).result).toBeTruthy();
    // Hỏi tiếp rơi vào máy A: phải thấy kết quả (rồi mới tới bước bằng chứng – ở đây cho hết hạn để khỏi gọi model).
    const r = await askFollowup(s1.record.id, { question: "Bảo hành bao lâu?" }, { store: a, repo, llm: fakeLlm, evidence: async () => null, limits: null });
    expect(r.status).toBe(410);
  });

  it("tư vấn hỏi 2 câu: câu 1 trả lời ở máy B, câu 2 rơi lại máy A (bộ nhớ còn câu hỏi cũ) → vẫn nối đủ 2 câu trả lời", async () => {
    const ADVICE = { mode: "tu_van" as const, partial: false, need_summary: "Tai nghe", assumptions: [], options: [], sources: [] };
    const calls: (string[] | undefined)[] = [];
    const advise: typeof runAdvice = async (_text, emit, _deps, opts = {}) => {
      calls.push(opts.answers);
      const n = opts.answers?.length ?? 0;
      if (n < 2) {
        emit({ event: "ask", data: { kind: n ? "nhu_cau" : "ngan_sach", question: n ? "Bạn dùng để làm gì?" : "Bạn định chi khoảng bao nhiêu?", quick_replies: [] } });
        emit({ event: "done", data: {} });
        return outcome({ status: "ask" });
      }
      emit({ event: "result", data: ADVICE });
      emit({ event: "done", data: {} });
      return outcome({ status: "result", advice: ADVICE });
    };
    const a = new CheckStore();
    const b = new CheckStore();
    const deps = { repo, llm: fakeLlm, advise, limits: null };
    const s1 = await startCheck({ input: "Cần mua tai nghe bluetooth" }, { ...deps, store: a });
    if ("error" in s1) throw new Error("x");
    await s1.done;
    const s2 = await startCheck({ check_id: s1.record.id, answer: "Dưới 400.000 đ" }, { ...deps, store: b });
    if ("error" in s2) throw new Error(s2.error.message);
    await s2.done;
    const s3 = await startCheck({ check_id: s1.record.id, answer: "Chạy bộ" }, { ...deps, store: a });
    if ("error" in s3) throw new Error(s3.error.message);
    await s3.done;
    expect(calls).toEqual([[], ["Dưới 400.000 đ"], ["Dưới 400.000 đ", "Chạy bộ"]]);
    expect((await repo.load(s1.record.id))?.status).toBe("done");
  });

  it("bản 'đang chạy' không cập nhật quá 6 phút (máy chủ chạy nó đã bị cắt / khởi động lại) → hỏi lại báo 'lâu quá', không quay mãi", () => {
    const r = new CheckStore().create("https://tiki.vn/x-p1.html");
    const t = r.updated_at;
    expect(pollView(r, t + 5 * 60_000).status).toBe("running");
    const stale = pollView(r, t + 7 * 60_000);
    expect(stale.status).toBe("error");
    expect(stale.error?.code).toBe("lau_qua");
  });

  it("lưu theo đúng thứ tự: bản lưu lúc bắt đầu chậm hơn bản lưu cuối vẫn không đè trạng thái 'xong'", async () => {
    let db: { status: string } | undefined;
    let first = true;
    const slowRepo: CheckRepo = {
      async save(r: CheckRecord) {
        const status = r.status;
        const delay = first ? 30 : 0;
        first = false;
        await new Promise((ok) => setTimeout(ok, delay));
        db = { status };
      },
      load: async () => undefined,
      findCached: async () => undefined,
      loadEvidence: async () => undefined,
      purgeEvidence: async () => 0,
    };
    const { run, release } = controllableRun();
    release();
    const s = await startCheck({ input: "https://tiki.vn/x-p1.html" }, { store: new CheckStore(), repo: slowRepo, llm: fakeLlm, run, limits: null });
    if ("error" in s) throw new Error("x");
    await s.done;
    await new Promise((ok) => setTimeout(ok, 60)); // bản lưu chậm (nếu chạy song song) đã kịp ghi đè
    expect(db?.status).toBe("done");
  });

  it("trả lời ngay trên cùng máy khi bản lưu câu hỏi còn chậm → bản lưu cũ không đè kết quả của lượt trả lời", async () => {
    let db: string | undefined;
    let calls = 0;
    const slowAsk: CheckRepo = {
      async save(r: CheckRecord) {
        const status = r.status;
        // Lần lưu thứ hai = bản cuối của lượt hỏi ("ask"): DB chậm.
        await new Promise((ok) => setTimeout(ok, ++calls === 2 ? 40 : 0));
        db = status;
      },
      load: async () => undefined,
      findCached: async () => undefined,
      loadEvidence: async () => undefined,
      purgeEvidence: async () => 0,
    };
    const { run, release } = controllableRun();
    release();
    const store = new CheckStore();
    const s1 = await startCheck({ input: "https://vt.tiktok.com/slow" }, { store, repo: slowAsk, llm: fakeLlm, run, limits: null });
    if ("error" in s1) throw new Error("x");
    await until(() => calls >= 2);
    const s2 = await startCheck({ check_id: s1.record.id, answer: "Redmi Buds 6 Play" }, { store, repo: slowAsk, llm: fakeLlm, run, limits: null });
    if ("error" in s2) throw new Error(s2.error.message);
    await Promise.all([s1.done, s2.done]);
    await new Promise((ok) => setTimeout(ok, 60));
    expect(db).toBe("done");
  });

  it("trả lời rơi vào máy khác khi DB mới có bản 'đang chạy' (chưa lưu câu hỏi) → đọc lại tới khi thấy câu hỏi", async () => {
    const a = new CheckStore();
    const { run, release } = controllableRun();
    release();
    const s1 = await startCheck({ input: "https://vt.tiktok.com/xyz" }, { store: a, repo: null, llm: fakeLlm, run, limits: null });
    if ("error" in s1) throw new Error("x");
    await s1.done;
    const asking = { ...s1.record, events: [...s1.record.events] };
    let loads = 0;
    const lagging: CheckRepo = {
      save: async () => {},
      load: async () => (++loads < 3 ? { ...asking, status: "running" as const } : asking),
      findCached: async () => undefined,
      loadEvidence: async () => undefined,
      purgeEvidence: async () => 0,
    };
    const s2 = await startCheck({ check_id: s1.record.id, answer: "Redmi Buds 6 Play" }, { store: new CheckStore(), repo: lagging, llm: fakeLlm, run, limits: null });
    expect("error" in s2 ? s2.error.code : "ok").toBe("ok");
    expect(loads).toBe(3);
  });
});
