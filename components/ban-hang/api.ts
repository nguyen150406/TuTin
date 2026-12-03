"use client";

import { useCallback, useEffect, useState } from "react";
import { setAccount } from "@/lib/ui/account";

// Gọi /api/ban-hang/* (cookie phiên gửi kèm tự động). Lỗi → ApiError có message tiếng Việt từ máy chủ.

/**
 * Máy chủ (Vercel) nhận tối đa ~4,5 MB mỗi yêu cầu. File Excel gửi dạng base64 (to thêm 1/3), CSV gửi dạng chữ.
 * Kiểm trước trên máy để báo rõ, thay vì để máy chủ từ chối.
 */
export const UPLOAD_MAX = { excel: 3_000_000, text: 4_000_000 };
export function uploadTooBig(f: { name: string; size: number }): string | null {
  const excel = !/\.(csv|txt)$/i.test(f.name);
  return f.size > (excel ? UPLOAD_MAX.excel : UPLOAD_MAX.text) ? `File ${f.name} lớn quá (Excel tối đa 3 MB, CSV 4 MB). Hãy xuất theo từng tháng hoặc bớt cột rồi thử lại.` : null;
}
const TOO_LARGE = "File quá lớn để gửi lên máy chủ (tối đa khoảng 3–4 MB). Hãy xuất theo từng tháng hoặc bớt cột rồi thử lại.";

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
  }
}

export async function api<T = unknown>(path: string, opts: { method?: string; body?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  const res = await fetch(`/api/ban-hang${path}`, {
    method: opts.method ?? (opts.body ? "POST" : "GET"),
    headers: opts.body ? { "Content-Type": "application/json" } : undefined,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
    signal: opts.signal,
    cache: "no-store",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    // Phiên hết hạn / đã đăng xuất ở thẻ khác → về màn đăng nhập (mỗi thẻ báo lỗi kèm "Thử lại" thì bấm cũng vô ích).
    if (res.status === 401 && data?.code === "chua_dang_nhap") setAccount(null);
    throw new ApiError(data?.message || (res.status === 413 ? TOO_LARGE : "Không kết nối được máy chủ, bạn thử lại nhé."), res.status, data?.code);
  }
  return data as T;
}

/** Tải dữ liệu khi vào màn hình / khi path đổi; `reload()` để tải lại. `loading` = chưa có kết quả cho lần tải hiện tại. */
export function useApi<T>(path: string | null) {
  const [tick, setTick] = useState(0);
  const key = path ? `${path}#${tick}` : null;
  const [state, setState] = useState<{ key: string | null; data?: T; error?: unknown }>({ key: null });
  useEffect(() => {
    if (!path || !key) return;
    const ctrl = new AbortController();
    api<T>(path, { signal: ctrl.signal })
      .then((data) => setState({ key, data }))
      .catch((error) => {
        if (!ctrl.signal.aborted) setState((s) => ({ key, data: s.data, error }));
      });
    return () => ctrl.abort();
  }, [path, key]);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  const done = state.key === key;
  return { data: state.data, error: done ? state.error : undefined, loading: Boolean(key) && !done, reload };
}
