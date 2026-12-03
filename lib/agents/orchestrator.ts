import { z } from "zod";
import { isAdviceRequest, runAdvice } from "@/lib/agent/advice";
import { runCheck, type RunDeps, type RunOutcome } from "@/lib/agent/runner";
import { stripVi } from "@/lib/agent/scam-rules";
import type { Usage } from "@/lib/llm";
import { AgentName as AgentNameSchema, CaseResult, type AgentName, type CaseAction, type CaseTask, type CaseVerdict, type EvidenceItem, type Finding, type RiskLevel } from "@/lib/schema/check";
import type { CheckEvent, PlanStep, StepStatus } from "@/lib/schema/events";
import { describeCounts, scanPii } from "@/lib/services/pii";
import { searchPublicEvidence, type SearchBudget } from "@/lib/services/search-gateway";
import { extractUrls } from "@/lib/services/url-check";
import { decodeQrPayload } from "@/lib/services/vietqr";
import { nameOnlyLink } from "@/lib/tools/parse-link";
import { runAfterSales } from "./after-sales";
import { EvidenceBook, validateFindings } from "./evidence";
import { mentionsFamily, runFamilyGuardian } from "./family";
import { callStructured } from "./llm-call";
import { runPaymentScam } from "./payment-scam";
import { detectPaymentSignals } from "./payment-rules";
import { caseVerdict, maxRisk } from "./risk-policy";
import { findProductLink, runShopping } from "./shopping";
import { emptyUsage, type AgentContext, type AgentReport, type AgentServices, type CaseHints } from "./types";

// 00. Orchestrator Agent (TuTin_MVP_MultiAgent_Architecture.md mục 3, 4.1, 6).
//  1. Input Gateway: che PII (code), giải mã payload QR.
//  2. Định tuyến: luật trước; mơ hồ thì hỏi LLM (1 lượt nhỏ). Món hàng / tư vấn → luồng có sẵn (runCheck / runAdvice).
//  3. Chạy các agent nghiệp vụ độc lập SONG SONG; agent đề nghị agent khác (requests) → Orchestrator gọi thêm (không gọi chéo).
//  4. Vòng xác minh bổ sung có giới hạn (≤ SEARCH_MAX_ROUNDS, ngân sách credit): tìm cảnh báo / chính sách ở nguồn được phép.
//  5. Evidence Validator + Risk Policy Engine (code) → Family Guardian nếu cần → phiếu kiểm.
// Không lặp vô hạn, không suy diễn khi công cụ lỗi, không tự thực hiện hành động bên ngoài.

export const CASE_DEADLINE_MS = 55_000;

const PLAN_LABEL: Record<string, string> = {
  p_in: "Đọc nội dung, che thông tin riêng tư",
  p_route: "Hiểu bạn cần kiểm gì",
  p_shop: "Kiểm món hàng",
  p_pay: "Kiểm yêu cầu thanh toán",
  p_after: "Đối chiếu đơn hàng và chính sách",
  p_family: "Hướng dẫn và người thân",
  p_verify: "Kiểm lại bằng chứng",
};
const AGENT_PLAN: Partial<Record<AgentName, string>> = { shopping: "p_shop", payment_scam: "p_pay", after_sales: "p_after", family_guardian: "p_family" };

