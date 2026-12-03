import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, describe, expect, it } from "vitest";
import type { runCheck, RunOutcome } from "@/lib/agent/runner";
import { startCheck } from "@/lib/check/service";
import { CheckStore } from "@/lib/check/store";
import type { Db } from "@/lib/db";
import * as schema from "@/lib/db/schema";
import { validJudgeCode } from "@/lib/judge";
import type { LlmClient } from "@/lib/llm";
import { SAMPLE_NEN_MUA } from "@/lib/schema/fixtures";
import { estimateCost, SEARCH_USD, UNKNOWN_MODEL_PRICE } from "./cost";
import { clientIp, dbLimitStore, gate, hashIp, memoryLimitStore, vnDay, type LimitStore } from "./index";

const CFG = { perIp: 2, perCode: 3, capUsd: 1 };

describe("ngày, IP, mã giám khảo", () => {
  it("ngày theo giờ Việt Nam", () => {
    expect(vnDay(Date.parse("2026-11-29T16:59:00Z"))).toBe("2026-11-29");
    expect(vnDay(Date.parse("2026-11-29T17:00:00Z"))).toBe("2026-11-30");
  });

  it("IP: header trực tiếp trước, rồi phần đầu X-Forwarded-For; băm không lộ IP", () => {
    expect(clientIp(new Headers({ "x-forwarded-for": "1.2.3.4, 10.0.0.1" }))).toBe("1.2.3.4");
    expect(clientIp(new Headers({ "true-client-ip": "5.6.7.8", "x-forwarded-for": "1.2.3.4" }))).toBe("5.6.7.8");
    expect(clientIp(new Headers())).toBeUndefined();
    const h = hashIp("1.2.3.4", "muoi");
    expect(h).toBe(hashIp("1.2.3.4", "muoi"));
    expect(h).not.toBe(hashIp("1.2.3.4", "khac"));
    expect(h).not.toContain("1.2.3.4");
  });

  it("trên Vercel chỉ tin X-Forwarded-For (Vercel ghi đè): gửi True-Client-IP giả không vượt được hạn 15 lượt", () => {
    const spoofed = new Headers({ "true-client-ip": "9.9.9.9", "cf-connecting-ip": "8.8.8.8", "x-forwarded-for": "1.2.3.4", "x-real-ip": "1.2.3.4" });
    expect(clientIp(spoofed, { vercel: true })).toBe("1.2.3.4");
    expect(clientIp(new Headers({ "true-client-ip": "9.9.9.9", "x-real-ip": "1.2.3.4" }), { vercel: true })).toBe("1.2.3.4");
    expect(clientIp(new Headers({ "true-client-ip": "9.9.9.9" }), { vercel: true })).toBeUndefined();
    // Máy mình / Render: giữ cách cũ (test local gửi true-client-ip để có hạn lượt riêng).
    expect(clientIp(spoofed, { vercel: false })).toBe("9.9.9.9");
  });

  it("mã giám khảo: chỉ nhận mã trong danh sách", () => {
    expect(validJudgeCode("gk-2026", ["gk-2026", "b"])).toBe("gk-2026");
    expect(validJudgeCode("gk-2027", ["gk-2026"])).toBeUndefined();
    expect(validJudgeCode(undefined, ["gk-2026"])).toBeUndefined();
    expect(validJudgeCode("", [""])).toBeUndefined();
  });

  it("chi phí: token theo giá từng model + lượt tìm kiếm; model lạ tính giá cao", () => {
    expect(estimateCost({ "openai/gpt-oss-120b": { input_tokens: 1_000_000, output_tokens: 0 } }, 0)).toBeCloseTo(0.15);
    expect(estimateCost({}, 2)).toBeCloseTo(2 * SEARCH_USD);
    expect(estimateCost({ la: { input_tokens: 1_000_000, output_tokens: 0 } }, 0)).toBe(UNKNOWN_MODEL_PRICE.in);
  });
});

describe("gate (SAA-46)", () => {
  it("hết lượt theo IP → chỉ trả cache; lượt không chạy agent được trả lại", async () => {
    const store = memoryLimitStore();
    const c = { ipHash: "a" };
    expect((await gate(store, c, CFG)).cacheOnly).toBeUndefined();
    const second = await gate(store, c, CFG);
    expect(second.cacheOnly).toBeUndefined();
    expect((await gate(store, c, CFG)).cacheOnly?.code).toBe("het_luot");
    await second.release(false); // lượt thứ 2 trả từ cache → trả lại
    expect((await gate(store, c, CFG)).cacheOnly).toBeUndefined();
    // IP khác không ảnh hưởng; giám khảo tính theo mã, không theo IP chung
    expect((await gate(store, { ipHash: "b" }, CFG)).cacheOnly).toBeUndefined();
    expect((await gate(store, { ipHash: "a", judgeCode: "gk" }, CFG)).cacheOnly).toBeUndefined();
  });

  it("chạm hạn mức chi trong ngày → qua_tai cho mọi người, kể cả giám khảo", async () => {
    const store = memoryLimitStore();
    const day = vnDay();
    await store.record(day, { checks: 1, cachedChecks: 0, tokensIn: 0, tokensOut: 0, searches: 0, costUsd: 1.2 });
    expect((await gate(store, { judgeCode: "gk" }, CFG)).cacheOnly?.code).toBe("qua_tai");
  });

  it("kho giới hạn lỗi → vẫn cho chạy", async () => {
    const broken: LimitStore = {
      reserve: () => Promise.reject(new Error("db chết")),
      refund: () => Promise.reject(new Error("db chết")),
      spent: () => Promise.reject(new Error("db chết")),
      record: () => Promise.reject(new Error("db chết")),
    };
    const g = await gate(broken, { ipHash: "a" }, CFG);
    expect(g.cacheOnly).toBeUndefined();
    await expect(g.release(false)).resolves.toBeUndefined();
  });
});

