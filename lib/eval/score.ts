import { z } from "zod";
import { ScamCode, Verdict, type CheckResult } from "@/lib/schema/check";

// Chấm bộ đánh giá (SAA-14, SAA-47 – docs/04-danh-gia.md mục 1–2). Hàm thuần: dễ test, dùng chung cho script chạy eval.

export const EvalCase = z.object({
  id: z.string().regex(/^e\d{2,3}$/),
  input: z.string().min(1),
  /** dien_tu | my_pham | tpcn | gia_dung | tu_van */
  category: z.enum(["dien_tu", "my_pham", "tpcn", "gia_dung", "tu_van"]),
  /** chinh_hang: dùng đo báo nhầm; lua_dao: dùng đo bắt lừa đảo. */
  kind: z.enum(["chinh_hang", "lua_dao", "khac"]),
  expected_verdict: Verdict,
  /** Các kết luận cũng chấp nhận được (vd món chính hãng nhưng giá cao: nen_mua hoặc can_nhac). */
  accept_verdicts: z.array(Verdict).default([]),
  expected_scam_codes: z.array(ScamCode).default([]),
  /** Tên sản phẩm trả lời khi agent hỏi (link Shopee / TikTok rút gọn). */
  answer: z.string().optional(),
  split: z.enum(["dev", "holdout"]),
  known_cheaper: z.array(z.object({ seller: z.string(), url: z.url(), price_vnd: z.number().optional(), same_item: z.boolean() })).default([]),
  traps: z.array(z.object({ url: z.url(), same_item: z.literal(false), why: z.string() })).default([]),
  notes: z.string().default(""),
  labeled_by: z.string(),
  labeled_at: z.string(),
  /** Nhãn nháp chưa có người thứ hai duyệt. */
  needs_review: z.boolean().default(false),
});
export type EvalCase = z.infer<typeof EvalCase>;

export const EvalSet = z.array(EvalCase).superRefine((cases, ctx) => {
  const seen = new Set<string>();
  for (const c of cases) {
    if (seen.has(c.id)) ctx.addIssue({ code: "custom", message: `Trùng id ${c.id}` });
    seen.add(c.id);
  }
});

export type CaseRun = {
  id: string;
  status: "result" | "ask" | "error" | "advise";
  result?: CheckResult;
  error?: string;
  ms: number;
  rounds: number;
  costUsd: number;
  /** URL trong cheaper → mở được không (true / false / undefined = chưa kiểm hoặc trang chặn bot). */
  linkAlive?: Record<string, boolean | undefined>;
};

export type CaseScore = {
  id: string;
  kind: EvalCase["kind"];
  verdict?: string;
  expected: string;
  verdictOk: boolean;
  /** can_nhac ↔ chua_du_du_lieu: lệch nhẹ (docs/04 mục 2). */
  verdictNear: boolean;
  /** Món lừa đảo: có ≥ 1 dấu hiệu mức nặng/vừa đúng mã kỳ vọng. */
  scamCaught?: boolean;
  /** Món chính hãng: bị dung_mua hoặc có dấu hiệu mức nặng. */
  falseAlarm?: boolean;
  /** Mọi lý do / chỗ rẻ hơn / dấu hiệu đều trỏ tới nguồn có url. */
  allSourced: boolean;
  /** URL bẫy (khác món) lọt vào cheaper. */
  trapLeaked: string[];
  /** known_cheaper cùng món có xuất hiện trong cheaper. */
  foundKnownCheaper?: boolean;
  ms: number;
  costUsd: number;
  error?: string;
};

const sameUrl = (a: string, b: string) => {
  const norm = (u: string) => {
    try {
      const x = new URL(u);
      return `${x.hostname.replace(/^www\./, "")}${x.pathname.replace(/\/$/, "")}`;
    } catch {
      return u;
    }
  };
  return norm(a) === norm(b);
};

