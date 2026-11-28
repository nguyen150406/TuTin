import type { CheckEvidence } from "@/lib/agent/ledger";
import { defaultRepo, EVIDENCE_MS, type CheckRepo } from "./repo";

// Điểm nối cho module TryOn (docs/02 mục 14.3, SAA-67): A viết, B gọi từ /app/api/tryon/*.
// Bằng chứng = chữ các trang agent đã đọc (Tiki: tên + thông số + mô tả; trang khác: chữ trang ≤ 15.000 ký tự)
// + dữ liệu có cấu trúc. Chỉ giữ 24 giờ. Không có DB thì giữ trong bộ nhớ của tiến trình.

export type { CheckEvidence };

const memory = new Map<string, { at: number; evidence: CheckEvidence }>();
const MEMORY_MAX = 200;

export function rememberEvidence(checkId: string, evidence: CheckEvidence, now = Date.now()): void {
  for (const [k, v] of memory) if (now - v.at > EVIDENCE_MS) memory.delete(k);
  if (memory.size >= MEMORY_MAX) memory.delete(memory.keys().next().value!);
  memory.set(checkId, { at: now, evidence });
}

/**
 * Bằng chứng của một lượt kiểm, hoặc null nếu không có / quá 24 giờ.
 * Mọi con số TryOn đưa ra (kích thước) phải xuất hiện trong `pages[].text` (docs/02 mục 14.4).
 */
export async function getCheckEvidence(checkId: string, deps: { repo?: CheckRepo | null; now?: number } = {}): Promise<CheckEvidence | null> {
  const now = deps.now ?? Date.now();
  const hit = memory.get(checkId);
  if (hit && now - hit.at <= EVIDENCE_MS) return hit.evidence;
  const repo = deps.repo === null ? undefined : (deps.repo ?? defaultRepo());
  const saved = await repo?.loadEvidence(checkId, new Date(now)).catch(() => undefined);
  return saved ?? null;
}
