import { describe, expect, it } from "vitest";
import { LlmError, type ChatRequest, type ChatResponse, type LlmClient } from "@/lib/llm";
import type { CaseResult } from "@/lib/schema/check";
import type { CheckEvent } from "@/lib/schema/events";
import { buildVietQr } from "@/lib/services/vietqr";
import { addDays } from "./after-sales";
import { routeByRules, runCase, type CaseRequest } from "./orchestrator";
import { detectPaymentSignals } from "./payment-rules";
import { maxRisk, paymentRisk } from "./risk-policy";
import type { AgentServices, CaseHints } from "./types";

// Kịch bản demo D01–D08 (Architecture mục 10). LLM giả lập: hoặc lỗi (chạy bằng luật), hoặc trả tool call định sẵn.

const noLlm: LlmClient = {
  provider: "groq",
  model: "fake",
  parallelTools: false,
  chat: async () => {
    throw new LlmError("thiếu key", "thieu_key");
  },
};

function scripted(answers: Record<string, unknown>): LlmClient & { calls: string[] } {
  const calls: string[] = [];
  return {
    provider: "groq",
    model: "fake",
    parallelTools: false,
    calls,
    chat: async (req: ChatRequest): Promise<ChatResponse> => {
      const name = req.tools[0].name;
      calls.push(name);
      const args = answers[name];
      if (!args) throw new LlmError("không có kịch bản", "loi_api");
      return { message: { role: "assistant", content: "", tool_calls: [{ id: "1", name, arguments: JSON.stringify(args) }] }, stop: "tool_calls", usage: { input_tokens: 100, output_tokens: 20 }, model: "fake", ms: 1 };
    },
  };
}

const services = (over: Partial<AgentServices> = {}): AgentServices => ({
  fetchImpl: (async () => new Response("", { status: 500 })) as unknown as typeof fetch, // VietQR banks API lỗi → bản chụp
  lookup: { enabled: false },
  scamProvider: { enabled: false },
  urlReputation: { provider: "disabled" },
  fingerprintSecret: "test-secret-1234567890",
  searchCredits: 6,
  searchRounds: 2,
  ...over,
});

async function run(raw: string, opts: { hints?: CaseHints; qrs?: string[]; llm?: LlmClient; services?: Partial<AgentServices>; search?: never } = {}) {
  const hints = opts.hints ?? {};
  const route = routeByRules(raw, hints, opts.qrs?.length ?? 0);
  if (route.kind !== "case" && route.kind !== "ambiguous") throw new Error(`route ${route.kind}`);
  const events: CheckEvent[] = [];
  const req: CaseRequest = { raw, qrs: opts.qrs ?? [], hints, route };
  const out = await runCase(req, (e) => events.push(e), { llm: opts.llm ?? noLlm, services: services(opts.services), tools: opts.search ? { searchWeb: opts.search } : undefined });
  const result = events.find((e) => e.event === "result")?.data as CaseResult | undefined;
  return { out, events, result: result!, route };
}

describe("định tuyến (Orchestrator, rules-first)", () => {
  it("link sản phẩm → luồng thẩm định cũ; câu tư vấn → tư vấn", () => {
    expect(routeByRules("https://tiki.vn/p279323604.html").kind).toBe("product");
    expect(routeByRules("cần mua máy lọc không khí khoảng 3 triệu").kind).toBe("advice");
    expect(routeByRules("Tai nghe Redmi Buds 6 Play").kind).toBe("product");
  });
  it("tin nhắn đòi cọc + link sản phẩm → Payment + Shopping song song", () => {
    const r = routeByRules("Shop bảo chuyển khoản trước 500k cọc ngoài sàn https://shopee.vn/abc-i.123.456");
    expect(r).toMatchObject({ kind: "case", task: "thanh_toan" });
    expect(r.kind === "case" && r.agents).toEqual(expect.arrayContaining(["payment_scam", "shopping"]));
  });
  it("hàng giao sai → After-Sales; giả hoàn tiền → Payment + After-Sales", () => {
    expect(routeByRules("Mình đặt áo đen size L nhưng nhận áo trắng size M")).toMatchObject({ kind: "case", agents: ["after_sales"] });
    const r = routeByRules("Nhân viên Shopee nhắn: đơn bị lỗi, chuyển 200k phí để được hoàn tiền, nhận hàng lỗi rồi");
    expect(r.kind === "case" && r.agents).toEqual(expect.arrayContaining(["payment_scam", "after_sales"]));
  });
  it("có mã QR → Payment; chữ dài không khớp luật → hỏi LLM", () => {
    expect(routeByRules("", {}, 1)).toMatchObject({ kind: "case", agents: ["payment_scam"] });
    expect(routeByRules("Chào em, chị là người bên công ty du lịch, hôm qua có nói chuyện với em về chuyến đi tháng sau đó").kind).toBe("ambiguous");
  });
});