export function scoreCase(c: EvalCase, run: CaseRun): CaseScore {
  const r = run.result?.mode === "tham_dinh" ? run.result : undefined;
  const verdict = r?.verdict;
  const ok = verdict !== undefined && (verdict === c.expected_verdict || c.accept_verdicts.includes(verdict));
  const pair = new Set([verdict, c.expected_verdict]);
  const near = !ok && pair.has("can_nhac") && pair.has("chua_du_du_lieu");

  const signals = r?.scam_signals ?? [];
  const scamCaught = c.kind === "lua_dao" ? signals.some((s) => s.severity !== "nhe" && (c.expected_scam_codes.length === 0 || c.expected_scam_codes.includes(s.code))) : undefined;
  const falseAlarm = c.kind === "chinh_hang" ? verdict === "dung_mua" || signals.some((s) => s.severity === "nang") : undefined;

  const ids = new Set((r?.sources ?? []).filter((s) => s.url).map((s) => s.id));
  const allSourced = r
    ? r.reasons.every((x) => x.source_ids.some((id) => ids.has(id))) &&
      r.scam_signals.every((x) => x.source_ids.some((id) => ids.has(id))) &&
      r.cheaper.every((x) => ids.has(x.source_id) && Boolean(x.url))
    : true;

  const cheaperUrls = (r?.cheaper ?? []).map((x) => x.url);
  const trapLeaked = c.traps.filter((t) => cheaperUrls.some((u) => sameUrl(u, t.url))).map((t) => t.url);
  const known = c.known_cheaper.filter((k) => k.same_item);
  const foundKnownCheaper = known.length ? known.some((k) => cheaperUrls.some((u) => sameUrl(u, k.url))) : undefined;

  return {
    id: c.id,
    kind: c.kind,
    verdict,
    expected: [c.expected_verdict, ...c.accept_verdicts].join(" / "),
    verdictOk: ok,
    verdictNear: near,
    scamCaught,
    falseAlarm,
    allSourced,
    trapLeaked,
    foundKnownCheaper,
    ms: run.ms,
    costUsd: run.costUsd,
    error: run.status === "result" ? undefined : (run.error ?? run.status),
  };
}

export function percentile(xs: number[], p: number): number | undefined {
  if (!xs.length) return undefined;
  const s = [...xs].sort((a, b) => a - b);
  const i = Math.min(s.length - 1, Math.max(0, Math.ceil((p / 100) * s.length) - 1));
  return s[i];
}

export type Summary = {
  n: number;
  verdict: { ok: number; near: number; of: number; rate?: number };
  scamRecall: { caught: number; of: number };
  falseAlarms: { count: number; of: number; ids: string[] };
  sourced: { ok: number; of: number };
  links: { alive: number; dead: number; unknown: number };
  traps: { leaked: number };
  knownCheaper: { found: number; of: number };
  latency: { p50?: number; p90?: number };
  cost: { total: number; perCheck?: number };
  errors: string[];
  /** Đạt ngưỡng docs/04 mục 2. */
  pass: { verdict: boolean; scam: boolean; falseAlarm: boolean; sourced: boolean; latency: boolean; traps: boolean };
};

export function summarize(scores: CaseScore[], runs: CaseRun[] = []): Summary {
  const graded = scores; // chế độ tư vấn (tu_van) chấm riêng khi có
  const ok = graded.filter((s) => s.verdictOk).length;
  const near = graded.filter((s) => s.verdictNear).length;
  const scam = scores.filter((s) => s.scamCaught !== undefined);
  const genuine = scores.filter((s) => s.falseAlarm !== undefined);
  const alarms = genuine.filter((s) => s.falseAlarm);
  const ms = scores.filter((s) => !s.error).map((s) => s.ms);
  const total = scores.reduce((a, s) => a + s.costUsd, 0);
  const links = { alive: 0, dead: 0, unknown: 0 };
  for (const r of runs) for (const v of Object.values(r.linkAlive ?? {})) links[v === true ? "alive" : v === false ? "dead" : "unknown"]++;
  const known = scores.filter((s) => s.foundKnownCheaper !== undefined);
  const p50 = percentile(ms, 50);
  const p90 = percentile(ms, 90);
  const rate = graded.length ? ok / graded.length : undefined;
  const leaked = scores.reduce((a, s) => a + s.trapLeaked.length, 0);
  const sourcedOk = scores.filter((s) => s.allSourced).length;
  return {
    n: scores.length,
    verdict: { ok, near, of: graded.length, rate },
    scamRecall: { caught: scam.filter((s) => s.scamCaught).length, of: scam.length },
    falseAlarms: { count: alarms.length, of: genuine.length, ids: alarms.map((s) => s.id) },
    sourced: { ok: sourcedOk, of: scores.length },
    links,
    traps: { leaked },
    knownCheaper: { found: known.filter((s) => s.foundKnownCheaper).length, of: known.length },
    latency: { p50, p90 },
    cost: { total, perCheck: scores.length ? total / scores.length : undefined },
    errors: scores.filter((s) => s.error).map((s) => `${s.id}: ${s.error}`),
    pass: {
      verdict: (rate ?? 0) >= 0.8,
      scam: scam.every((s) => s.scamCaught),
      falseAlarm: alarms.length === 0,
      sourced: sourcedOk === scores.length,
      latency: (p50 ?? Infinity) <= 25_000 && (p90 ?? Infinity) <= 45_000,
      traps: leaked === 0,
    },
  };
}

