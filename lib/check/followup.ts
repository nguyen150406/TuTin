import { z } from "zod";
import { answerFollowup, FollowupBody } from "@/lib/agent/followup";
import type { ToolDeps } from "@/lib/agent/tools";
import { env } from "@/lib/env";
import { vnDay, type Client, type LimitConfig, type LimitStore } from "@/lib/limits";
import { estimateCost } from "@/lib/limits/cost";
import { createLlm, type LlmClient } from "@/lib/llm";
import { getCheckEvidence } from "./evidence";
import { defaultRepo, type CheckRepo } from "./repo";
import { defaultLimitStore } from "./service";
import { checkStore, toView, type CheckStore } from "./store";

// POST /api/check/[id]/hoi (F2, spec 03/12 mục 5): hỏi tiếp về món vừa kiểm.
// Không ghi câu hỏi / câu trả lời vào DB hay log (chỉ ghi số token, số lần tìm, thời gian).
// Giới hạn riêng: mỗi IP 30 câu / ngày (không trừ lượt kiểm sản phẩm); hạn mức chi ngày vẫn chặn.

export const HOI_PER_IP_PER_DAY = 30;
const HOI_PER_CODE_PER_DAY = 200;

export type FollowupDeps = {
  store?: CheckStore;
  repo?: CheckRepo | null;
  llm?: () => LlmClient;
  /** Bằng chứng 24 giờ của lượt kiểm (test thay được). */
  evidence?: typeof getCheckEvidence;
  limits?: LimitStore | null;
  limitConfig?: LimitConfig;
  client?: Client;
  impl?: ToolDeps["impl"];
};

type Fail = { status: 400 | 404 | 410 | 429 | 503; body: { code: string; message: string } };
export type FollowupReply = { status: 200; body: { answer: string; sources: { title: string; url: string }[] } } | Fail;

const fail = (status: Fail["status"], code: string, message: string): Fail => ({ status, body: { code, message } });

export async function askFollowup(id: string, raw: unknown, deps: FollowupDeps = {}): Promise<FollowupReply> {
  const parsed = FollowupBody.safeParse(raw);
  if (!parsed.success) return fail(400, "loi_dau_vao", "Câu hỏi cần 1–300 ký tự");
  if (!z.uuid().safeParse(id).success) return fail(404, "khong_tim_thay", "Không tìm thấy lượt kiểm");

  const store = deps.store ?? checkStore;
  const repo = deps.repo === null ? undefined : (deps.repo ?? defaultRepo());
  let view = store.view(id);
  if (!view && repo) {
    const saved = await repo.load(id).catch(() => undefined);
    if (saved) view = toView(saved);
  }
  const result = view?.result;
  if (!result || result.mode !== "tham_dinh") return fail(404, "khong_tim_thay", "Không tìm thấy kết quả để hỏi tiếp");

  const evidence = await (deps.evidence ?? getCheckEvidence)(id, { repo: repo ?? null });
  if (!evidence) return fail(410, "het_han", "Kết quả đã quá 24 giờ. Bấm Kiểm tra lại để TuTin đọc lại các nơi bán.");

  const limits = deps.limits === null ? undefined : (deps.limits ?? defaultLimitStore());
  const day = vnDay();
  const client = deps.client ?? {};
  const key = client.judgeCode ? `hoi:code:${client.judgeCode}` : client.ipHash ? `hoi:ip:${client.ipHash}` : undefined;
  if (limits) {
    const cap = deps.limitConfig?.capUsd ?? env().DAILY_SPEND_CAP_USD;
    if ((await limits.spent(day).catch(() => 0)) >= cap) return fail(429, "qua_tai", "TuTin đã dùng hết ngân sách hôm nay, bạn hỏi lại vào ngày mai nhé.");
    const max = client.judgeCode ? HOI_PER_CODE_PER_DAY : HOI_PER_IP_PER_DAY;
    if (key && !(await limits.reserve(key, day, max).catch(() => true))) return fail(429, "het_luot", `Bạn đã hỏi đủ ${max} câu hôm nay. Mai hỏi tiếp nhé.`);
  }

  const started = Date.now();
  let out;
  try {
    out = await answerFollowup({ result, evidence, question: parsed.data.question, history: parsed.data.history }, (deps.llm ?? createLlm)(), { impl: deps.impl });
  } catch (e) {
    if (limits && key) await limits.refund(key, day).catch(() => {});
    console.error(JSON.stringify({ msg: "followup_failed", check_id: id, error: e instanceof Error ? e.message.slice(0, 200) : String(e) }));
    return fail(503, "qua_tai", "TuTin đang bận, bạn hỏi lại sau ít phút nhé.");
  }
  const costUsd = estimateCost(out.usageByModel, out.searches);
  if (limits) {
    await limits
      .record(day, { checks: 0, cachedChecks: 0, tokensIn: out.usage.input_tokens, tokensOut: out.usage.output_tokens, searches: out.searches, costUsd })
      .catch((e) => console.error(JSON.stringify({ msg: "usage_record_failed", error: e instanceof Error ? e.message : String(e) })));
  }
  // Một dòng log, không có chữ người dùng.
  console.log(JSON.stringify({ msg: "followup_done", check_id: id, ms: Date.now() - started, model: out.model, tokens_in: out.usage.input_tokens, tokens_out: out.usage.output_tokens, searches: out.searches, dropped: out.dropped, cost_usd: Number(costUsd.toFixed(5)) }));
  return { status: 200, body: { answer: out.answer, sources: out.sources } };
}
