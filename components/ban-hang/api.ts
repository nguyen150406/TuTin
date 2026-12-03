"use client";

import { useCallback, useEffect, useState } from "react";

// Gọi /api/ban-hang/* (cookie phiên gửi kèm tự động). Lỗi → ApiError có message tiếng Việt từ máy chủ.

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
  if (!res.ok) throw new ApiError(data?.message || "Không kết nối được máy chủ, bạn thử lại nhé.", res.status, data?.code);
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
