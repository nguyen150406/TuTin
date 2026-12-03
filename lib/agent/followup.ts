import { z } from "zod";
import type { LlmClient, Message, ToolCall, Usage } from "@/lib/llm";
import type { CheckResult } from "@/lib/schema/check";
import { Ledger, type CheckEvidence, type StructuredOffer } from "./ledger";
import { FOLLOWUP_PROMPT } from "./prompt";
import { readPageTool, searchWebTool, stripNulls, toolDefs, toolErrorMessage, type ToolDeps, type ToolOutput } from "./tools";
import { claimsMall, mallProof, unprovenPrices, unprovenStats } from "./verify";

// F2 hỏi tiếp trên kết quả (spec 03/12 mục 5). Agent trả lời từ kết quả đã kiểm chứng + bằng chứng 24 giờ của lượt kiểm,
// được tìm / đọc thêm tối đa 2 lần. Code chặn bịa như verify(): câu có giá / số sao / số đánh giá phải có trong nguồn
// câu trả lời trỏ tới hoặc trong kết quả; câu nhận Mall phải có bằng chứng. Server không lưu câu hỏi hay câu trả lời.

export const FollowupBody = z.object({
  question: z.string().trim().min(1).max(300),
  /** Hỏi đáp trước đó, do máy người dùng giữ (localStorage) và gửi lại. */
  history: z
    .array(z.object({ q: z.string().max(300), a: z.string().max(1500) }))
    .max(6)
    .default([]),
});
export type FollowupBody = z.infer<typeof FollowupBody>;

export const NO_DATA_ANSWER = "TuTin chưa có đủ dữ liệu đã kiểm chứng để trả lời câu này. Bạn hỏi thẳng shop, hoặc bấm Kiểm tra lại để TuTin đọc lại các nơi bán nhé.";

const TraLoi = z.object({
  answer: z.string().min(1).max(1200),
  source_urls: z.array(z.string().max(500)).max(6).default([]),
});
const traLoiTool = { name: "tra_loi", description: "Gửi câu trả lời cho người dùng (1–4 câu) kèm URL nguồn đã dùng.", schema: TraLoi };

const MAX_TOOL_CALLS = 2;
const MAX_ROUNDS = 4;
const TOOL_MS = 9_000;
const PAGE_CHARS = 1_500;
const PAGES_TOTAL = 9_000;
const TOOL_CONTENT_MAX = 5_000;

type ThamDinh = Extract<CheckResult, { mode: "tham_dinh" }>;

export type FollowupInput = { result: ThamDinh; evidence?: CheckEvidence; question: string; history: { q: string; a: string }[] };
export type FollowupOutput = {
  answer: string;
  sources: { title: string; url: string }[];
  usage: Usage;
  usageByModel: Record<string, Usage>;
  searches: number;
  model?: string;
  /** Số câu bị lớp chặn bịa bỏ. */
  dropped: number;
};

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const MONEY = /(\d{1,3}(?:\.\d{3})+)\s*(?:đ|₫|đồng|vnđ|vnd)(?![\p{L}])/giu;

/** Dựng lại sổ bằng chứng: nguồn của kết quả + chữ trang + dữ liệu có cấu trúc đã lưu. */
function ledgerFrom(result: ThamDinh, evidence: CheckEvidence | undefined): Ledger {
  const l = new Ledger();
  for (const s of result.sources) l.addUrl(s.url, s.title, s.fetched_at);
  for (const p of evidence?.pages ?? []) {
    l.addUrl(p.url, undefined, p.fetched_at || undefined);
    l.addPage(p.url, p.text);
  }
  for (const o of evidence?.structured ?? []) if (typeof o.url === "string") l.addOffer(o as unknown as StructuredOffer);
  return l;
}

/** Số liệu đã qua kiểm chứng trong kết quả: nhắc lại không cần trích nguồn. */
function knownFacts(r: ThamDinh) {
  const texts = [r.headline, ...r.reasons.map((x) => x.text), ...r.scam_signals.map((x) => x.evidence), ...(r.insight ? [...r.insight.pros, ...r.insight.cons].map((x) => x.text) : [])].join(" ");
  const prices = [r.product.price?.vnd, r.product.price?.max_vnd, ...r.cheaper.map((c) => c.price.vnd), ...r.alternatives.map((a) => a.price?.vnd)].filter((n): n is number => typeof n === "number");
  for (const m of texts.matchAll(MONEY)) prices.push(Number(m[1].replace(/\./g, "")));
  const ri = r.review_insight;
  const ratings = [r.product.rating, ri?.avg_all, ri?.adjusted_rating].filter((n): n is number => typeof n === "number");
  const counts = [r.product.rating_count, ri?.read, ri?.suspicious].filter((n): n is number => typeof n === "number");
  return { prices, ratings, counts };
}

