import { describe, expect, it, vi } from "vitest";
import { LlmError, type ChatRequest, type ChatResponse, type LlmClient } from "@/lib/llm";
import type { CaseResult } from "@/lib/schema/check";
import type { CheckEvent } from "@/lib/schema/events";
import { buildVietQr } from "@/lib/services/vietqr";
import { addDays } from "./after-sales";
import { fallbackIntent, routeByRules, runCase, type CaseRequest } from "./orchestrator";
import { detectPaymentSignals } from "./payment-rules";
import { maxRisk, paymentRisk } from "./risk-policy";
import * as shopping from "./shopping";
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
  it("\"đơn hàng bị lỗi hệ thống\" là kịch bản lừa, không phải hàng lỗi → không soạn khiếu nại đổi trả", () => {
    const r = routeByRules("Chào chị, đơn hàng của chị bị lỗi hệ thống. Chị chuyển khoản 300k phí xác minh vào STK 0123456789 để em hoàn tiền nhé.");
    expect(r.kind === "case" && r.agents).toEqual(["payment_scam"]);
    const real = routeByRules("Tôi nhận hàng bị lỗi, nồi chiên không lên nguồn");
    expect(real.kind === "case" && real.agents).toContain("after_sales");
  });
  it("tin lừa \"lỗi hệ thống … hoàn tiền\" từ tab Chuyển tiền: không kèm phần đổi trả (bằng chứng mở hộp, khiếu nại)", async () => {
    const { result } = await run("Chào chị, đơn hàng của chị bị lỗi hệ thống. Chị chuyển khoản 300k phí xác minh vào STK 0123456789 Vietcombank để em hoàn tiền nhé.", { hints: { task: "thanh_toan" } });
    expect(result.findings.map((f) => f.code)).toContain("refund_fee");
    expect(result.agents).not.toContain("after_sales");
    expect(result.after_sales).toBeUndefined();
    expect(result.actions.some((a) => a.type === "copy_complaint")).toBe(false);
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
    expect(routeByRules("Chao em, chi la nguoi ben cong ty du lich, hom qua co noi chuyen voi em ve chuyen di thang sau do").kind).toBe("ambiguous");
  });
  it("giữ luồng thẩm định cho tên món dài sao chép từ sàn", () => {
    expect(routeByRules("Tai nghe Bluetooth Sony WH-1000XM5 chống ồn chủ động phiên bản màu đen").kind).toBe("product");
    expect(routeByRules("Kem chống nắng dịu nhẹ cho trẻ em và em bé dạng sữa chai lớn 150 ml").kind).toBe("product");
    expect(routeByRules("Bộ lọc không khí dùng trong phòng lớn và phòng ngủ gia đình loại A").kind).toBe("product");
  });
});

describe("luật thanh toán", () => {
  it("bắt dấu hiệu, bỏ qua câu phủ định ngay trước", () => {
    expect(detectPaymentSignals("Bạn chuyển khoản trước giúp shop nhé").map((h) => h.code)).toContain("off_platform_transfer");
    expect(detectPaymentSignals("Shop không yêu cầu chuyển khoản trước, thanh toán khi nhận").map((h) => h.code)).not.toContain("off_platform_transfer");
  });

  it("luật theo ranh giới từ và đúng dấu: không bắt nhầm 'cốc', 'check', 'Coca'; vẫn bắt chữ không dấu", () => {
    const codes = (t: string) => detectPaymentSignals(t).map((h) => h.code);
    expect(codes("Mua cốc giữ nhiệt 500ml")).toEqual([]);
    expect(codes("check đơn giúp em, Coca cola giảm giá")).toEqual([]);
    expect(codes("nắp chai bị hở")).toEqual([]);
    expect(codes("dat coc truoc 200k nhe")).toContain("deposit_request");
    expect(codes("chuyen khoản truoc cho shop")).toContain("off_platform_transfer");
    expect(codes("Shop bảo ck trước 500k")).toContain("off_platform_transfer");
  });

  it("LLM định tuyến lỗi: có dấu hiệu tiền mới kiểm thanh toán, còn lại kiểm món hàng", () => {
    expect(fallbackIntent("Tôi được người lạ nhắn bảo chuyển khoản 2 triệu để nhận quà")).toBe("thanh_toan");
    expect(fallbackIntent("Tôi đang phân vân cái nồi chiên Philips HD9252 có bền không, mọi người dùng thấy sao?")).toBe("kiem_mon_hang");
    expect(fallbackIntent("Cáp chuyển đổi USB-C sang HDMI, mình dùng cho laptop được không ạ?")).toBe("kiem_mon_hang");
    expect(detectPaymentSignals("Chưa nhận hàng, shipper bảo chuyển khoản phí ship").map((h) => h.code)).toContain("shipper_payment_request");
    expect(detectPaymentSignals("giá 500k chuyển khoản trước nhé").map((h) => h.code)).toContain("off_platform_transfer");
    expect(detectPaymentSignals("ban gui ma otp cho minh nhe").map((h) => h.code)).toContain("otp_request");
  });
});

