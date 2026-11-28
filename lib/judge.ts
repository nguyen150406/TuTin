import { timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";

// Mã mời cho giám khảo (SAA-46): link trong hướng dẫn 1 trang có `?code=…` → proxy.ts lưu cookie,
// POST /api/check đọc cookie và tính lượt theo mã thay vì theo IP (nhiều giám khảo có thể chung một mạng).
// Cookie chứa chính mã; kiểm lại với JUDGE_CODES mỗi lần nên xóa mã khỏi env là thu hồi ngay.

export const JUDGE_COOKIE = "tutin_code";

/** Trả lại mã nếu nằm trong JUDGE_CODES (so sánh thời gian hằng), không thì undefined. */
export function validJudgeCode(code: string | undefined, codes: string[] = env().JUDGE_CODES): string | undefined {
  if (!code || code.length > 100) return undefined;
  const a = Buffer.from(code);
  return codes.find((c) => {
    const b = Buffer.from(c);
    return a.length === b.length && timingSafeEqual(a, b);
  });
}