function firstMessage(input: FollowupInput): string {
  const r = input.result;
  const summary = {
    product: { name: r.product.name, platform: r.product.platform, url: r.product.url, price: r.product.price, rating: r.product.rating, rating_count: r.product.rating_count, seller: r.product.seller_name },
    verdict: r.verdict,
    headline: r.headline,
    reasons: r.reasons.map((x) => x.text),
    scam_signals: r.scam_signals.map((x) => x.evidence),
    cheaper: r.cheaper.map((c) => ({ seller: c.seller, price_vnd: c.price.vnd, url: c.url })),
    alternatives: r.alternatives.map((a) => ({ name: a.name, price_vnd: a.price?.vnd, url: a.url })),
    insight: r.insight,
    reviews: r.review_insight ? { checked: r.review_insight.checked, flagged: r.review_insight.flagged } : undefined,
    shop: r.shop ? { type: r.shop.type, reason: r.shop.reason } : undefined,
    seller_questions: r.seller_questions,
    sources: r.sources.map((s) => ({ title: s.title, url: s.url })),
  };
  let budget = PAGES_TOTAL;
  const pages: { url: string; text: string }[] = [];
  for (const p of input.evidence?.pages ?? []) {
    if (budget <= 200) break;
    const text = clip(p.text.replace(/\s+/g, " ").trim(), Math.min(PAGE_CHARS, budget));
    budget -= text.length;
    pages.push({ url: p.url, text });
  }
  return [
    `Kết quả TuTin đã kiểm (DỮ LIỆU): ${JSON.stringify(summary)}`,
    pages.length ? `Chữ các trang đã đọc (DỮ LIỆU): ${JSON.stringify(pages)}` : "Chữ các trang đã đọc: (không còn lưu)",
    input.history.length ? `Hỏi đáp trước đó (DỮ LIỆU, máy người dùng gửi lại): ${JSON.stringify(input.history)}` : "",
    `Câu hỏi mới của người dùng (DỮ LIỆU): ${JSON.stringify(input.question)}`,
    "Trả lời bằng công cụ tra_loi.",
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** Lớp chặn bịa cho câu trả lời: bỏ từng câu có số / nhãn Mall không chứng minh được. */
function guard(answer: string, urls: string[], ledger: Ledger, r: ThamDinh): { text: string; dropped: number } {
  const known = knownFacts(r);
  const srcs = urls.map((u) => ({ id: u, url: u }));
  const mallOk = urls.some((u) => mallProof(ledger, u)) || r.shop?.type === "mall_chinh_hang";
  const sentences = answer
    .replace(/\*\*|__|`/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .split(/(?<=[.!?…])\s+/)
    .filter(Boolean);
  const kept = sentences.filter((s) => {
    const prices = unprovenPrices(s, urls, srcs, ledger).filter((v) => !known.prices.some((k) => Math.abs(k - v) <= k * 0.01));
    if (prices.length) return false;
    const stats = unprovenStats(s, urls, srcs, ledger, r.review_insight?.read).filter((x) => {
      const n = Number(x.replace(/[^\d,]/g, "").replace(",", "."));
      return x.endsWith("★") ? !known.ratings.some((k) => Math.abs(k - n) <= 0.051) : !known.counts.some((k) => Math.abs(k - Number(x.replace(/\D/g, ""))) <= Math.max(1, k * 0.02));
    });
    if (stats.length) return false;
    if (claimsMall(s) && !mallOk) return false;
    return true;
  });
  return { text: kept.join(" "), dropped: sentences.length - kept.length };
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("Quá giờ")), ms);
    p.then(
      (v) => (clearTimeout(t), resolve(v)),
      (e) => (clearTimeout(t), reject(e)),
    );
  });
}

export async function answerFollowup(input: FollowupInput, llm: LlmClient, deps: { impl?: ToolDeps["impl"]; timeoutMs?: number } = {}): Promise<FollowupOutput> {
  const r = input.result;
  const ledger = ledgerFrom(r, input.evidence);
  const budget = { search: 2, read: 2 };
  const toolDeps: ToolDeps = { ledger, productName: r.product.name, originalUrl: r.product.url, originalPrice: r.product.price?.vnd, impl: deps.impl, budget, failedHosts: new Map() };
  const usage: Usage = { input_tokens: 0, output_tokens: 0 };
  const usageByModel: Record<string, Usage> = {};
  const messages: Message[] = [{ role: "user", content: firstMessage(input) }];
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), deps.timeoutMs ?? 30_000);
  let toolCalls = 0;
  let model: string | undefined;
  let raw: { answer: string; source_urls: string[] } | undefined;

  const runTool = async (c: ToolCall): Promise<Message> => {
    const reply = (content: unknown, is_error = false): Message => ({ role: "tool", tool_call_id: c.id, name: c.name, content: clip(typeof content === "string" ? content : JSON.stringify(content), TOOL_CONTENT_MAX), ...(is_error ? { is_error } : {}) });
    const t = c.name === searchWebTool.name ? searchWebTool : c.name === readPageTool.name ? readPageTool : undefined;
    if (!t) return reply({ error: `Không có công cụ ${c.name}` }, true);
    if (toolCalls >= MAX_TOOL_CALLS) return reply({ error: "Đã hết lượt tìm / đọc thêm; hãy trả lời bằng tra_loi với dữ liệu đang có." }, true);
    toolCalls++;
    let args: unknown;
    try {
      args = stripNulls(JSON.parse(c.arguments || "{}"));
    } catch {
      return reply({ error: "Đầu vào không phải JSON hợp lệ" }, true);
    }
    const parsed = t.schema.safeParse(args);
    if (!parsed.success) return reply({ error: "Đầu vào sai mẫu" }, true);
    try {
      const out = await withTimeout((t.run as (i: unknown, d: ToolDeps) => Promise<ToolOutput>)(parsed.data, toolDeps), TOOL_MS);
      return reply(out.content, Boolean(out.isError));
    } catch (e) {
      return reply({ error: toolErrorMessage(e) }, true);
    }
  };

  try {
    for (let round = 0; round < MAX_ROUNDS && !raw; round++) {
      const force = toolCalls >= MAX_TOOL_CALLS || round === MAX_ROUNDS - 1;
      const res = await llm.chat({
        system: FOLLOWUP_PROMPT,
        messages,
        tools: toolDefs(force ? [traLoiTool] : [searchWebTool, readPageTool, traLoiTool]),
        toolChoice: force ? (llm.provider === "anthropic" ? "auto" : { name: "tra_loi" }) : "auto",
        effort: "low",
        maxTokens: 900,
        signal: abort.signal,
      });
      model = res.model;
      usage.input_tokens += res.usage.input_tokens;
      usage.output_tokens += res.usage.output_tokens;
      const m = (usageByModel[res.model] ??= { input_tokens: 0, output_tokens: 0 });
      m.input_tokens += res.usage.input_tokens;
      m.output_tokens += res.usage.output_tokens;
      messages.push(res.message);
      const calls = res.message.tool_calls ?? [];
      if (!calls.length) {
        // Model trả lời thẳng bằng chữ: nhận, không có nguồn (lớp chặn vẫn chạy).
        if (res.message.content.trim()) raw = { answer: res.message.content, source_urls: [] };
        continue;
      }
      for (const c of calls) {
        if (c.name === traLoiTool.name) {
          let json: unknown;
          try {
            json = stripNulls(JSON.parse(c.arguments || "{}"));
          } catch {
            json = undefined;
          }
          const p = TraLoi.safeParse(json);
          if (p.success) raw = p.data;
          messages.push({ role: "tool", tool_call_id: c.id, name: c.name, content: p.success ? '{"ok":true}' : '{"error":"Sai mẫu, gọi lại tra_loi"}', ...(p.success ? {} : { is_error: true }) });
        } else messages.push(await runTool(c));
      }
    }
  } finally {
    clearTimeout(timer);
  }

  const searches = 2 - budget.search;
  if (!raw) return { answer: NO_DATA_ANSWER, sources: [], usage, usageByModel, searches, model, dropped: 0 };
  const urls = [...new Set(raw.source_urls.filter((u) => ledger.has(u)).map((u) => Ledger.key(u)))];
  const g = guard(raw.answer, urls, ledger, r);
  const sources = urls
    .filter((u) => /^https?:\/\//i.test(u))
    .map((u) => ({ title: ledger.urls.get(u)?.title ?? new URL(u).hostname.replace(/^www\./, ""), url: u }));
  return { answer: g.text || NO_DATA_ANSWER, sources, usage, usageByModel, searches, model, dropped: g.dropped };
}
