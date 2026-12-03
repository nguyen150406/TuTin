import type { OrderView } from "@/lib/cho-mau/service";
import type { LlmClient, Usage } from "@/lib/llm";
import type { AfterSalesSummary, AgentName, CaseAction, CaseResult, CaseVerdict, FamilySummary, Finding, PaymentSummary, Platform, RiskLevel } from "@/lib/schema/check";
import type { CheckEvent, StepStatus } from "@/lib/schema/events";
import type { DecodedQr } from "@/lib/services/vietqr";
import type { PiiScan } from "@/lib/services/pii";
import type { SearchBudget } from "@/lib/services/search-gateway";
import type { EvidenceBook } from "./evidence";

// Hợp đồng giữa Orchestrator và các Agent nghiệp vụ (Architecture mục 7). Agent không gọi lẫn nhau:
// cần nghiệp vụ khác thì ghi vào `requests` để Orchestrator quyết định (mục 3.1).

export type AgentStatus = "complete" | "partial" | "failed";

export type AgentReport = {
  agent: AgentName;
  status: AgentStatus;
  risk_level: RiskLevel;
  /** Kết luận theo loại nhiệm vụ của agent (mục 8), nếu agent có. */
  verdict?: CaseVerdict;
  findings: Finding[];
  missing_information: string[];
  recommended_actions: CaseAction[];
  payment?: PaymentSummary;
  after_sales?: AfterSalesSummary;
  family?: FamilySummary;
  product?: CaseResult["product"];
  /** Agent khác mà agent này đề nghị Orchestrator gọi thêm (vd Payment thấy "hoàn tiền" → After-Sales). */
  requests?: AgentName[];
  /** Câu tìm cảnh báo / chính sách công khai cho vòng xác minh bổ sung (đã lọc PII). */
  followup_queries?: { purpose: "scam_warning" | "policy"; query: string }[];
  usage: Usage;
  rounds: number;
  searches: number;
  trace: string[];
  usedDraftKnowledge?: boolean;
};

/** Gợi ý từ form trên giao diện (người dùng tự điền, không xác minh). */
export type CaseHints = {
  task?: "auto" | "thanh_toan" | "sau_mua" | "gia_dinh";
  /** Người dùng đang kiểm giúp / nhờ người thân. */
  for_relative?: boolean;
  /** Đơn đã thanh toán trước (không phải COD) – theo lời người dùng. */
  order_paid?: boolean;
  /** Tên người nhận mà shop / người kia nói (để so với tên trong QR / tra cứu). */
  expected_name?: string;
  platform?: Platform;
  /** Ngày nhận hàng YYYY-MM-DD. */
  received_at?: string;
  /** Số ngày đổi trả người dùng đọc trong ứng dụng sàn. */
  return_days?: number;
  /** Khóa thiết bị (localStorage) để kiểm người thân đã đồng ý nhận cảnh báo. Không phải danh tính. */
  family_owner?: string;
  /** Mã đơn trên Chợ Mẫu (sàn mô phỏng) người dùng chọn – After-Sales đọc đơn qua API của sàn bằng khóa thiết bị. */
  cho_mau_order?: string;
};

export type StepFn = (label: string, plan: string) => (status: StepStatus, detail?: string) => void;

export type AgentContext = {
  /** Chữ ĐÃ CHE PII – dùng cho LLM, Tavily, lưu trữ. */
  text: string;
  pii: PiiScan;
  qrs: DecodedQr[];
  hints: CaseHints;
  evidence: EvidenceBook;
  llm?: LlmClient;
  step: StepFn;
  emit: (e: CheckEvent) => void;
  budget: SearchBudget;
  now: () => Date;
  /** Thời điểm hết giờ (ms epoch) – agent tự rút gọn khi gần hết. */
  deadline: number;
  services: AgentServices;
};

/** Service xác định mà agent được phép gọi (Tool allowlist – Architecture mục 11). Thay được trong test. */
export type AgentServices = {
  fetchImpl?: typeof fetch;
  lookup: { enabled: boolean; accessToken?: string };
  scamProvider: { enabled: boolean };
  urlReputation: { provider: "disabled" | "safe_browsing" | "web_risk"; apiKey?: string };
  fingerprintSecret: string;
  /** Ngân sách Tavily mỗi phiên (credit) và số câu tìm bổ sung tối đa (SEARCH_MAX_CREDITS_PER_SESSION / SEARCH_MAX_ROUNDS). */
  searchCredits: number;
  searchRounds: number;
  /** Số người thân đã đồng ý nhận cảnh báo của khóa thiết bị này (Consent Service). */
  familyActiveLinks?: (ownerKey: string) => Promise<number>;
  /** API đọc đơn của Chợ Mẫu (sàn mô phỏng) theo khóa thiết bị. */
  choMauOrder?: (buyerKey: string, orderId: string) => Promise<OrderView | undefined>;
};

export const emptyUsage = (): Usage => ({ input_tokens: 0, output_tokens: 0 });