describe("tin bình thường không báo động giả, tin lừa không kèm phần đổi trả", () => {
  it.each([
    "Shop xác nhận đơn hàng của bạn: Áo thun nam size L, giá 199k, giao hàng COD, bạn thanh toán khi nhận hàng nhé.",
    "Shop giao hàng miễn phí toàn quốc, bạn thanh toán khi nhận nha",
    "Đơn của bạn đã đóng gói, shipper sẽ thu phí ship 30k khi giao, bạn kiểm hàng rồi trả tiền mặt nhé",
  ])("shop xác nhận đơn trả khi nhận hàng: không báo shipper đòi tiền, không kèm phần đổi trả – %s", async (text) => {
    const { result } = await run(text, { hints: { task: "thanh_toan" } });
    expect(result.findings.map((f) => f.code)).not.toContain("shipper_payment_request");
    expect(["chua_thay_dau_hieu", "chua_du_du_lieu"]).toContain(result.verdict);
    expect(result.task).toBe("thanh_toan");
    expect(result.agents).not.toContain("after_sales");
    expect(result.after_sales).toBeUndefined();
    // Bằng chứng của phần đổi trả đã bỏ (chính sách đổi trả, luật người tiêu dùng) không còn sót trong phiếu.
    expect(result.evidence.filter((e) => e.source_type === "knowledge_base")).toEqual([]);
  });

  it("vẫn bắt shipper đòi chuyển khoản / đòi thêm phí", () => {
    const codes = (t: string) => detectPaymentSignals(t).map((h) => h.code);
    expect(codes("Shipper bảo chị đóng thêm phí 20k mới giao")).toContain("shipper_payment_request");
    expect(codes("Bên giao hàng nhắn chị chuyển khoản 250k tiền hàng trước")).toContain("shipper_payment_request");
    // "chưa" phủ định việc nhận hàng, không phủ định yêu cầu chuyển khoản sau "mà".
    expect(codes("Chưa nhận hàng mà shipper bảo chuyển khoản 30k phí ship trước")).toContain("shipper_payment_request");
  });

  it("tin shipper đòi chuyển khoản có chữ \"nhận hàng\": không kèm bảng bằng chứng mở hộp", async () => {
    const { result } = await run("Em là shipper, chị chuyển khoản 30k phí ship giúp em nhé, nhận hàng rồi kiểm tra", { hints: { task: "thanh_toan" } });
    expect(result.findings.map((f) => f.code)).toContain("shipper_payment_request");
    expect(result.after_sales).toBeUndefined();
    expect(result.missing_information.join(" ")).not.toMatch(/Video quay lúc mở hộp|đã đặt gì/);
  });

  it.each([
    "Bên mình hỗ trợ hoàn tiền đơn lỗi, bạn tải app SupportShopee.apk về để làm thủ tục",
    "Đơn hàng của bạn bị lỗi, bạn chuyển 300k phí kích hoạt để được hoàn tiền nhé",
  ])("\"đơn (hàng) lỗi\" trong tin lừa không phải hàng lỗi → không soạn khiếu nại – %s", async (text) => {
    const { result } = await run(text, { hints: { task: "thanh_toan" } });
    expect(result.verdict).toBe("rui_ro_cao");
    expect(result.after_sales).toBeUndefined();
    expect(result.actions.some((a) => a.type === "copy_complaint")).toBe(false);
    expect(result.evidence.some((e) => /người tiêu dùng|đổi trả|trả hàng/i.test(e.label))).toBe(false);
  });

  it("nhận hàng lỗi thật kèm đòi phí: vẫn đủ cả hai phần", async () => {
    const { result } = await run("Mình nhận hàng bị lỗi màn hình, shop bảo chuyển 50k phí xác minh để được hoàn tiền", { hints: { task: "thanh_toan" } });
    expect(result.findings.map((f) => f.code)).toEqual(expect.arrayContaining(["refund_fee", "issue_hang_loi"]));
    expect(result.task).toBe("tong_hop");
    expect(result.after_sales?.complaint_draft).toBeTruthy();
  });
});