describe("luật thanh toán", () => {
  it("bắt dấu hiệu, bỏ qua câu phủ định ngay trước", () => {
    expect(detectPaymentSignals("Bạn chuyển khoản trước giúp shop nhé").map((h) => h.code)).toContain("off_platform_transfer");
    expect(detectPaymentSignals("Shop không yêu cầu chuyển khoản trước, thanh toán khi nhận").map((h) => h.code)).not.toContain("off_platform_transfer");
    expect(detectPaymentSignals("Chưa nhận hàng, shipper bảo chuyển khoản phí ship").map((h) => h.code)).toContain("shipper_payment_request");
    expect(detectPaymentSignals("giá 500k chuyển khoản trước nhé").map((h) => h.code)).toContain("off_platform_transfer");
    expect(detectPaymentSignals("ban gui ma otp cho minh nhe").map((h) => h.code)).toContain("otp_request");
  });
});

describe("Risk Policy Engine", () => {
  it("không hạ mức; NO_MATCH không thành an toàn; thiếu ngữ cảnh → chưa đủ dữ liệu", () => {
    const f = (severity: "nang" | "vua" | "nhe") => ({ id: "x", agent: "payment_scam" as const, code: "c" + severity, text: "t", severity, evidence_ids: ["e1"], assessment: "observed_risk_signal" as const });
    expect(paymentRisk({ findings: [f("nang")], hasPaymentContext: true, enoughText: true, urlReputations: ["NO_MATCH"], lookup: { status: "LOOKUP_OK", name_match: "true" } }).risk).toBe("high");
    expect(paymentRisk({ findings: [], hasPaymentContext: false, enoughText: false, urlReputations: [] }).verdict).toBe("chua_du_du_lieu");
    expect(paymentRisk({ findings: [], hasPaymentContext: true, enoughText: true, urlReputations: ["NO_MATCH"] }).verdict).toBe("chua_thay_dau_hieu");
    expect(maxRisk("low", "high", "medium")).toBe("high");
  });
});

