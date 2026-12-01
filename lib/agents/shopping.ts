import { runCheck, type RunDeps } from "@/lib/agent/runner";
import type { CheckResult, Finding } from "@/lib/schema/check";
import type { CheckEvent } from "@/lib/schema/events";
import { retailerOf } from "@/lib/tools/retailers";
import type { AgentContext, AgentReport } from "./types";

// 01. Shopping Agent (Architecture mục 4.2). Tái dùng nguyên luồng thẩm định đã có (lib/agent/runner.ts: đọc trang,
// so giá nhà bán lẻ lớn, luật lừa đảo, kiểm chứng từng câu, giữ D30) thay vì viết lại. Khi chạy trong một "case"
// (vd ảnh chat đòi cọc + link sản phẩm), Orchestrator gọi agent này song song với Payment & Scam.

const PLAN = "p_shop";
const PRODUCT_HOST = /(^|\.)(shopee\.vn|shp\.ee|shope\.ee|tiktok\.com|lazada\.vn|tiki\.vn|ti\.ki)$/i;

/** Link sản phẩm đầu tiên trong chữ (sàn hoặc nhà bán lẻ lớn). */
export function findProductLink(text: string): string | undefined {
  for (const m of text.matchAll(/https?:\/\/[^\s<>"']+/gi)) {
    try {
      const u = new URL(m[0]);
      if (PRODUCT_HOST.test(u.hostname) || retailerOf(u.toString())) return u.toString();
    } catch {
      /* bỏ */
    }
  }
  return undefined;
}

export async function runShopping(ctx: AgentContext, link: string, deps: Omit<RunDeps, "llm">): Promise<AgentReport> {
  const trace: string[] = [];
  let result: CheckResult | undefined;
  let note: string | undefined;
  const forward = (e: CheckEvent) => {
    if (e.event === "step") ctx.emit({ event: "step", data: { ...e.data, id: `shop-${e.data.id}`, plan_step_id: PLAN } });
    else if (e.event === "result" && e.data.mode === "tham_dinh") result = e.data;
    else if (e.event === "ask") note = `Để kiểm món hàng, TuTin cần tên sản phẩm: ${e.data.question}`;
    else if (e.event === "error") note = e.data.message;
  };
  if (!ctx.llm) {
    return { agent: "shopping", status: "failed", risk_level: "unknown", findings: [], missing_information: ["Chưa kiểm được món hàng (thiếu cấu hình mô hình AI)."], recommended_actions: [], usage: { input_tokens: 0, output_tokens: 0 }, rounds: 0, searches: 0, trace };
  }
  // Mốc cứng của luồng thẩm định (42 giây mặc định) nằm trong hạn chót của case; chạy song song với agent khác.
  const out = await runCheck({ text: link }, forward, { ...deps, llm: ctx.llm });
  trace.push(...out.trace.map((t) => `shopping: ${t}`));
  const findings: Finding[] = [];
  if (result) {
    const srcEv = new Map<string, string>();
    for (const s of result.sources) srcEv.set(s.id, ctx.evidence.add({ source_type: "public_web", label: s.title, url: s.url, verification_status: "observed_not_independently_verified" }));
    let i = 0;
    for (const s of result.scam_signals) {
      findings.push({ id: `shop${++i}`, agent: "shopping", code: `product_${s.code}`, text: s.evidence, severity: s.severity, evidence_ids: s.source_ids.map((id) => srcEv.get(id)).filter((x): x is string => Boolean(x)), assessment: "observed_risk_signal" });
    }
    if (!result.scam_signals.length && result.reasons[0]) {
      const r = result.reasons[0];
      findings.push({ id: `shop${++i}`, agent: "shopping", code: "product_summary", text: r.text, severity: "nhe", evidence_ids: r.source_ids.map((id) => srcEv.get(id)).filter((x): x is string => Boolean(x)), assessment: "info" });
    }
  }
  const risk = result?.scam_signals.some((s) => s.severity === "nang") ? "high" : result?.verdict === "dung_mua" || result?.scam_signals.some((s) => s.severity === "vua") ? "medium" : result ? "low" : "unknown";
  return {
    agent: "shopping",
    status: result ? (result.partial ? "partial" : "complete") : "failed",
    risk_level: risk,
    findings,
    missing_information: note ? [note] : result ? [] : ["Chưa kiểm được món hàng trong link."],
    recommended_actions: result ? [{ type: "recheck_product", label: "Xem phiếu kiểm món hàng đầy đủ", text: result.product.url ?? link, requires_authorization: false }] : [],
    product: result ? { name: result.product.name, verdict: result.verdict, headline: result.headline, url: result.product.url } : undefined,
    usage: out.usage,
    rounds: out.rounds,
    searches: out.searches,
    trace,
  };
}
