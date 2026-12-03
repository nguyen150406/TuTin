import { connection } from "next/server";
import { cache } from "react";
import type { CaseResult, CheckResult } from "@/lib/schema/check";
import { latestRecord } from "./repo";
import { defaultRepo } from "./service";
import { checkStore, toView } from "./store";

// Đọc kết quả cho trang chia sẻ /r/[id] và ảnh xem trước (SAA-36). Chỉ trả kết quả thẩm định đã xong;
// không trả chữ người dùng đã dán (có thể có thông tin riêng) – trang chỉ hiện kết quả.
// cache() của React: metadata, trang và ảnh trong cùng một request chỉ đọc DB một lần.

export type SharedResult = { id: string; result: CheckResult; checkedAt: number };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const loadShared = cache(async (id: string): Promise<SharedResult | undefined> => {
  await connection(); // đọc theo request: kho bộ nhớ dùng Date.now() để xét hạn – không được chạy lúc prerender
  return loadFinished(id);
});

export type SharedCase = { id: string; result: CaseResult; checkedAt: number };

/**
 * Phiếu kiểm chế độ bảo vệ đã xong (trang chia sẻ, cảnh báo người thân). Kết quả không có PII thô: STK / SĐT / OTP
 * đã che bằng code trước khi vào CaseResult; chữ người dùng dán không được trả ra.
 */
export const loadSharedCase = cache(async (id: string): Promise<SharedCase | undefined> => {
  await connection();
  return loadFinishedCase(id);
});

export async function loadFinishedCase(id: string): Promise<SharedCase | undefined> {
  if (!UUID.test(id)) return undefined;
  const record = await latestRecord(id, checkStore, defaultRepo());
  if (!record) return undefined;
  const view = toView(record);
  if (view.status !== "done" || view.result?.mode !== "bao_ve") return undefined;
  return { id, result: view.result, checkedAt: Date.parse(view.result.checked_at) || record.updated_at };
}

/** Kết quả thẩm định đã xong của một lượt (bộ nhớ trước, rồi DB). Dùng chung cho trang chia sẻ và canh giá. */
export async function loadFinished(id: string): Promise<SharedResult | undefined> {
  if (!UUID.test(id)) return undefined;
  // Lượt hỏi tên ở máy chủ này nhưng trả lời xong ở máy khác (Vercel) → bản trong DB mới hơn bản trong bộ nhớ.
  const record = await latestRecord(id, checkStore, defaultRepo());
  if (!record) return undefined;
  const view = toView(record);
  const result = view.result;
  if (view.status !== "done" || result?.mode !== "tham_dinh") return undefined;
  // Thời điểm kiểm = lúc đọc nguồn mới nhất (kết quả lấy từ cache giữ giờ đọc gốc).
  const fetched = result.sources.map((s) => Date.parse(s.fetched_at)).filter((t) => Number.isFinite(t));
  return { id, result, checkedAt: fetched.length ? Math.max(...fetched) : record.updated_at };
}