const AFTER_RE = /(?<![\p{L}])(nhận (được )?hàng|giao (sai|nhầm|thiếu)|nhận (sai|nhầm)|(?<!đơn(?: hàng)?(?: của (?:bạn|chị|anh|em|quý khách|mình))? (?:đã )?)bị lỗi(?!\s*(?:hệ thống|thanh toán|giao dịch|tài khoản|kỹ thuật))|bị hỏng|(?<!đơn )hàng lỗi(?!\s*(?:hệ thống|thanh toán|giao dịch))|đổi trả|trả hàng|đổi hàng|khiếu nại|hoàn hàng|khác mô tả|không giống (hình|mô tả))(?![\p{L}])|(?<![\p{L}])(đặt|order|mua)(?![\p{L}])[^.\n]{0,80}(nhưng|mà|lại|thì)\s+(?:(?:lại|shop|bên bán|người bán|họ|chỉ|được|em|mình|tôi)\s+){0,3}(nhận|giao|ship|gửi)(?![\p{L}])/iu;
const MESSAGE_RE = /\n|(?<![\p{L}])(?:chao (?:anh|chi|em|ban)|(?:anh|chi|em|ban|con|chau) oi|(?:toi|tui|minh|to) (?:co|da|dang|vua|nhan|muon|thay|mua|bi)|(?:shop|ho) (?:bao|noi|keu|nhan|gui|yeu cau)|hom (?:qua|truoc)|nhan tin|vui long|kinh gui|quy khach|giup (?:em|minh|anh|chi))(?![\p{L}])/iu;
const MESSAGE_END_RE = /(?<![\p{L}])(?:nhé|nha|ạ)\s*[.!?]?$/iu;

export type Route = { kind: "product" } | { kind: "advice" } | { kind: "case"; task: CaseTask; agents: AgentName[] } | { kind: "ambiguous" };

/** Định tuyến bằng luật (đồng bộ, không gọi mạng). Kết quả "ambiguous" → Orchestrator hỏi LLM. */
export function routeByRules(input: string, hints: CaseHints = {}, qrCount = 0): Route {
  const text = input.trim();
  const productLink = Boolean(findProductLink(text));
  const payHits = detectPaymentSignals(text).map((h) => h.code);
  const payment = qrCount > 0 || payHits.some((c) => c !== "money_request") || (payHits.includes("money_request") && !productLink);
  const after = AFTER_RE.test(text);
  const task = hints.task && hints.task !== "auto" ? hints.task : undefined;
  const agents = (list: (AgentName | false | undefined)[]) => [...new Set(list.filter((a): a is AgentName => Boolean(a)))];

  if (task === "thanh_toan" || task === "gia_dinh") return { kind: "case", task: task === "gia_dinh" ? "gia_dinh" : "thanh_toan", agents: agents(["payment_scam", productLink && "shopping", after && "after_sales"]) };
  if (task === "sau_mua") return { kind: "case", task: "sau_mua", agents: agents(["after_sales", payment && "payment_scam"]) };
  if (payment || after) {
    return {
      kind: "case",
      task: payment && after ? "tong_hop" : payment ? "thanh_toan" : "sau_mua",
      agents: agents([payment && "payment_scam", after && "after_sales", payment && productLink && "shopping"]),
    };
  }
  if (hints.for_relative) return { kind: "case", task: "gia_dinh", agents: ["payment_scam"] };
  if (productLink) return { kind: "product" };
  if (isAdviceRequest(text)) return { kind: "advice" };
  // Tên sản phẩm sao chép từ sàn thường dài. Dành định tuyến mơ hồ cho tin nhắn, link trần hoặc chữ quá dài để là tên.
  if (text.length >= 60 && !/https?:\/\//i.test(text)) {
    if (MESSAGE_RE.test(stripVi(text)) || MESSAGE_END_RE.test(text) || extractUrls(text, 1).length || !nameOnlyLink(text)) return { kind: "ambiguous" };
  }
  return { kind: "product" };
}

// Dấu hiệu tiền / lừa đảo trong chữ đã bỏ dấu (stripVi) – dùng khi LLM định tuyến lỗi.
const MONEY_CUE = /(?<![\p{L}\d])(?:chuyen(?! doi)|nap tien|coc|stk|so tai khoan|ck|ngan hang|hoan tien|nhan (?:lai )?tien|zalo|telegram|trung thuong|otp|cong an|toa an)(?![\p{L}\d])/iu;

