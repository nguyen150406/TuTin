import type { EvidenceItem, Finding } from "@/lib/schema/check";

// Evidence Store + Evidence Validator (Architecture mục 5, 6 bước 5, 7; Data Strategy mục 8.3).
// - Mỗi bằng chứng có id, loại nguồn, thời điểm do server ghi.
// - Đoạn trích từ chữ người dùng chỉ được nhận khi xuất hiện NGUYÊN VĂN trong chữ đã che (chặn LLM bịa trích dẫn).
// - Finding không có bằng chứng hợp lệ bị bỏ, trừ khi đánh dấu rõ là chưa xác minh.

const norm = (s: string) => s.normalize("NFC").toLowerCase().replace(/[“”"']/g, "").replace(/\s+/g, " ").trim();

export class EvidenceBook {
  readonly items: EvidenceItem[] = [];
  private readonly haystack: string;
  private seq = 0;

  constructor(
    maskedText: string,
    private readonly now: () => Date = () => new Date(),
  ) {
    this.haystack = norm(maskedText);
  }

  add(e: Omit<EvidenceItem, "id" | "retrieved_at">): string {
    const dup = this.items.find((x) => x.source_type === e.source_type && x.label === e.label && x.excerpt === e.excerpt && x.url === e.url);
    if (dup) return dup.id;
    const id = `e${++this.seq}`;
    this.items.push({ ...e, id, retrieved_at: this.now().toISOString() });
    return id;
  }

  /** Đoạn trích có thật trong chữ người dùng (đã che)? */
  contains(excerpt: string): boolean {
    const q = norm(excerpt);
    return q.length >= 3 && this.haystack.includes(q);
  }

  /** Ghi bằng chứng "chữ bạn dán" nếu đoạn trích có thật; không có → undefined. */
  quote(excerpt: string, label = "Nội dung bạn gửi"): string | undefined {
    const ex = excerpt.replace(/\s+/g, " ").trim().slice(0, 240);
    if (!this.contains(ex)) return undefined;
    return this.add({ source_type: "user_text", label, excerpt: ex, verification_status: "observed_not_independently_verified" });
  }

  /** Bỏ bằng chứng của phần không đưa vào phiếu (vd After-Sales bị bỏ) – số thứ tự [n] trên phiếu tính lại theo mảng. */
  remove(ids: Iterable<string>): void {
    const drop = new Set(ids);
    this.items.splice(0, this.items.length, ...this.items.filter((x) => !drop.has(x.id)));
  }

  has(id: string): boolean {
    return this.items.some((x) => x.id === id);
  }

  get(id: string): EvidenceItem | undefined {
    return this.items.find((x) => x.id === id);
  }
}

/** Giữ finding có bằng chứng hợp lệ; finding "unverified"/"info" mức nhẹ được phép không có bằng chứng. Trả cả lý do bỏ để ghi trace. */
export function validateFindings(findings: Finding[], book: EvidenceBook): { kept: Finding[]; dropped: { id: string; why: string }[] } {
  const kept: Finding[] = [];
  const dropped: { id: string; why: string }[] = [];
  const seen = new Set<string>();
  for (const f of findings) {
    const ids = f.evidence_ids.filter((id) => book.has(id));
    const key = `${f.agent}:${f.code}`;
    if (seen.has(key)) {
      dropped.push({ id: f.id, why: "trùng" });
      continue;
    }
    if (!ids.length && !((f.assessment === "unverified" || f.assessment === "info") && f.severity === "nhe")) {
      dropped.push({ id: f.id, why: "không có bằng chứng hợp lệ" });
      continue;
    }
    seen.add(key);
    kept.push({ ...f, evidence_ids: ids });
  }
  return { kept, dropped };
}

/** Trích quanh vị trí khớp (≤ 60 ký tự mỗi bên) – để bằng chứng ngắn, đọc được. */
export function snippetAround(text: string, index: number, length: number, pad = 50): string {
  const start = Math.max(0, index - pad);
  const end = Math.min(text.length, index + length + pad);
  // Cắt ở ranh giới từ để không vỡ chữ.
  let s = text.slice(start, end);
  if (start > 0) s = s.replace(/^\S*\s/, "");
  if (end < text.length) s = s.replace(/\s\S*$/, "");
  return s.trim();
}
