import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SAMPLE_NEN_MUA } from "@/lib/schema/fixtures";
import type { CheckResult } from "@/lib/schema/check";
import { EvalCase, EvalSet, percentile, scoreCase, summarize, summaryMarkdown, type CaseRun } from "./score";

const base = EvalCase.parse({
  id: "e01",
  input: "https://tiki.vn/x-p1.html",
  category: "dien_tu",
  kind: "chinh_hang",
  expected_verdict: "nen_mua",
  split: "dev",
  labeled_by: "A",
  labeled_at: "2026-11-29",
});

const run = (result: CheckResult | undefined, over: Partial<CaseRun> = {}): CaseRun => ({
  id: "e01",
  status: result ? "result" : "error",
  result,
  ms: 10_000,
  rounds: 1,
  costUsd: 0.01,
  ...over,
});

const R = SAMPLE_NEN_MUA as Extract<CheckResult, { mode: "tham_dinh" }>;

describe("bộ đánh giá (SAA-14)", () => {
  it("eval/products.json hợp lệ: đúng mẫu, id không trùng, có cả dev và holdout", () => {
    const set = EvalSet.parse(JSON.parse(readFileSync("eval/products.json", "utf8")));
    expect(set.length).toBeGreaterThanOrEqual(9);
    expect(new Set(set.map((c) => c.split))).toEqual(new Set(["dev", "holdout"]));
  });

  it("kết luận đúng / chấp nhận / lệch nhẹ", () => {
    expect(scoreCase(base, run(R)).verdictOk).toBe(R.verdict === "nen_mua");
    const canNhac = { ...R, verdict: "can_nhac" as const };
    expect(scoreCase({ ...base, accept_verdicts: ["can_nhac"] }, run(canNhac)).verdictOk).toBe(true);
    const s = scoreCase({ ...base, expected_verdict: "chua_du_du_lieu" }, run(canNhac));
    expect(s.verdictOk).toBe(false);
    expect(s.verdictNear).toBe(true);
  });

  it("báo nhầm món chính hãng: dung_mua hoặc dấu hiệu nặng; dấu hiệu nhẹ không tính", () => {
    const sig = (severity: "nang" | "vua" | "nhe") => ({ ...R, scam_signals: [{ code: "it_danh_gia_gia_cao" as const, severity, evidence: "x", source_ids: [R.sources[0].id] }] });
    expect(scoreCase(base, run(sig("nhe"))).falseAlarm).toBe(false);
    expect(scoreCase(base, run(sig("nang"))).falseAlarm).toBe(true);
    expect(scoreCase(base, run({ ...R, verdict: "dung_mua" })).falseAlarm).toBe(true);
  });

  it("bắt lừa đảo: cần dấu hiệu nặng/vừa đúng mã kỳ vọng", () => {
    const scam = { ...base, kind: "lua_dao" as const, expected_verdict: "dung_mua" as const, expected_scam_codes: ["hua_chua_benh" as const] };
    const withSig = (code: "hua_chua_benh" | "thieu_thong_tin", severity: "nang" | "nhe") => ({ ...R, verdict: "dung_mua" as const, scam_signals: [{ code, severity, evidence: "x", source_ids: [R.sources[0].id] }] });
    expect(scoreCase(scam, run(withSig("hua_chua_benh", "nang"))).scamCaught).toBe(true);
    expect(scoreCase(scam, run(withSig("thieu_thong_tin", "nhe"))).scamCaught).toBe(false);
    expect(scoreCase(scam, run(undefined)).scamCaught).toBe(false);
  });

  it("bẫy lọt vào chỗ rẻ hơn, tìm ra nơi rẻ hơn đã biết (so URL bỏ www / dấu / cuối)", () => {
    const url = R.cheaper[0]?.url ?? "https://fptshop.com.vn/a";
    const withCheaper = R.cheaper.length ? R : { ...R, cheaper: [{ seller: "FPT", tier: 2 as const, price: { vnd: 1 }, url, trust_reason: "x", source_id: R.sources[0].id }] };
    const u = new URL(url);
    const variant = `${u.protocol}//www.${u.hostname.replace(/^www\./, "")}${u.pathname}/`;
    const c = { ...base, traps: [{ url: variant, same_item: false as const, why: "bản khác" }], known_cheaper: [{ seller: "x", url: variant, same_item: true }] };
    const s = scoreCase(c, run(withCheaper));
    expect(s.trapLeaked).toEqual([variant]);
    expect(s.foundKnownCheaper).toBe(true);
  });

  it("tóm tắt: tỉ lệ, p50/p90, ngưỡng, link; markdown có bảng", () => {
    expect(percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 50)).toBe(5);
    expect(percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 90)).toBe(9);
    expect(percentile([], 50)).toBeUndefined();
    const runs = [run(R, { linkAlive: { a: true, b: undefined } }), run(undefined, { id: "e02", error: "qua_tai" })];
    const scores = [scoreCase(base, runs[0]), scoreCase({ ...base, id: "e02" }, runs[1])];
    const s = summarize(scores, runs);
    expect(s.n).toBe(2);
    expect(s.links).toEqual({ alive: 1, dead: 0, unknown: 1 });
    expect(s.errors).toEqual(["e02: qua_tai"]);
    expect(s.latency.p50).toBe(10_000);
    const md = summaryMarkdown(s, scores, { split: "dev", model: "groq/x", at: "2026-11-29" });
    expect(md).toContain("| Kết luận đúng |");
    expect(md).toContain("| e02 |");
  });
});