describe("kịch bản demo", () => {
  it("D02 – dụ chuyển cọc ngoài sàn để được giảm giá: rủi ro cao, có trích dẫn, có hướng dẫn", async () => {
    const { result } = await run("Shop nhắn: chị chuyển khoản trước 500k tiền cọc qua Zalo, em giảm 30% nếu chuyển khoản, hủy đơn trên Shopee đi ạ. Trong vòng 10 phút nhé.");
    expect(result.verdict).toBe("rui_ro_cao");
    expect(result.risk_level).toBe("high");
    const codes = result.findings.map((f) => f.code);
    expect(codes).toEqual(expect.arrayContaining(["off_platform_transfer", "deposit_request", "discount_for_transfer", "urgency_pressure"]));
    // Mọi phát hiện đều trỏ về bằng chứng có thật trong chữ đã che.
    for (const f of result.findings) expect(f.evidence_ids.length).toBeGreaterThan(0);
    const quoted = result.evidence.filter((e) => e.source_type === "user_text");
    expect(quoted.length).toBeGreaterThan(0);
    expect(result.actions.some((a) => a.type === "incident")).toBe(true);
    expect(result.uses_draft_knowledge).toBe(true); // kịch bản Scam KB đang draft → giao diện dán nhãn
    expect(result.family?.verdict).toBe("de_xuat_nho_nguoi_than"); // rủi ro cao → Family Guardian được gọi
  });

  it("D03 – shipper đòi tiền cho đơn đã thanh toán: mâu thuẫn, rủi ro cao", async () => {
    const { result } = await run("Shipper gọi bảo đơn của chị chưa thanh toán, chuyển khoản 350k cho shipper để giao", { hints: { order_paid: true } });
    expect(result.findings.find((f) => f.code === "prepaid_order_conflict")?.assessment).toBe("contradiction");
    expect(result.verdict).toBe("rui_ro_cao");
  });

  it("D04 – bố mẹ nhờ con kiểm: không lộ PII, chưa có consent thì không có nút gửi cảnh báo", async () => {
    const { result, out } = await run("Con ơi mẹ nhận tin nhắn: tài khoản của bạn sẽ bị khóa, gửi mã OTP cho nhân viên Vietcombank số 0912345678 để xác minh", {
      hints: { for_relative: true, family_owner: "a".repeat(32) },
      services: { familyActiveLinks: async () => 0 },
    });
    expect(result.verdict).toBe("rui_ro_cao");
    expect(JSON.stringify(result)).not.toContain("0912345678");
    expect(result.family?.can_alert).toBe(false);
    expect(result.actions.some((a) => a.type === "alert_family")).toBe(false);
    expect(result.actions.find((a) => a.type === "share_family")?.requires_authorization).toBe(true);
    expect(out.trace.join("\n")).not.toContain("0912345678");
  });

  it("D04b – người thân đã đồng ý → đề xuất gửi cảnh báo (vẫn cần bấm xác nhận)", async () => {
    const { result } = await run("Mẹ ơi con đang cấp cứu, chuyển gấp 5 triệu vào số này", { hints: { family_owner: "b".repeat(32) }, services: { familyActiveLinks: async () => 1 } });
    expect(result.family?.can_alert).toBe(true);
    expect(result.actions.find((a) => a.type === "alert_family")?.requires_authorization).toBe(true);
  });

  it("D05 – nhận sai màu, size: chỉ ra khác biệt, checklist, nháp khiếu nại, hạn theo số ngày người dùng nhập", async () => {
    const { result } = await run("Mình đặt áo màu đen size L trên Shopee nhưng nhận áo trắng size M, có quay video mở hộp", { hints: { received_at: "2026-11-28", return_days: 15 } });
    expect(result.task).toBe("sau_mua");
    expect(result.after_sales?.differences).toEqual([
      expect.objectContaining({ attribute: "Màu", ordered: "đen", received: "trắng" }),
      expect.objectContaining({ attribute: "Size", ordered: "L", received: "M" }),
    ]);
    expect(result.verdict).toBe("co_co_so");
    expect(result.after_sales?.complaint_draft).toContain('Màu: đặt "đen", nhận "trắng"');
    expect(result.after_sales?.deadline?.date).toBe(addDays("2026-11-28", 15));
    expect(result.after_sales?.checklist.find((c) => c.item.startsWith("Video"))?.have).toBe(true);
    expect(result.after_sales?.policy_notes.length).toBeGreaterThan(0);
  });

  it("D05b – thiếu ngày nhận: không tự đặt hạn", async () => {
    const { result } = await run("Mình đặt áo màu đen nhưng nhận áo trắng");
    expect(result.after_sales?.deadline).toBeUndefined();
    expect(result.verdict).toBe("can_bo_sung");
    expect(result.missing_information.join(" ")).toMatch(/ngày nhận/);
  });

  it("D07 – giả nhân viên sàn đòi phí hoàn tiền: Payment + After-Sales phối hợp", async () => {
    const { result } = await run("Em là nhân viên Shopee, đơn hàng lỗi sẽ được hoàn tiền, chị chuyển 200k phí xác minh để được hoàn tiền nhé");
    expect(result.agents).toEqual(expect.arrayContaining(["payment_scam", "after_sales"]));
    expect(result.findings.map((f) => f.code)).toContain("refund_fee");
    expect(result.verdict).toBe("rui_ro_cao");
  });

  it("D08 – QR không có trong danh sách cảnh báo: không đánh đồng với an toàn", async () => {
    const qr = buildVietQr({ bin: "970436", account: "0011223344", amount: 250000 });
    const { result } = await run("", { qrs: [qr] });
    expect(result.payment?.bank?.short_name).toBe("Vietcombank");
    expect(result.payment?.account_masked).toBe("•••• 3344");
    expect(result.payment?.indicator_status).toBe("NOT_AUTHORIZED");
    expect(result.risk_level).not.toBe("high");
    expect(result.headline).not.toMatch(/an toàn/i);
    expect(result.missing_information.join(" ")).toMatch(/Không thấy cảnh báo không có nghĩa là an toàn/);
    expect(JSON.stringify(result)).not.toContain("0011223344");
  });

  it("QR số tiền khác tin nhắn → mâu thuẫn", async () => {
    const qr = buildVietQr({ bin: "970422", account: "123456789", amount: 900000 });
    const { result } = await run("Bạn chuyển 500k tiền hàng theo mã này nhé", { qrs: [qr] });
    expect(result.findings.find((f) => f.code === "qr_mismatch")?.assessment).toBe("contradiction");
  });

  it("link giả trang sàn → dấu hiệu nặng (không mở link)", async () => {
    const { result } = await run("Bấm vào shopee-hoantien.xyz/nhan-tien để nhận lại tiền đơn hàng");
    expect(result.findings.find((f) => f.code === "suspicious_link")?.severity).toBe("nang");
    expect(result.payment?.urls[0]?.host).toBe("shopee-hoantien.xyz");
  });
});

