import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { it } from "vitest";
import { runCheck, type RunOutcome } from "@/lib/agent/runner";
import { env, llmModel } from "@/lib/env";
import { EvalSet, scoreCase, summarize, summaryMarkdown, type CaseRun, type EvalCase } from "@/lib/eval/score";
import { estimateCost } from "@/lib/limits/cost";
import { createLlm } from "@/lib/llm";
import type { CheckEvent } from "@/lib/schema/events";
import { safeFetch } from "@/lib/tools/http";

// Chạy bộ đánh giá: lần lượt từng món (gói free Groq giới hạn token mỗi phút), chấm, ghi eval/reports/.
// Gọi thẳng runner như server làm (không HTTP, không DB, không cache).

const SPLIT = process.env.EVAL_SPLIT ?? "dev";
const ONLY = (process.env.EVAL_ONLY ?? "").split(",").filter(Boolean);
const GAP_MS = Number(process.env.EVAL_GAP_MS ?? (env().LLM_PROVIDER === "groq" ? 20_000 : 0));

async function linkAlive(url: string): Promise<boolean | undefined> {
  try {
    const r = await safeFetch(url, { timeoutMs: 8000, maxBytes: 300_000 });
    if (r.status < 400) return true;
    if (r.status === 404 || r.status === 410) return false;
    return undefined; // 403 / 429 / 5xx: trang chặn bot – kiểm tay
  } catch {
    return undefined;
  }
}

async function runOne(c: EvalCase): Promise<{ run: CaseRun; out: RunOutcome }> {
  const events: CheckEvent[] = [];
  const llm = createLlm();
  let out = await runCheck({ text: c.input }, (e) => events.push(e), { llm });
  if (out.status === "ask" && c.answer) out = await runCheck({ text: c.input, nameHint: c.answer }, (e) => events.push(e), { llm });
  const err = events.find((e) => e.event === "error");
  const result = out.result;
  const alive: Record<string, boolean | undefined> = {};
  if (result?.mode === "tham_dinh") for (const ch of result.cheaper) alive[ch.url] = await linkAlive(ch.url);
  return {
    run: {
      id: c.id,
      status: out.status,
      result,
      error: err?.event === "error" ? `${err.data.code}: ${err.data.message}` : out.error,
      ms: out.ms,
      rounds: out.rounds,
      costUsd: estimateCost(out.usageByModel, out.searches),
      linkAlive: alive,
    },
    out,
  };
}

it(`eval ${SPLIT}`, async () => {
  const all = EvalSet.parse(JSON.parse(readFileSync("eval/products.json", "utf8")));
  const cases = all.filter((c) => (SPLIT === "all" || c.split === SPLIT) && (!ONLY.length || ONLY.includes(c.id)));
  if (!cases.length) throw new Error(`Không có món nào cho split=${SPLIT} only=${ONLY.join(",")}`);
  const model = `${env().LLM_PROVIDER}/${llmModel(env())}`;
  console.log(`Chạy ${cases.length} món (${SPLIT}) với ${model}, nghỉ ${GAP_MS / 1000}s giữa các món`);

  const runs: CaseRun[] = [];
  const traces: Record<string, string[]> = {};
  for (const [i, c] of cases.entries()) {
    if (i > 0 && GAP_MS) await new Promise((r) => setTimeout(r, GAP_MS));
    const { run, out } = await runOne(c);
    runs.push(run);
    traces[c.id] = out.trace;
    const s = scoreCase(c, run);
    console.log(
      `${c.id} ${s.verdict ?? run.status} (kỳ vọng ${s.expected}) ${s.verdictOk ? "✓" : "✗"} ${(run.ms / 1000).toFixed(1)}s ${run.rounds} vòng $${run.costUsd.toFixed(4)}${run.error ? ` – ${run.error}` : ""}`,
    );
  }

  const scores = cases.map((c, i) => scoreCase(c, runs[i]));
  const summary = summarize(scores, runs);
  const at = new Date().toISOString();
  const md = summaryMarkdown(summary, scores, { split: SPLIT, model, at });
  mkdirSync("eval/reports", { recursive: true });
  const stem = `eval/reports/${at.replace(/[:.]/g, "-")}-${SPLIT}`;
  writeFileSync(`${stem}.json`, JSON.stringify({ at, split: SPLIT, model, summary, scores, runs, traces }, null, 2));
  writeFileSync(`${stem}.md`, md);
  console.log(`\n${md}\nĐã ghi ${stem}.json / .md`);
});
