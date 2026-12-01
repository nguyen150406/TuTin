import policiesJson from "@/data/knowledge/policies.json";
import patternsJson from "@/data/knowledge/scam_patterns.json";
import registryJson from "@/data/registry/sources.json";
import type { Platform } from "@/lib/schema/check";

// Local RAG tối giản (Data Strategy mục 6.2, 7.2, 8): Scam KB + Policy KB + Source Registry nằm trong repo (data/),
// có trạng thái kiểm duyệt. Truy xuất bằng khớp mã tín hiệu / nền tảng – đủ cho 20–30 kịch bản; pgvector để sau khi KB lớn.

export type ReviewStatus = "draft" | "reviewed";

export type ScamPattern = {
  pattern_id: string;
  category: string;
  title: string;
  signals: string[];
  counterexamples: string[];
  required_evidence: string[];
  guidance: string;
  source: { title: string; url: string; published_at?: string } | null;
  review_status: ReviewStatus;
};

export type Policy = {
  policy_id: string;
  platform: Platform | "all";
  topic: "consumer_rights" | "return" | "warranty";
  title: string;
  summary: string;
  source_url: string;
  effective_from: string | null;
  return_days: number | null;
  review_status: ReviewStatus;
};

export type RegistrySource = { domain: string; type: string; purposes: string[]; permission_status: "approved" | "pending" | "denied_d30" };

export const SCAM_PATTERNS = patternsJson.patterns as ScamPattern[];
export const POLICIES = policiesJson.policies as Policy[];
export const REGISTRY = registryJson.sources as RegistrySource[];

/** Kịch bản khớp nhất: mọi tín hiệu của kịch bản đều có; ưu tiên kịch bản nhiều tín hiệu hơn (cụ thể hơn). */
export function matchPatterns(signals: Iterable<string>, max = 3): ScamPattern[] {
  const have = new Set(signals);
  const hits = SCAM_PATTERNS.filter((p) => p.signals.length > 0 && p.signals.every((s) => have.has(s))).sort((a, b) => b.signals.length - a.signals.length);
  // Bỏ kịch bản chung khi đã có kịch bản cụ thể bao trùm nó.
  const out: ScamPattern[] = [];
  for (const p of hits) {
    if (out.some((o) => p.signals.every((s) => o.signals.includes(s)))) continue;
    out.push(p);
    if (out.length >= max) break;
  }
  return out;
}

/** Chính sách theo nền tảng (+ luật chung). Production chỉ nên dùng bản reviewed; bản draft luôn kèm nhãn. */
export function retrievePolicies(platform: Platform | undefined, topic: Policy["topic"] = "return"): Policy[] {
  const own = platform && platform !== "khac" ? POLICIES.filter((p) => p.platform === platform && p.topic === topic) : [];
  const law = POLICIES.filter((p) => p.platform === "all");
  return [...own, ...law];
}

export function approvedDomains(purpose: string): string[] {
  return REGISTRY.filter((s) => s.permission_status === "approved" && s.purposes.includes(purpose)).map((s) => s.domain);
}

export const D30_DENIED = REGISTRY.filter((s) => s.permission_status === "denied_d30").map((s) => s.domain);

/** Hostname thuộc danh sách cấm D30 (kể cả subdomain). */
export function isD30Denied(url: string): boolean {
  try {
    const h = new URL(url).hostname.toLowerCase().replace(/\.$/, "");
    return D30_DENIED.some((d) => h === d || h.endsWith(`.${d}`));
  } catch {
    return true; // không đọc được URL → coi như không được phép
  }
}