describe("dbLimitStore (Postgres nhúng + migration thật)", () => {
  let store: LimitStore;
  beforeAll(async () => {
    const db = drizzle(new PGlite(), { schema });
    await migrate(db, { migrationsFolder: "./drizzle" });
    store = dbLimitStore(db as unknown as Db);
  }, 30_000);

  it("giữ chỗ không vượt max kể cả gọi cùng lúc; trả lại; sang ngày mới đếm lại", async () => {
    const results = await Promise.all(Array.from({ length: 6 }, () => store.reserve("ip:x", "2026-12-01", 3)));
    expect(results.filter(Boolean)).toHaveLength(3);
    await store.refund("ip:x", "2026-12-01");
    expect(await store.reserve("ip:x", "2026-12-01", 3)).toBe(true);
    expect(await store.reserve("ip:x", "2026-12-01", 3)).toBe(false);
    expect(await store.reserve("ip:x", "2026-12-02", 3)).toBe(true);
  });

  it("cộng dồn dùng trong ngày", async () => {
    const u = { checks: 1, cachedChecks: 0, tokensIn: 3000, tokensOut: 500, searches: 2, costUsd: 0.02 };
    await store.record("2026-12-01", u);
    await store.record("2026-12-01", { ...u, checks: 0, cachedChecks: 1, costUsd: 0.005 });
    expect(await store.spent("2026-12-01")).toBeCloseTo(0.025);
    expect(await store.spent("2026-12-09")).toBe(0);
  });
});

describe("startCheck + giới hạn", () => {
  const fakeLlm = (() => ({}) as LlmClient) as () => LlmClient;
  const base = { usage: { input_tokens: 3000, output_tokens: 400 }, toolCalls: 0, ms: 5, trace: [] as string[], notes: [] as RunOutcome["notes"] };
  const agentRun: typeof runCheck = async (_i, emit, deps): Promise<RunOutcome> => {
    if (deps.cacheOnly) {
      emit({ event: "error", data: deps.cacheOnly });
      emit({ event: "done", data: {} });
      return { ...base, status: "error", rounds: 0, submitted: false, usageByModel: {}, searches: 0 };
    }
    emit({ event: "result", data: SAMPLE_NEN_MUA });
    emit({ event: "done", data: {} });
    return { ...base, status: "result", result: SAMPLE_NEN_MUA, rounds: 1, submitted: true, usageByModel: { "openai/gpt-oss-120b": base.usage }, searches: 2 };
  };

  it("lượt chạy agent bị tính và cộng chi phí; hết lượt thì runner nhận cacheOnly", async () => {
    const limits = memoryLimitStore();
    const store = new CheckStore();
    const deps = { store, repo: null, limits, limitConfig: { ...CFG, perIp: 1 }, client: { ipHash: "z" }, llm: fakeLlm, run: agentRun };
    const a = await startCheck({ input: "https://tiki.vn/a-p1.html" }, deps);
    if ("error" in a) throw new Error("x");
    await a.done;
    expect(await limits.spent(vnDay())).toBeGreaterThan(0.016);
    const b = await startCheck({ input: "https://tiki.vn/a-p2.html" }, deps);
    if ("error" in b) throw new Error("x");
    await b.done;
    expect(store.view(b.record.id)?.error?.code).toBe("het_luot");
  });

  it("lượt trả từ cache không tính lượt", async () => {
    const limits = memoryLimitStore();
    const cachedRun: typeof runCheck = async (_i, emit) => {
      emit({ event: "result", data: SAMPLE_NEN_MUA });
      emit({ event: "done", data: {} });
      return { ...base, status: "result", result: SAMPLE_NEN_MUA, rounds: 0, submitted: false, cached: true, usageByModel: {}, searches: 0 };
    };
    const deps = { store: new CheckStore(), repo: null, limits, limitConfig: { ...CFG, perIp: 1 }, client: { ipHash: "y" }, llm: fakeLlm };
    for (let i = 0; i < 3; i++) {
      const s = await startCheck({ input: "https://tiki.vn/a-p1.html" }, { ...deps, run: cachedRun });
      if ("error" in s) throw new Error("x");
      await s.done;
    }
    expect((await gate(limits, { ipHash: "y" }, { ...CFG, perIp: 1 })).cacheOnly).toBeUndefined();
  });
});
