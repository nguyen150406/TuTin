import type { CaseVerdict, Finding, IndicatorStatus, LookupStatus, RiskLevel } from "@/lib/schema/check";

// Risk Policy Engine (Architecture mục 3, 6 bước 5, 8, 11 "Rules-first", "Fail safely").
// Logic xác định, LLM không đổi được:
//  - Có tín hiệu nặng → high. Có tín hiệu vừa → ít nhất medium.
//  - KHÔNG hạ mức vì review tốt, tên người nhận khớp, hay không có trong danh sách cảnh báo (NO_MATCH ≠ an toàn).
//  - Công cụ lỗi / thiếu quyền → giữ mức hiện có + ghi phần chưa xác minh; không bao giờ tự về low.
//  - low chỉ khi có đủ ngữ cảnh thanh toán để kiểm và không thấy tín hiệu đáng kể.

const ORDER: RiskLevel[] = ["unknown", "low", "medium", "high"];

/** Mức cao hơn (unknown < low < medium < high). */
export function maxRisk(...levels: RiskLevel[]): RiskLevel {
  return levels.reduce((a, b) => (ORDER.indexOf(b) > ORDER.indexOf(a) ? b : a), "unknown" as RiskLevel);
}

export type PaymentRiskInput = {
  findings: Finding[];
  /** Có yêu cầu chuyển tiền / QR / STK / link để kiểm. */
  hasPaymentContext: boolean;
  /** Chữ đủ dài để đánh giá (không phải 1–2 từ). */
  enoughText: boolean;
  urlReputations: IndicatorStatus[];
  lookup?: { status: LookupStatus; name_match: "true" | "false" | "unknown" };
};

export function paymentRisk(i: PaymentRiskInput): { risk: RiskLevel; verdict: CaseVerdict } {
  const nang = i.findings.some((f) => f.severity === "nang");
  const vua = i.findings.filter((f) => f.severity === "vua").length;
  const urlHit = i.urlReputations.includes("MATCH_FOUND");
  const nameMismatch = i.lookup?.status === "LOOKUP_OK" && i.lookup.name_match === "false";
  if (nang || urlHit || nameMismatch) return { risk: "high", verdict: "rui_ro_cao" };
  if (vua >= 2) return { risk: "high", verdict: "rui_ro_cao" };
  if (vua === 1) return { risk: "medium", verdict: "can_xac_minh" };
  if (!i.hasPaymentContext && !i.enoughText) return { risk: "unknown", verdict: "chua_du_du_lieu" };
  if (!i.hasPaymentContext) return { risk: "unknown", verdict: "chua_du_du_lieu" };
  // Nhẹ / không có tín hiệu trong dữ liệu đã kiểm: chưa thấy dấu hiệu đáng kể (không phải "an toàn").
  return { risk: "low", verdict: "chua_thay_dau_hieu" };
}

/** Kết luận chung của lượt: ưu tiên nhiệm vụ thanh toán (mất tiền), rồi sau mua. */
export function caseVerdict(parts: { payment?: CaseVerdict; afterSales?: CaseVerdict; risk: RiskLevel }): CaseVerdict {
  if (parts.risk === "high") return "rui_ro_cao";
  if (parts.payment && parts.payment !== "chua_du_du_lieu") return parts.payment;
  if (parts.afterSales) return parts.afterSales;
  if (parts.payment) return parts.payment;
  return parts.risk === "medium" ? "can_xac_minh" : parts.risk === "low" ? "chua_thay_dau_hieu" : "chua_du_du_lieu";
}
