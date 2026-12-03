import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, describe, expect, it } from "vitest";
import type { runCheck, RunOutcome } from "@/lib/agent/runner";
import type { Db } from "@/lib/db";
import * as schema from "@/lib/db/schema";
import type { LlmClient } from "@/lib/llm";
import { SAMPLE_NEN_MUA } from "@/lib/schema/fixtures";
import { dbRepo, latestRecord, type CheckRepo } from "./repo";
import { startCheck } from "./service";
import { CheckStore, toView, type CheckRecord } from "./store";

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