/**
 * LLM định tuyến lỗi: có dấu hiệu tiền hoặc link lạ (link sản phẩm đã được luật bắt trước đó) → kiểm thanh toán;
 * còn lại → kiểm món hàng (luồng chính, không đoán là lừa đảo).
 */
export function fallbackIntent(text: string): "thanh_toan" | "kiem_mon_hang" {
  return MONEY_CUE.test(stripVi(text)) || extractUrls(text, 1).length > 0 ? "thanh_toan" : "kiem_mon_hang";
}

const RouteInput = z.object({ intent: z.enum(["kiem_mon_hang", "thanh_toan", "sau_mua", "tu_van", "khac"]) });

export type CaseRequest = { raw: string; qrs: string[]; hints: CaseHints; route: Extract<Route, { kind: "case" | "ambiguous" }> };

export type CaseDeps = RunDeps & { services: AgentServices };

/** Cắt chuỗi dài ở ranh giới từ (không để "trang c…"); từ đầu quá dài thì mới cắt giữa từ. */
const clip = (s: string, n: number) => {
  const chars = [...s];
  if (chars.length <= n) return s;
  const head = chars.slice(0, n - 1).join(""); // chừa 1 ký tự cho "…"
  const cut = chars[n - 1] === " " ? head.length : head.lastIndexOf(" ");
  return `${(cut > n * 0.6 ? head.slice(0, cut) : head).replace(/[\s,;:–-]+$/u, "")}…`;
};
const lowerFirst = (s: string) => (s ? s[0].toLowerCase() + s.slice(1) : s);

function headlineFor(verdict: CaseVerdict, findings: Finding[], diff?: string, issue?: string): string {
  const top = findings.find((f) => f.severity === "nang") ?? findings.find((f) => f.severity === "vua");
  switch (verdict) {
    case "rui_ro_cao":
      return clip(top ? `Dấu hiệu chính: ${lowerFirst(top.text)}` : "Có dấu hiệu lừa đảo – đừng chuyển tiền khi chưa xác minh", 90);
    case "can_xac_minh":
      return clip(top ? `Dấu hiệu cần kiểm: ${lowerFirst(top.text)}` : "Kiểm tra tên người nhận và số tiền trước khi chuyển", 90);
    case "chua_thay_dau_hieu":
      return "Chưa thấy dấu hiệu đáng kể – vẫn xem tên người nhận trước khi chuyển";
    case "co_co_so":
      return clip(diff ? `Hàng nhận khác đơn: ${diff}` : "Hàng nhận có vấn đề, đủ bằng chứng để gửi yêu cầu", 90);
    case "can_bo_sung":
      return issue === "chua_giao" ? "Đơn chưa giao tới – hỏi shop và gửi yêu cầu hỗ trợ trong ứng dụng" : "Nên bổ sung bằng chứng rồi gửi yêu cầu đổi trả trong ứng dụng";
    case "chua_xac_dinh":
      return "Chưa xác định được vấn đề của đơn hàng – bạn mô tả thêm nhé";
    default:
      return "Chưa đủ dữ liệu để kết luận";
  }
}

const SEV_ORDER = { nang: 0, vua: 1, nhe: 2 } as const;

