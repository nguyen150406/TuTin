import { searchWeb, type SearchHit } from "@/lib/tools/search-web";
import { approvedDomains, isD30Denied } from "./knowledge";
import { hasPii } from "./pii";

// Data Access Gateway cho tìm kiếm công khai (Data Strategy mục 2, 4.2–4.4, 9: search_public_evidence).
// Mọi Agent gọi Tavily QUA ĐÂY, không gọi thẳng:
//  - Chặn truy vấn có PII (STK, SĐT, OTP, CCCD, email…) – không gửi ra ngoài.
//  - Chỉ tìm trong allowlist theo mục đích (Source Registry), lọc lại kết quả theo D30 (kể cả subdomain).
//  - Ngân sách mỗi phiên (SEARCH_MAX_CREDITS_PER_SESSION, mặc định 6; basic search = 1 credit) – không lặp vô hạn.

export type SearchPurpose = "scam_warning" | "policy" | "payment_safety";

export type SearchBudget = { maxCredits: number; used: number };

export type GatewayResult =
  | { status: "ok"; hits: SearchHit[] }
  | { status: "blocked_pii" | "no_domains" | "budget_exhausted" | "no_key" | "source_unavailable"; hits: [] };

export type GatewayDeps = { search?: typeof searchWeb };

/** Basic search = 1 credit; giữ chỗ 2 vì có thể tìm rộng thêm một lần (lib/tools/search-web.ts). */
export const CREDITS_PER_SEARCH = 2;

export async function searchPublicEvidence(query: string, purpose: SearchPurpose, budget: SearchBudget, deps: GatewayDeps = {}): Promise<GatewayResult> {
  const q = query.replace(/\s+/g, " ").trim().slice(0, 160);
  if (!q || hasPii(q)) return { status: "blocked_pii", hits: [] };
  const domains = approvedDomains(purpose).filter((d) => !isD30Denied(`https://${d}/`));
  if (!domains.length) return { status: "no_domains", hits: [] };
  // searchWeb có thể gọi 2 lần (lọc tên miền ra 0 kết quả → tìm rộng rồi lọc): giữ chỗ 2 credit, tính trước khi gọi.
  if (budget.used + CREDITS_PER_SEARCH > budget.maxCredits) return { status: "budget_exhausted", hits: [] };
  budget.used += CREDITS_PER_SEARCH;
  try {
    const hits = await (deps.search ?? searchWeb)(q, { domains, max: 5 });
    // Lọc lại phía server: không tin kết quả trả về (redirect, alias, subdomain).
    const safe = hits.filter((h) => !isD30Denied(h.url) && domains.some((d) => h.domain === d || h.domain.endsWith(`.${d}`)));
    return { status: "ok", hits: safe };
  } catch (e) {
    const code = (e as { code?: string }).code;
    return { status: code === "thieu_key" ? "no_key" : "source_unavailable", hits: [] };
  }
}
