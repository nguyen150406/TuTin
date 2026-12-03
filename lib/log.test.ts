import { DrizzleQueryError } from "drizzle-orm/errors";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { runAdvice } from "@/lib/agent/advice";
import type { RunOutcome } from "@/lib/agent/runner";
import { startCheck } from "@/lib/check/service";
import { CheckStore } from "@/lib/check/store";
import { familyError } from "@/lib/family/http";
import type { LlmClient } from "@/lib/llm";
import { SAMPLE_NEN_MUA } from "@/lib/schema/fixtures";
import { bhError } from "@/lib/ban-hang/http";

// Không ghi chữ người dùng gõ / email / hồ sơ vào log (Vercel giữ log, người trong nhóm đều xem được).
// Drizzle 0.45 bọc lỗi truy vấn thành "Failed query: … params: <mọi tham số>" → in e.message là in luôn chữ người dùng.

const SECRET = "tặng vợ Lan 0912345678";
const EMAIL = "lan.nguyen@example.com";
const dbError = (...params: unknown[]) => new DrizzleQueryError('insert into "checks" ("id", "input") values ($1, $2)', params, Object.assign(new Error("connection terminated unexpectedly"), { code: "08006" }));

const logged = () => {
  const lines: string[] = [];
  const keep = (...a: unknown[]) => void lines.push(a.map(String).join(" "));
  vi.spyOn(console, "error").mockImplementation(keep);
  vi.spyOn(console, "log").mockImplementation(keep);
  vi.spyOn(console, "warn").mockImplementation(keep);
  return lines;
};

afterEach(() => vi.restoreAllMocks());

const fakeLlm = (() => ({}) as LlmClient) as () => LlmClient;
const outcome = (o: Partial<RunOutcome>): RunOutcome => ({ status: "result", notes: [], usage: { input_tokens: 1, output_tokens: 1 }, rounds: 1, toolCalls: 0, ms: 1, submitted: true, trace: [], usageByModel: {}, searches: 0, ...o });

describe("log không chứa chữ người dùng", () => {
  it("lưu lượt kiểm vào DB lỗi → log chỉ có lỗi của Postgres, không có tham số truy vấn", async () => {
    const lines = logged();
    const repo = {
      save: async () => Promise.reject(dbError("id-1", SECRET)),
      load: async () => undefined,
      findCached: async () => undefined,
      loadEvidence: async () => undefined,
      purgeEvidence: async () => 0,
    };
    const s = await startCheck(
      { input: `Cần mua quà ${SECRET}` },
      {
        store: new CheckStore(),
        repo,
        llm: fakeLlm,
        limits: null,
        advise: (async (_t, emit) => {
          emit({ event: "result", data: SAMPLE_NEN_MUA });
          emit({ event: "done", data: {} });
          return outcome({ result: SAMPLE_NEN_MUA, trace: [`nhu cầu: "quà ${SECRET}" · ngân sách 0–500000`, `tìm rộng: "quà ${SECRET}"`] });
        }) as typeof runAdvice,
      },
    );
    if ("error" in s) throw new Error("x");
    await s.done;
    const all = lines.join("\n");
    expect(all).toContain("check_save_failed");
    expect(all).toContain("connection terminated unexpectedly");
    expect(all).toContain("check_done");
    expect(all).not.toContain("0912345678");
    expect(all).not.toContain("Lan");
  });

  it("lỗi DB ở người thân / Kênh người bán → log không có email", async () => {
    const lines = logged();
    expect(familyError(dbError("x", EMAIL), "invite").status).toBe(500);
    expect(bhError(dbError(EMAIL, "scrypt$hash"), "register").status).toBe(500);
    const all = lines.join("\n");
    expect(all).toContain("family_invite_failed");
    expect(all).toContain("ban_hang_register_failed");
    expect(all).not.toContain(EMAIL);
    expect(all).not.toContain("scrypt$hash");
  });
});
