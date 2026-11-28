import { connection } from "next/server";
import { cache } from "react";
import type { CheckResult } from "@/lib/schema/check";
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

/** Kết quả thẩm định đã xong của một lượt (bộ nhớ trước, rồi DB). Dùng chung cho trang chia sẻ và canh giá. */
export async function loadFinished(id: string): Promise<SharedResult | undefined> {
  if (!UUID.test(id)) return undefined;
  const record =
    checkStore.get(id) ??
    (await defaultRepo()
      ?.load(id)
      .catch(() => undefined));
  if (!record) return undefined;
  const view = toView(record);
  const result = view.result;
  if (view.status !== "done" || result?.mode !== "tham_dinh") return undefined;
  // Thời điểm kiểm = lúc đọc nguồn mới nhất (kết quả lấy từ cache giữ giờ đọc gốc).
  const fetched = result.sources.map((s) => Date.parse(s.fetched_at)).filter((t) => Number.isFinite(t));
  return { id, result, checkedAt: fetched.length ? Math.max(...fetched) : record.updated_at };
}