describe("Gemini lỗi: luật vẫn bắt tin lừa rõ ràng", () => {
  it.each([
    "Chúc mừng bạn đã trúng thưởng iPhone 15 trong chương trình tri ân khách hàng. Vui lòng nộp phí 500k để nhận quà",
    "Chuc mung ban trung thuong xe SH, dong phi 2tr de nhan giai",
    "Shop báo: đơn của chị bị giữ ở kho, chị nộp 150k phí lưu kho để được giao",
    "Bưu kiện quốc tế của bạn đang bị giữ, cần đóng 1tr2 phí thông quan để nhận hàng",
  ])("đòi nộp phí trước để nhận thưởng / nhận hàng → rủi ro cao – %s", async (text) => {
    const { result } = await run(text, { hints: { task: "thanh_toan" } });
    expect(result.findings.map((f) => f.code)).toContain("fee_to_receive");
    expect(result.verdict).toBe("rui_ro_cao");
  });

  it("phí ship trả khi nhận hàng không phải đòi phí trước", () => {
    const codes = (t: string) => detectPaymentSignals(t).map((h) => h.code);
    expect(codes("Bạn thanh toán phí ship 30k khi nhận hàng nhé")).not.toContain("fee_to_receive");
    expect(codes("Shop không thu phí nhận quà, quà gửi kèm đơn")).not.toContain("fee_to_receive");
    expect(codes("Chương trình khách hàng may mắn: quà gửi kèm đơn sau, bạn không cần đóng tiền")).not.toContain("fee_to_receive");
  });

  it("giả CSKH sàn kéo sang Zalo để hoàn tiền → rủi ro cao", async () => {
    const { result } = await run("Chào bạn, mình là nhân viên CSKH Shopee. Đơn hàng của bạn gặp sự cố, bạn kết bạn Zalo 0912345678 để được hỗ trợ hoàn tiền nhé", { hints: { task: "thanh_toan" } });
    expect(result.findings.map((f) => f.code)).toEqual(expect.arrayContaining(["unverified_support_channel", "off_platform_transfer"]));
    expect(result.verdict).toBe("rui_ro_cao");
    expect(JSON.stringify(result)).not.toContain("0912345678");
  });
});

