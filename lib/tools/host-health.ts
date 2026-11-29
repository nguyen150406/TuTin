// Nhớ trang nào vừa chặn đọc / quá giờ (trong bộ nhớ tiến trình, không lưu DB).
// Lý do: từ máy chủ Render, vài nhà bán lẻ lớn trả 403 hoặc treo; lượt kiểm sau nên ưu tiên trang khác
// thay vì mất 8 giây cho cùng một trang hỏng. Trên máy khác (IP khác) trang có thể đọc được, nên chỉ "nghỉ" có hạn.

import { PageError } from "./read-page";

export type HostFailure = "bi_chan" | "het_gio";

const COOL_MS: Record<HostFailure, number> = { bi_chan: 6 * 3600_000, het_gio: 15 * 60_000 };
const until = new Map<string, number>();

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

/** Lỗi đọc trang có đáng nhớ không: chỉ chặn đọc hoặc quá giờ (lỗi khác thường do trang cụ thể). */
export function failureKind(e: unknown): HostFailure | undefined {
  if (e instanceof PageError && (e.code === "bi_chan" || e.code === "het_gio")) return e.code;
  return undefined;
}

export function markHostFailed(url: string, kind: HostFailure, now = Date.now()): void {
  const h = hostOf(url);
  if (h) until.set(h, now + COOL_MS[kind]);
}

export function hostCooling(url: string, now = Date.now()): boolean {
  const t = until.get(hostOf(url));
  return t !== undefined && t > now;
}

/** Chỉ dùng trong test. */
export function resetHostHealth(): void {
  until.clear();
}