describe("LLM chỉ được thêm tín hiệu có trích dẫn thật", () => {
  it("bỏ tín hiệu LLM bịa trích dẫn; giữ tín hiệu trích đúng", async () => {
    const llm = scripted({
      report_payment_signals: {
        signals: [
          { code: "prize_lure", quote: "chúc mừng bạn trúng iPhone" }, // không có trong nội dung → bỏ
          { code: "personal_info_request", quote: "chụp giúp em mặt trước mặt sau CCCD" },
        ],
        claimed_role: "nguoi_ban",
        asks_money: true,
      },
    });
    const { result, out } = await run("Để giữ đơn chị chụp giúp em mặt trước mặt sau CCCD rồi chuyển tiền cọc nhé", { llm });
    const codes = result.findings.map((f) => f.code);
    expect(codes).toContain("personal_info_request");
    expect(codes).not.toContain("prize_lure");
    expect(out.trace.join("\n")).toMatch(/bỏ prize_lure/);
    expect(llm.calls).toContain("report_payment_signals");
  });

  it("LLM lỗi → vẫn có kết quả bằng luật (fail safely)", async () => {
    const { result } = await run("Chuyển khoản trước 1tr5 cho shop qua Zalo nhé");
    expect(result.verdict).toBe("rui_ro_cao");
  });

  it("định tuyến mơ hồ: LLM chọn sau_mua", async () => {
    const llm = scripted({ route_request: { intent: "sau_mua" }, report_order_facts: { issue: "hang_loi", differences: [], platform: "khong_ro" } });
    const { result } = await run("Hôm trước mình có mua một cái quạt để bàn, dùng được hai hôm thì thấy kêu to bất thường và nóng ran cả thân máy", { llm });
    expect(result.agents).toContain("after_sales");
  });
});

describe("vòng xác minh bổ sung", () => {
  it("tìm cảnh báo chính thức qua gateway (allowlist), ghi bằng chứng web", async () => {
    const search = (async () => [{ title: "Cảnh báo thủ đoạn lừa đặt cọc", url: "https://bocongan.gov.vn/a", snippet: "…", domain: "bocongan.gov.vn" }]) as never;
    const { result } = await run("Chuyển khoản trước tiền cọc 300k ngoài sàn để giữ hàng nhé", { search });
    const web = result.evidence.find((e) => e.source_type === "public_web");
    expect(web?.url).toBe("https://bocongan.gov.vn/a");
    expect(result.findings.some((f) => f.code === "official_warning")).toBe(true);
  });
});

describe("điểm vào startCheck → Orchestrator", () => {
  it("lượt bảo vệ: bản ghi chỉ giữ chữ đã che, kết quả mode bao_ve", async () => {
    const { startCheck } = await import("@/lib/check/service");
    const { CheckStore, toView } = await import("@/lib/check/store");
    const store = new CheckStore();
    const started = await startCheck(
      { input: "Shop bảo chuyển khoản trước vào STK 0123456789 Vietcombank, gọi 0987654321", hints: { task: "thanh_toan" } },
      { store, repo: null, limits: null, llm: () => noLlm, services: services() },
    );
    if ("error" in started) throw new Error("không bắt đầu được");
    await started.done;
    const rec = store.get(started.record.id)!;
    expect(rec.input).not.toMatch(/0123456789|0987654321/);
    expect(rec.input).toContain("[STK •••• 6789]");
    const view = toView(rec);
    expect(view.result?.mode).toBe("bao_ve");
    expect(JSON.stringify(rec.events)).not.toMatch(/0123456789|0987654321/);
  });
});

describe("chưa cấu hình LLM", () => {
  it("lượt bảo vệ vẫn ra phiếu kiểm bằng luật khi tạo LLM ném lỗi (thiếu key)", async () => {
    const { startCheck } = await import("@/lib/check/service");
    const { CheckStore, toView } = await import("@/lib/check/store");
    const store = new CheckStore();
    const started = await startCheck(
      { input: "Chuyển khoản trước 500k tiền cọc qua Zalo nhé", hints: { task: "thanh_toan" } },
      {
        store,
        repo: null,
        limits: null,
        services: services(),
        llm: () => {
          throw new Error("Chưa có GROQ_API_KEY");
        },
      },
    );
    if ("error" in started) throw new Error("không bắt đầu được");
    await started.done;
    const view = toView(store.get(started.record.id)!);
    expect(view.result?.mode).toBe("bao_ve");
    expect(view.result?.mode === "bao_ve" && view.result.verdict).toBe("rui_ro_cao");
  });
});