describe("Risk Policy Engine", () => {
  it("không hạ mức; NO_MATCH không thành an toàn; thiếu ngữ cảnh → chưa đủ dữ liệu", () => {
    const f = (severity: "nang" | "vua" | "nhe") => ({ id: "x", agent: "payment_scam" as const, code: "c" + severity, text: "t", severity, evidence_ids: ["e1"], assessment: "observed_risk_signal" as const });
    expect(paymentRisk({ findings: [f("nang")], hasPaymentContext: true, enoughText: true, urlReputations: ["NO_MATCH"], verifiedContext: true }).risk).toBe("high");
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

  it.each([
    ["Mình đặt mẫu hoa nhí mà shop giao mẫu kẻ sọc", "giao_sai"],
    ["Đặt 3 hộp mà chỉ nhận được 2 hộp", "giao_sai"],
    ["Order váy dài nhưng bên bán gửi váy ngắn", "giao_sai"],
  ])("Gemini lỗi: \"đặt X mà shop giao Y\" vẫn ra vấn đề và bản nháp khiếu nại – %s", async (text, issue) => {
    expect(routeByRules(text)).toMatchObject({ kind: "case", task: "sau_mua" });
    const { result } = await run(text, { hints: { task: "sau_mua" } });
    expect(result.after_sales?.issue).toBe(issue);
    expect(result.verdict).toBe("can_bo_sung");
    expect(result.after_sales?.complaint_draft).toContain("Hàng giao không đúng đơn đã đặt");
  });

  it("đơn chưa giao / giao chậm: không đòi ảnh hàng nhận, video mở hộp; bản nháp nói chưa nhận được hàng", async () => {
    const { result } = await run("Mình đặt nồi cơm điện trên Lazada 10 ngày rồi mà vẫn chưa giao, nhắn shop không trả lời", { hints: { task: "sau_mua" } });
    expect(result.after_sales?.issue).toBe("chua_giao");
    expect(result.verdict).toBe("can_bo_sung");
    expect(result.headline).not.toMatch(/đổi trả/);
    expect(result.after_sales?.checklist.map((c) => c.item).join(" ")).not.toMatch(/mở hộp|sản phẩm nhận được/);
    expect(result.missing_information.join(" ")).not.toMatch(/đã đặt gì|nhận được gì|ngày nhận hàng/);
    expect(result.after_sales?.complaint_draft).toMatch(/chưa nhận được hàng/);
    expect(result.after_sales?.complaint_draft).not.toMatch(/Tôi đã nhận đơn hàng/);
  });

  it("muốn trả hàng vì không vừa: có vấn đề và bản nháp, nhắc điều kiện tem mác", async () => {
    const { result } = await run("Mình muốn trả hàng vì áo không vừa", { hints: { task: "sau_mua" } });
    expect(result.after_sales?.issue).toBe("doi_y");
    expect(result.verdict).toBe("can_bo_sung");
    expect(result.after_sales?.complaint_draft).toMatch(/không vừa/);
    expect(result.missing_information.join(" ")).toMatch(/tem mác/);
  });

  it("\"chưa nhận hàng\" trong tin shipper đòi tiền không thành khiếu nại giao chậm", async () => {
    const { result } = await run("Chưa nhận hàng mà shipper bảo chuyển khoản 30k phí ship trước", { hints: { task: "thanh_toan" } });
    expect(result.findings.map((f) => f.code)).toContain("shipper_payment_request");
    expect(result.after_sales).toBeUndefined();
  });

  it("D05b – thiếu ngày nhận: không tự đặt hạn", async () => {
    const { result } = await run("Mình đặt áo màu đen nhưng nhận áo trắng");
    expect(result.after_sales?.deadline).toBeUndefined();
    expect(result.verdict).toBe("can_bo_sung");
    expect(result.missing_information.join(" ")).toMatch(/ngày nhận/);
  });

  it("D07 – giả nhân viên sàn đòi phí hoàn tiền: rủi ro cao, \"đơn hàng lỗi\" không thành khiếu nại hàng lỗi", async () => {
    const { result } = await run("Em là nhân viên Shopee, đơn hàng lỗi sẽ được hoàn tiền, chị chuyển 200k phí xác minh để được hoàn tiền nhé");
    expect(result.findings.map((f) => f.code)).toContain("refund_fee");
    expect(result.verdict).toBe("rui_ro_cao");
    expect(result.agents).not.toContain("after_sales");
    expect(result.actions.some((a) => a.type === "copy_complaint")).toBe(false);
  });

  it("D08 – chỉ có QR và thiếu quyền tra cứu: chưa đủ dữ liệu", async () => {
    const qr = buildVietQr({ bin: "970436", account: "0011223344", amount: 250000 });
    const { result } = await run("", { qrs: [qr] });
    expect(result.payment?.bank?.short_name).toBe("Vietcombank");
    expect(result.payment?.account_masked).toBe("•••• 3344");
    expect(result.payment?.indicator_status).toBe("NOT_AUTHORIZED");
    expect(result.payment?.lookup_status).toBe("NOT_AUTHORIZED");
    expect(result.risk_level).toBe("unknown");
    expect(result.verdict).toBe("chua_du_du_lieu");
    expect(result.headline).not.toMatch(/an toàn/i);
    expect(result.missing_information.join(" ")).toMatch(/Không thấy cảnh báo không có nghĩa là an toàn/);
    expect(JSON.stringify(result)).not.toContain("0011223344");
    expect(result.actions.some((action) => action.type === "verify_official")).toBe(true);
  });

  it.each(["Xin mọi người xem giúp mã QR này với nhé", "Cho mình hỏi QR này ghi 250.000đ có đúng không?"])("QR chưa được xác minh dù có thêm mô tả: %s", async (text) => {
    const qr = buildVietQr({ bin: "970436", account: "0011223344", amount: 250000 });
    const { result } = await run(text, { qrs: [qr], hints: { for_relative: true } });
    expect(result.risk_level).toBe("unknown");
    expect(result.verdict).toBe("chua_du_du_lieu");
    expect(result.family?.simple_steps[0]).toContain("chưa đủ dữ liệu");
  });

  it("tên trả về từ tra cứu chỉ đủ để đối chiếu khi có tên kỳ vọng", async () => {
    const qr = buildVietQr({ bin: "970436", account: "0011223344" });
    const fetchImpl: typeof fetch = async (input) => String(input).endsWith("/lookup")
      ? Response.json({ data: { accountName: "CUA HANG MAU" } })
      : new Response(null, { status: 500 });
    const options = { qrs: [qr], services: { lookup: { enabled: true, accessToken: "fixture" }, fetchImpl } };

    const unchecked = (await run("", options)).result;
    expect(unchecked.payment).toMatchObject({ lookup_status: "LOOKUP_OK", name_match: "unknown", indicator_status: "NOT_AUTHORIZED" });
    expect(unchecked.risk_level).toBe("unknown");

    const matched = (await run("", { ...options, hints: { expected_name: "CUA HANG MAU" } })).result;
    expect(matched.payment?.name_match).toBe("true");
    expect(matched.risk_level).toBe("low");
  });

  it("thẩm định món hàng không làm mức rủi ro thấp khi QR chưa được xác minh", async () => {
    const stub = vi.spyOn(shopping, "runShopping").mockResolvedValue({
      agent: "shopping", status: "complete", risk_level: "low", findings: [], missing_information: [],
      recommended_actions: [], usage: { input_tokens: 0, output_tokens: 0 }, rounds: 0, searches: 0, trace: [],
    });
    try {
      const qr = buildVietQr({ bin: "970436", account: "0011223344" });
      const { result } = await run("https://tiki.vn/p279323604.html", { qrs: [qr] });
      expect(stub).toHaveBeenCalledOnce();
      expect(result).toMatchObject({ risk_level: "unknown", verdict: "chua_du_du_lieu" });
    } finally {
      stub.mockRestore();
    }
  });

  it("QR chỉ chứa chữ: đọc phần chữ như tin nhắn (luật + LLM), không lộ số tài khoản", async () => {
    const llm = scripted({ report_payment_signals: { signals: [], claimed_role: "nguoi_ban", asks_money: true } });
    const { result, events } = await run("", { qrs: ["Ban chuyen tien coc 500k vao STK 0123456789 de giu hang nhe. Đặt cọc trước mới giao."], llm });
    expect(result.findings.map((f) => f.code)).toContain("deposit_request");
    expect(llm.calls).toContain("report_payment_signals");
    expect(result.payment?.account_masked).toBe("•••• 6789");
    const qrEv = result.evidence.find((e) => e.source_type === "user_qr");
    expect(qrEv?.excerpt).not.toMatch(/Không đọc được/);
    expect(JSON.stringify(events)).not.toContain("0123456789");
  });

  it("QR chỉ chứa chữ không liên quan tiền: nói rõ mã không phải mã chuyển khoản", async () => {
    const { result } = await run("", { qrs: ["WIFI:S:QuanCafe;T:WPA;P:matkhau123;;"] });
    expect(result.verdict).toBe("chua_du_du_lieu");
    expect(result.missing_information.join(" ")).toMatch(/không phải mã chuyển khoản/);
    expect(result.missing_information.join(" ")).not.toMatch(/Chưa đọc được yêu cầu chuyển tiền, mã QR/);
    expect(JSON.stringify(result.evidence)).not.toContain("matkhau123");
  });

  it("QR số tiền khác tin nhắn → mâu thuẫn", async () => {
    const qr = buildVietQr({ bin: "970422", account: "123456789", amount: 900000 });
    const { result } = await run("Bạn chuyển 500k tiền hàng theo mã này nhé", { qrs: [qr] });
    expect(result.findings.find((f) => f.code === "qr_mismatch")?.assessment).toBe("contradiction");
  });

  it("QR số tiền gấp 10 lần số ghi không đơn vị \"1.250.000\" → mâu thuẫn", async () => {
    const qr = buildVietQr({ bin: "970436", account: "0011223344", amount: 12_500_000 });
    const { result } = await run("Bạn chuyển 1.250.000 tiền hàng theo mã này nhé", { qrs: [qr], hints: { task: "thanh_toan" } });
    expect(result.findings.map((f) => f.code)).toContain("qr_mismatch");
  });

  it.each([
    ["Áo 350k, ship 30k nhé bạn, chuyển khoản theo mã QR", 380_000],
    ["Tổng đơn 1tr250 bạn chuyển giúp shop nha", 1_250_000],
    ["Tiền hàng 1 triệu 250 nghìn, chuyển theo mã nhé", 1_250_000],
  ])("QR đúng tổng tiền đã nói không bị báo lệch – %s", async (text, amount) => {
    const qr = buildVietQr({ bin: "970436", account: "0011223344", amount });
    const { result } = await run(text, { qrs: [qr], hints: { task: "thanh_toan" } });
    expect(result.findings.map((f) => f.code)).not.toContain("qr_mismatch");
  });

  it("kiểm đủ ba mã VietQR, giữ bằng chứng riêng và nhận ra mâu thuẫn từ các mã sau", async () => {
    const qrs = [
      buildVietQr({ bin: "970436", account: "0011223344", amount: 500000 }),
      buildVietQr({ bin: "970436", account: "0011225566", amount: 600000 }),
      buildVietQr({ bin: "970436", account: "0011227788", amount: 700000 }),
    ];
    const { result } = await run("Bạn chuyển 500k tiền hàng theo mã này nhé", { qrs, services: { searchRounds: 0 } });
    const evidence = result.evidence.filter((item) => item.source_type === "user_qr");
    expect(evidence.map((item) => item.excerpt)).toEqual([
      expect.stringContaining("3344"),
      expect.stringContaining("5566"),
      expect.stringContaining("7788"),
    ]);
    expect(result.findings.find((item) => item.code === "qr_mismatch")?.evidence_ids).toEqual(expect.arrayContaining([evidence[1].id, evidence[2].id]));
    expect(result.payment?.account_masked).toBe("•••• 3344");
    expect(result.verdict).toBe("can_xac_minh");
  });

  it("giữ đúng bằng chứng khi một QR sai số tiền và QR khác sai tên", async () => {
    const qrs = [
      buildVietQr({ bin: "970436", account: "0011223344", amount: 600000, name: "CUA HANG MAU A" }),
      buildVietQr({ bin: "970436", account: "0011225566", amount: 500000, name: "CUA HANG MAU B" }),
    ];
    const { result } = await run("Bạn chuyển 500k tiền hàng theo mã này nhé", { qrs, hints: { expected_name: "CUA HANG MAU A" }, services: { searchRounds: 0 } });
    const qrEvidence = result.evidence.filter((item) => item.source_type === "user_qr");
    const sourcesFor = (code: string) => qrEvidence.filter((item) => result.findings.find((finding) => finding.code === code)?.evidence_ids.includes(item.id));
    expect(sourcesFor("qr_mismatch")).toEqual([qrEvidence[0]]);
    expect(sourcesFor("qr_name_mismatch")).toEqual([qrEvidence[1]]);
    expect(result.actions.filter((item) => item.label === "Mã QR không khớp người nhận / số tiền đã nói")).toHaveLength(1);
  });

  it("giữ kết quả so tên QR mà không phát tên hoặc nội dung chuyển khoản thô", async () => {
    const name = "NGUYEN MAU A";
    const purpose = "buyer@example.invalid";
    const expectedName = "TRAN MAU B";
    const qr = buildVietQr({ bin: "970436", account: "0011223344", name, purpose });
    const { result, events } = await run("", { qrs: [qr], hints: { expected_name: expectedName }, services: { searchRounds: 0 } });
    expect(result.findings.find((item) => item.code === "qr_name_mismatch")?.text).toContain("Tên trong mã QR không khớp");
    const serialized = JSON.stringify(events);
    for (const value of [name, purpose, expectedName, "0011223344"]) expect(serialized).not.toContain(value);
  });

  it("lọc tên, ghi chú và đuôi tài khoản QR khi đọc lại phiếu cũ", async () => {
    const { CheckStore, toView } = await import("@/lib/check/store");
    const qr = buildVietQr({ bin: "970436", account: "0011223344" });
    const { result } = await run("", { qrs: [qr] });
    const qrEvidence = result.evidence.find((item) => item.source_type === "user_qr")!;
    const archived = {
      ...result,
      payment: { ...result.payment!, qr_name: "NGUYEN MAU A", purpose: "buyer@example.invalid" },
      evidence: [
        { ...qrEvidence, label: "Mã QR bạn tải lên (giải mã trên máy bạn)", excerpt: `${qrEvidence.excerpt} · tên in trong mã: NGUYEN MAU A` },
        { ...qrEvidence, id: "old-hint", source_type: "user_text" as const, label: "Tên người nhận bạn được báo", excerpt: "TRAN MAU B" },
      ],
    };
    const store = new CheckStore();
    const record = store.create("(mã QR)");
    store.append(record.id, { event: "step", data: { id: "qr", label: "Đọc mã QR", status: "done", detail: "Vietcombank · •••• 3344" } });
    store.append(record.id, { event: "result", data: archived });
    const view = toView(record);
    expect(view.result?.mode === "bao_ve" && view.result.evidence[0].excerpt).toBe(qrEvidence.excerpt?.replace("•••• 3344", "••••"));
    expect(view.result?.mode === "bao_ve" && view.result.payment?.account_masked).toBe("••••");
    const serialized = JSON.stringify(view);
    for (const value of ["NGUYEN MAU A", "TRAN MAU B", "buyer@example.invalid", "3344"]) expect(serialized).not.toContain(value);
  });

  it("tiêu đề phiếu dài được cắt ở ranh giới từ, không cụt chữ", async () => {
    const { result } = await run("Bạn nhận được hoàn tiền 500.000đ, bấm vào link https://shopee-refund.top/claim để nhận", { hints: { task: "thanh_toan" } });
    const top = result.findings[0];
    const full = `Dấu hiệu chính: ${top.text[0].toLowerCase()}${top.text.slice(1)}`;
    expect(result.headline.endsWith("…")).toBe(true);
    const kept = result.headline.slice(0, -1);
    expect(full.startsWith(kept)).toBe(true);
    expect(full[kept.length]).toBe(" ");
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

  it("shop nhờ chuyển khoản theo mã QR đúng số tiền: Gemini gắn \"giao dịch ngoài sàn\" mà tin không nhắc sàn / Zalo thì bỏ", async () => {
    const quote = "chuyển khoản 350k tiền áo theo mã QR này giúp shop nha";
    const llm = scripted({ report_payment_signals: { signals: [{ code: "off_platform_transfer", quote }], claimed_role: "nguoi_ban", asks_money: true } });
    const qr = buildVietQr({ bin: "970436", account: "0011223344", amount: 350_000 });
    const { result, out } = await run(`Dạ chị ${quote}, shop gửi hàng trong ngày ạ`, { qrs: [qr], llm, hints: { task: "thanh_toan" } });
    expect(result.findings.map((f) => f.code)).not.toContain("off_platform_transfer");
    expect(result.verdict).not.toBe("rui_ro_cao");
    expect(out.trace.join("\n")).toMatch(/off_platform_transfer/);

    const kept = await run("Chị hủy đơn trên Shopee rồi chuyển khoản 350k cho em theo mã này nhé", {
      qrs: [qr],
      llm: scripted({ report_payment_signals: { signals: [{ code: "off_platform_transfer", quote: "hủy đơn trên Shopee rồi chuyển khoản" }], claimed_role: "nguoi_ban", asks_money: true } }),
      hints: { task: "thanh_toan" },
    });
    expect(kept.result.findings.map((f) => f.code)).toContain("off_platform_transfer");
  });

  it("LLM lỗi → vẫn có kết quả bằng luật (fail safely)", async () => {
    const { result } = await run("Chuyển khoản trước 1tr5 cho shop qua Zalo nhé");
    expect(result.verdict).toBe("rui_ro_cao");
  });

  it("định tuyến mơ hồ chuyển sang kiểm món hàng: chữ gửi tiếp cho model vẫn là bản đã che", async () => {
    const seen: string[] = [];
    const llm: LlmClient = {
      provider: "groq",
      model: "fake",
      parallelTools: false,
      chat: async (req: ChatRequest): Promise<ChatResponse> => {
        seen.push(JSON.stringify(req.messages));
        const name = req.tools[0]?.name;
        if (name !== "route_request") throw new LlmError("dừng", "loi_api");
        return { message: { role: "assistant", content: "", tool_calls: [{ id: "1", name, arguments: JSON.stringify({ intent: "kiem_mon_hang" }) }] }, stop: "tool_calls", usage: { input_tokens: 1, output_tokens: 1 }, model: "fake", ms: 1 };
      },
    };
    const text = "Chào shop, mình muốn hỏi nồi chiên Philips HD9252 còn hàng không, mình ở gần, sđt mình 0912345678 nhé";
    await run(text, { llm });
    expect(seen.length).toBeGreaterThan(1);
    expect(seen.join("\n")).not.toContain("0912345678");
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
