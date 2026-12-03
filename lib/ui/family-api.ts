// Gọi API người thân từ trình duyệt. Không bao giờ ném lỗi: mất mạng / máy chủ lỗi → trả câu báo ngắn để hiện cho người dùng.

export type FamilyReply<T> = { ok: true; data: T } | { ok: false; message: string };

export const OFFLINE_TEXT = "Không kết nối được, bạn kiểm tra mạng nhé.";

export async function familyPost<T = Record<string, unknown>>(path: string, payload: unknown, fallback: string, fetchFn: typeof fetch = fetch): Promise<FamilyReply<T>> {
  let res: Response;
  try {
    res = await fetchFn(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
  } catch {
    return { ok: false, message: OFFLINE_TEXT };
  }
  const body = (await res.json().catch(() => ({}))) as T & { message?: string };
  return res.ok ? { ok: true, data: body } : { ok: false, message: body.message ?? fallback };
}