const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "–");
const sec = (ms?: number) => (ms === undefined ? "–" : `${(ms / 1000).toFixed(1)} s`);
const mark = (b: boolean) => (b ? "đạt" : "**chưa đạt**");

/** Bảng tóm tắt markdown (commit được, dùng cho slide – docs/04 mục 3). */
export function summaryMarkdown(s: Summary, scores: CaseScore[], meta: { split: string; model: string; at: string }): string {
  const lines = [
    `# Đánh giá TuTin – tập ${meta.split} – ${meta.at}`,
    "",
    `Model: \`${meta.model}\` · n = ${s.n}`,
    "",
    "| Chỉ số | Kết quả | Ngưỡng | |",
    "|---|---|---|---|",
    `| Kết luận đúng | ${s.verdict.ok}/${s.verdict.of} (${pct(s.verdict.ok, s.verdict.of)}), lệch nhẹ ${s.verdict.near} | ≥ 80% | ${mark(s.pass.verdict)} |`,
    `| Bắt lừa đảo | ${s.scamRecall.caught}/${s.scamRecall.of} | tất cả | ${s.scamRecall.of ? mark(s.pass.scam) : "chưa có món lừa đảo"} |`,
    `| Báo nhầm (món chính hãng) | ${s.falseAlarms.count}/${s.falseAlarms.of}${s.falseAlarms.ids.length ? ` (${s.falseAlarms.ids.join(", ")})` : ""} | 0 | ${mark(s.pass.falseAlarm)} |`,
    `| Có nguồn | ${s.sourced.ok}/${s.sourced.of} | 100% | ${mark(s.pass.sourced)} |`,
    `| Link chỗ rẻ hơn sống | ${s.links.alive} sống, ${s.links.dead} chết, ${s.links.unknown} cần kiểm tay | ≥ 95% | |`,
    `| Bẫy lọt vào chỗ rẻ hơn | ${s.traps.leaked} | 0 | ${mark(s.pass.traps)} |`,
    `| Tìm ra nơi rẻ hơn đã biết | ${s.knownCheaper.found}/${s.knownCheaper.of} | | |`,
    `| Độ trễ p50 / p90 | ${sec(s.latency.p50)} / ${sec(s.latency.p90)} | ≤ 25 / 45 s | ${mark(s.pass.latency)} |`,
    `| Chi phí ước tính | $${s.cost.total.toFixed(4)} cả bộ, $${(s.cost.perCheck ?? 0).toFixed(4)} / lượt | | |`,
    "",
    "| Món | Loại | Kết luận | Kỳ vọng | Thời gian | Ghi chú |",
    "|---|---|---|---|---|---|",
    ...scores.map(
      (c) =>
        `| ${c.id} | ${c.kind} | ${c.verdict ?? "–"} ${c.verdictOk ? "✓" : c.verdictNear ? "≈" : "✗"} | ${c.expected} | ${sec(c.ms)} | ${[
          c.falseAlarm ? "báo nhầm" : "",
          c.scamCaught === false ? "sót lừa đảo" : "",
          c.allSourced ? "" : "thiếu nguồn",
          c.trapLeaked.length ? "lọt bẫy" : "",
          c.error ?? "",
        ]
          .filter(Boolean)
          .join(", ")} |`,
    ),
  ];
  if (s.errors.length) lines.push("", `Lỗi: ${s.errors.join("; ")}`);
  return lines.join("\n") + "\n";
}