export async function runCase(req: CaseRequest, emit: (e: CheckEvent) => void, deps: CaseDeps): Promise<RunOutcome> {
  const nowMs = deps.now ?? Date.now;
  const now = () => new Date(nowMs());
  const started = nowMs();
  const deadline = started + CASE_DEADLINE_MS;
  const trace: string[] = [];
  const usage: Usage = emptyUsage();
  let rounds = 0;
  let searches = 0;
  let seq = 0;
  const step = (label: string, plan: string) => {
    const id = `c${++seq}`;
    emit({ event: "step", data: { id, plan_step_id: plan, status: "running", label } });
    return (status: StepStatus, detail?: string) => emit({ event: "step", data: { id, plan_step_id: plan, status, label, detail } });
  };
  const plan = (ids: string[]): PlanStep[] => ids.map((id) => ({ id, label: PLAN_LABEL[id] }));
  const outcome = (status: RunOutcome["status"], extra: Partial<RunOutcome> = {}): RunOutcome => ({
    status,
    notes: [],
    usage,
    rounds,
    toolCalls: 0,
    ms: nowMs() - started,
    submitted: status === "result",
    trace,
    usageByModel: rounds ? { [deps.llm.model]: usage } : {},
    searches,
    ...extra,
  });

  // 1. Input Gateway.
  emit({ event: "plan", data: { steps: plan(req.route.kind === "ambiguous" ? ["p_in", "p_route"] : ["p_in", ...req.route.agents.map((a) => AGENT_PLAN[a]!), "p_family", "p_verify"]) } });
  const doneIn = step("Che số tài khoản, số điện thoại, mã bí mật", "p_in");
  const qrs = req.qrs.slice(0, 3).map(decodeQrPayload);
  // Mã QR chỉ chứa chữ (không phải VietQR / link): đọc phần chữ như tin nhắn, che thông tin nhạy cảm như chữ người dùng gõ.
  const qrText = qrs.flatMap((q) => (q.kind === "text" ? [q.text] : []));
  const pii = scanPii([req.raw.trim(), ...qrText].filter(Boolean).join("\n"));
  const piiDetail = describeCounts(pii.counts);
  doneIn("done", [piiDetail ? `Đã che ${piiDetail}` : "Không có thông tin nhạy cảm", qrs.length ? `${qrs.length} mã QR` : ""].filter(Boolean).join(" · "));

  // 2. Định tuyến mơ hồ → LLM (1 lượt). Món hàng / tư vấn → chuyển cho luồng có sẵn.
  let route = req.route;
  if (route.kind === "ambiguous") {
    const doneRoute = step("Đọc yêu cầu của bạn", "p_route");
    const res = await callStructured(deps.llm, {
      name: "route_request",
      description: "Phân loại yêu cầu của người dùng để chọn agent xử lý.",
      schema: RouteInput,
      timeoutMs: 8_000,
      maxTokens: 200,
      prompt: `Người dùng gửi (đã che thông tin cá nhân):\n"""${pii.masked.slice(0, 1200)}"""\nintent: kiem_mon_hang (hỏi về một món hàng cụ thể) | thanh_toan (tin nhắn / yêu cầu chuyển tiền, mã QR, link lạ, nghi lừa đảo) | sau_mua (hàng nhận bị lỗi, giao sai, đổi trả) | tu_van (cần mua gì) | khac.`,
    });
    rounds++;
    usage.input_tokens += res.usage.input_tokens;
    usage.output_tokens += res.usage.output_tokens;
    const intent = res.data?.intent ?? fallbackIntent(pii.masked);
    trace.push(`route LLM: ${intent}${res.data ? "" : ` (lỗi: ${res.error}, mặc định ${intent})`}`);
    doneRoute("done", { kiem_mon_hang: "Kiểm món hàng", thanh_toan: "Kiểm yêu cầu thanh toán", sau_mua: "Hỗ trợ sau mua", tu_van: "Tư vấn chọn mua", khac: "Kiểm dấu hiệu lừa đảo" }[intent]);
    if (intent === "kiem_mon_hang" || intent === "tu_van") {
      // Bản ghi lượt này đã lưu chữ đã che; model và tìm kiếm của luồng món hàng / tư vấn cũng chỉ nhận bản đã che.
      const out = intent === "tu_van" ? await runAdvice(pii.masked, emit, deps) : await runCheck({ text: pii.masked }, emit, deps);
      return { ...out, rounds: out.rounds + rounds, usage: { input_tokens: out.usage.input_tokens + usage.input_tokens, output_tokens: out.usage.output_tokens + usage.output_tokens }, trace: [...trace, ...out.trace] };
    }
    route = { kind: "case", task: intent === "sau_mua" ? "sau_mua" : "thanh_toan", agents: intent === "sau_mua" ? ["after_sales"] : ["payment_scam"] };
    emit({ event: "plan", data: { steps: plan(["p_in", "p_route", ...route.agents.map((a) => AGENT_PLAN[a]!), "p_family", "p_verify"]) } });
  }

  const evidence = new EvidenceBook(pii.masked, now);
  const budget: SearchBudget = { maxCredits: deps.services.searchCredits, used: 0 };
  const ctx: AgentContext = { text: pii.masked, pii, qrs, hints: req.hints, evidence, llm: deps.llm, step, emit, budget, now, deadline, services: deps.services };

  // 3. Agent nghiệp vụ song song (độc lập); lỗi một agent không làm hỏng cả lượt.
  const reports: AgentReport[] = [];
  const failed = (agent: AgentName, e: unknown): AgentReport => {
    trace.push(`${agent}: lỗi ${e instanceof Error ? e.message : String(e)}`);
    return { agent, status: "failed", risk_level: "unknown", findings: [], missing_information: ["Một phần kiểm tra gặp lỗi, kết quả có thể chưa đầy đủ."], recommended_actions: [], usage: emptyUsage(), rounds: 0, searches: 0, trace: [] };
  };
  const runAgent = (a: AgentName): Promise<AgentReport> => {
    const p =
      a === "payment_scam"
        ? runPaymentScam(ctx)
        : a === "after_sales"
          ? runAfterSales(ctx)
          : a === "shopping"
            ? runShopping(ctx, findProductLink(req.raw) ?? "", { tools: deps.tools, parseLink: deps.parseLink, cache: deps.cache, cacheOnly: deps.cacheOnly, now: deps.now, sleep: deps.sleep })
            : Promise.reject(new Error(`agent không hỗ trợ ở bước này: ${a}`));
    // Hủy hẹn giờ khi agent xong: không để lại timer chạy tiếp và không ghi "hết giờ" nhầm vào trace.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<AgentReport>((resolve) => {
      timer = setTimeout(() => resolve(failed(a, new Error("hết giờ"))), Math.max(1_000, deadline - nowMs() - 2_000));
    });
    return Promise.race([p.catch((e) => failed(a, e)), timeout]).finally(() => clearTimeout(timer));
  };
  // After-Sales chạy kèm kiểm thanh toán (tin có chữ "nhận hàng", "hoàn tiền"…) mà chữ không tả món hàng nào bị sai / lỗi:
  // không đưa vào phiếu, tránh bảng bằng chứng mở hộp và bản nháp khiếu nại đổi trả vô cớ. Chỉ model đoán (không có câu
  // trích) cũng không tính. Người dùng chọn mục Đổi trả (task sau_mua) thì luôn giữ.
  // "Chưa nhận hàng" trong tin đòi tiền là bối cảnh của yêu cầu thanh toán, không phải khiếu nại giao chậm.
  const noProductProblem = (r: AgentReport) => r.agent === "after_sales" && route.task !== "sau_mua" && !r.after_sales?.differences.length && !r.findings.some((f) => f.code.startsWith("issue_") && f.code !== "issue_chua_giao");
  // Bằng chứng của agent bị bỏ (chính sách đổi trả, luật người tiêu dùng…) cũng bỏ, trừ khi agent khác dùng chung.
  const evidenceIds = (r: AgentReport) => [...r.findings.flatMap((f) => f.evidence_ids), ...(r.after_sales?.policy_notes.flatMap((p) => p.evidence_ids) ?? []), ...(r.after_sales?.differences.flatMap((d) => d.evidence_ids) ?? [])];
  const droppedEvidence = new Set<string>();
  const dropReport = (r: AgentReport) => evidenceIds(r).forEach((id) => droppedEvidence.add(id));
  const wave1 = route.agents.filter((a) => a !== "family_guardian");
  for (const r of await Promise.all(wave1.map(runAgent))) {
    if (noProductProblem(r) && wave1.includes("payment_scam")) {
      trace.push("after_sales: không thấy món hàng bị sai / lỗi, bỏ khỏi phiếu kiểm thanh toán");
      dropReport(r);
      continue;
    }
    reports.push(r);
  }

  // Agent đề nghị nghiệp vụ khác (vd Payment thấy "hoàn tiền" → After-Sales đối chiếu chính sách): Orchestrator gọi thêm 1 đợt.
  const requested = [...new Set(reports.flatMap((r) => r.requests ?? []))].filter((a) => a !== "family_guardian" && a !== "shopping" && !wave1.includes(a) && !reports.some((r) => r.agent === a));
  if (requested.length && deadline - nowMs() > 10_000) {
    trace.push(`orchestrator: gọi thêm ${requested.join(", ")} theo đề nghị của agent`);
    for (const r of await Promise.all(requested.map(runAgent))) {
      if (noProductProblem(r)) {
        trace.push("after_sales (gọi thêm): không thấy món hàng bị sai / lỗi, bỏ khỏi phiếu");
        dropReport(r);
        continue;
      }
      reports.push(r);
    }
  }
  if (droppedEvidence.size) {
    for (const r of reports) evidenceIds(r).forEach((id) => droppedEvidence.delete(id));
    evidence.remove(droppedEvidence);
  }

  // 4. Vòng xác minh bổ sung (có ngân sách) – tìm cảnh báo / chính sách ở nguồn chính thức được phép.
  const queries = reports.flatMap((r) => r.followup_queries ?? []);
  const extraFindings: Finding[] = [];
  const maxRounds = deps.services.searchRounds;
  if (queries.length && maxRounds > 0 && deadline - nowMs() > 8_000) {
    const doneV = step("Tìm cảnh báo / chính sách ở nguồn chính thức", "p_verify");
    let found = 0;
    let status: string = "ok";
    for (const q of queries.slice(0, maxRounds)) {
      const r = await searchPublicEvidence(q.query, q.purpose, budget, { search: deps.tools?.searchWeb });
      status = r.status;
      if (r.status === "ok") searches++;
      for (const h of r.hits.slice(0, 2)) {
        const id = evidence.add({ source_type: "public_web", label: h.title, url: h.url, excerpt: h.snippet.slice(0, 200), verification_status: "official_source" });
        found++;
        if (q.purpose === "policy") {
          const as = reports.find((x) => x.agent === "after_sales")?.after_sales;
          as?.policy_notes.push({ text: `Nguồn tham khảo: ${h.title}`, evidence_ids: [id] });
        } else {
          extraFindings.push({ id: `orc${extraFindings.length + 1}`, agent: "orchestrator", code: "official_warning", text: `Nguồn chính thức có cảnh báo liên quan: ${clip(h.title, 80)}`, severity: "nhe", evidence_ids: [id], assessment: "info" });
        }
      }
      if (r.status !== "ok") break;
    }
    trace.push(`verify search: ${found} nguồn, ${budget.used}/${budget.maxCredits} credit, ${status}`);
    doneV(found ? "done" : "skipped", found ? `${found} nguồn` : status === "no_key" ? "Chưa bật tìm kiếm" : status === "budget_exhausted" ? "Hết ngân sách tìm kiếm" : "Không thấy nguồn phù hợp");
  }

  // 5. Evidence Validator + Risk Policy Engine.
  const doneCheck = step("Kiểm lại từng phát hiện có bằng chứng", "p_verify");
  const all = [...reports.flatMap((r) => r.findings), ...extraFindings];
  const { kept, dropped } = validateFindings(all, evidence);
  for (const d of dropped) trace.push(`validator: bỏ ${d.id} (${d.why})`);
  // Kết quả mua hàng tốt vẫn không xác minh được yêu cầu thanh toán đi kèm.
  const agentRisks = reports.map((r) => r.agent === "shopping" && r.risk_level === "low" ? "unknown" : r.risk_level);
  const risk: RiskLevel = maxRisk(...agentRisks, ...kept.filter((f) => f.severity === "nang").map(() => "high" as RiskLevel));
  doneCheck("done", `${kept.length} phát hiện có nguồn${dropped.length ? `, bỏ ${dropped.length}` : ""}`);

  const pay = reports.find((r) => r.agent === "payment_scam");
  const after = reports.find((r) => r.agent === "after_sales");
  const shop = reports.find((r) => r.agent === "shopping");
  const task: CaseTask = route.task === "gia_dinh" ? "gia_dinh" : pay && after ? "tong_hop" : after && !pay ? "sau_mua" : "thanh_toan";

  // Family Guardian: theo nhu cầu (kiểm giúp người thân / người lớn tuổi) hoặc khi rủi ro từ vừa trở lên.
  if (req.hints.for_relative || route.task === "gia_dinh" || mentionsFamily(pii.masked) || risk === "high" || risk === "medium") {
    reports.push(await runFamilyGuardian(ctx, { task, risk }).catch((e) => failed("family_guardian", e)));
  }
  const fam = reports.find((r) => r.agent === "family_guardian");

  const verdict = caseVerdict({ payment: pay?.verdict, afterSales: after?.verdict, risk });
  const diff = after?.after_sales?.differences.map((d) => `${lowerFirst(d.attribute)} ${d.ordered} → ${d.received}`).join(", ");

  const actions: CaseAction[] = [];
  for (const a of reports.flatMap((r) => r.recommended_actions)) if (!actions.some((x) => x.type === a.type && x.label === a.label)) actions.push(a);
  const order: CaseAction["type"][] = ["advise", "incident", "verify_official", "copy_complaint", "add_calendar", "alert_family", "share_family", "recheck_product"];
  actions.sort((a, b) => order.indexOf(a.type) - order.indexOf(b.type));

  const result = {
    mode: "bao_ve" as const,
    partial: reports.some((r) => r.status !== "complete"),
    task,
    verdict,
    risk_level: risk,
    headline: headlineFor(verdict, kept, diff, after?.after_sales?.issue),
    agents: ["orchestrator", ...reports.map((r) => r.agent)].filter((a, i, arr) => arr.indexOf(a) === i).map((a) => AgentNameSchema.parse(a)),
    findings: kept.sort((a, b) => SEV_ORDER[a.severity] - SEV_ORDER[b.severity]),
    evidence: evidence.items as EvidenceItem[],
    missing_information: [...new Set(reports.flatMap((r) => r.missing_information))],
    actions,
    payment: pay?.payment,
    after_sales: after?.after_sales,
    family: fam?.family,
    product: shop?.product,
    uses_draft_knowledge: reports.some((r) => r.usedDraftKnowledge),
    checked_at: now().toISOString(),
  };

  for (const r of reports) {
    usage.input_tokens += r.usage.input_tokens;
    usage.output_tokens += r.usage.output_tokens;
    rounds += r.rounds;
    searches += r.searches;
    trace.push(...r.trace);
  }

  const parsed = CaseResult.safeParse(result);
  if (!parsed.success) {
    trace.push(`case schema lỗi: ${parsed.error.issues.slice(0, 3).map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`);
    emit({ event: "error", data: { code: "loi_he_thong", message: "Có lỗi khi lập phiếu kiểm, bạn thử lại nhé" } });
    emit({ event: "done", data: {} });
    return outcome("error", { error: "case_schema" });
  }
  emit({ event: "result", data: parsed.data });
  emit({ event: "done", data: {} });
  trace.push(`case: task=${task} agents=${parsed.data.agents.join(",")} risk=${risk} verdict=${verdict}`);
  return outcome("result", { case: parsed.data });
}
