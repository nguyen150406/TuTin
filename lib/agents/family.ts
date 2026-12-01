import type { CaseAction, CaseTask, FamilySummary, RiskLevel } from "@/lib/schema/check";
import { emptyUsage, type AgentContext, type AgentReport } from "./types";

// 04. Family Guardian Agent (Architecture mục 4.5; Data Strategy mục 7.3).
// Phần "agentic": chọn cách hướng dẫn hợp tình huống (rủi ro, nhiệm vụ, người lớn tuổi) và đề xuất có nên nhờ người thân.
// Phần quyền hạn (consent, phạm vi, chống gửi lặp, gửi thật) thuộc Consent / Notification Service (lib/family/service.ts):
// agent chỉ ĐỀ XUẤT; gửi cảnh báo cần người dùng bấm xác nhận và service kiểm consent ngay lúc gửi.
// Không theo dõi bí mật, người thân không chặn giao dịch hay điều khiển tài khoản.

const PLAN = "p_family";

const ELDER_RE = /(?<![\p{L}])(bố mẹ|ba mẹ|ông bà|mẹ tôi|bố tôi|mẹ mình|bố mình|người lớn tuổi|con ơi|cháu ơi|nhờ con|nhờ cháu|người thân)(?![\p{L}])/iu;

export function simpleSteps(task: CaseTask, risk: RiskLevel): string[] {
  if (risk === "high")
    return [
      "Dừng lại. Chưa chuyển tiền, chưa bấm link, chưa đọc mã cho ai.",
      "Gọi cho con cháu hoặc người bạn tin để cùng xem.",
      "Tự mở app ngân hàng hoặc app mua sắm để kiểm tra – không dùng link trong tin nhắn.",
      "Nếu lỡ chuyển tiền: gọi ngay số tổng đài in sau thẻ ngân hàng.",
    ];
  if (task === "sau_mua")
    return ["Giữ nguyên hàng, hộp và tem nhãn, chưa vứt đi.", "Chụp ảnh và quay video hàng nhận được.", "Gửi yêu cầu đổi trả ngay trong ứng dụng mua hàng – nhờ con cháu làm giúp nếu khó."];
  if (risk === "medium")
    return ["Chưa chuyển tiền vội.", "Mở app ngân hàng, đọc kỹ tên người nhận và số tiền.", "Thấy không chắc thì gửi kết quả này cho người thân cùng xem."];
  if (risk === "unknown")
    return ["TuTin chưa đủ dữ liệu để kết luận.", "Chưa chuyển tiền nếu chưa tự xác minh người nhận và số tiền trong app ngân hàng.", "Có thể gửi phiếu này cho người thân xem cùng."];
  return ["Chưa thấy dấu hiệu đáng kể trong nội dung đã kiểm.", "Vẫn đọc kỹ tên người nhận trong app ngân hàng trước khi bấm chuyển.", "Không đọc mã OTP cho bất kỳ ai."];
}

export async function runFamilyGuardian(ctx: AgentContext, input: { task: CaseTask; risk: RiskLevel }): Promise<AgentReport> {
  const done = ctx.step("Chuẩn bị hướng dẫn cho người thân", PLAN);
  const trace: string[] = [];
  const elder = Boolean(ctx.hints.for_relative) || ELDER_RE.test(ctx.text);
  let active = 0;
  if (ctx.hints.family_owner && ctx.services.familyActiveLinks) {
    try {
      active = await ctx.services.familyActiveLinks(ctx.hints.family_owner);
    } catch {
      trace.push("family: không đọc được danh sách người thân (bỏ qua, chỉ chia sẻ thủ công)");
    }
  }
  const suggest = input.risk === "high" || input.risk === "medium" || elder;
  const family: FamilySummary = {
    verdict: suggest ? "de_xuat_nho_nguoi_than" : "co_the_tu_xu_ly",
    simple_steps: simpleSteps(input.task, input.risk),
    can_alert: active > 0 && (input.risk === "high" || input.risk === "medium"),
  };
  const actions: CaseAction[] = [
    { type: "share_family", label: "Gửi người thân xem", text: "Link phiếu kiểm đã che số tài khoản, số điện thoại và mã bí mật.", requires_authorization: true },
  ];
  if (family.can_alert) actions.push({ type: "alert_family", label: `Báo ${active} người thân đã đồng ý nhận cảnh báo`, requires_authorization: true });
  trace.push(`family: elder=${elder}, active_links=${active}, risk=${input.risk} → ${family.verdict}`);
  done("done", family.verdict === "de_xuat_nho_nguoi_than" ? "Nên nhờ người thân xem cùng" : "Có thể tự xử lý");
  return {
    agent: "family_guardian",
    status: "complete",
    risk_level: input.risk,
    findings: [],
    missing_information: [],
    recommended_actions: actions,
    family,
    usage: emptyUsage(),
    rounds: 0,
    searches: 0,
    trace,
  };
}

export const mentionsFamily = (text: string) => ELDER_RE.test(text);
