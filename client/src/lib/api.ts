const BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) || '/api/v1';

export class ApiError extends Error {
  status: number; code: string; retryable: boolean; details?: unknown;
  constructor(status: number, code: string, message: string, retryable = false, details?: unknown) {
    super(message); this.status = status; this.code = code; this.retryable = retryable; this.details = details;
  }
}

const store = {
  get access() { return localStorage.getItem('tm_access'); },
  get refresh() { return localStorage.getItem('tm_refresh'); },
  set(a: string, r?: string) { localStorage.setItem('tm_access', a); if (r) localStorage.setItem('tm_refresh', r); },
  clear() { localStorage.removeItem('tm_access'); localStorage.removeItem('tm_refresh'); },
};
export const tokens = store;

let refreshing: Promise<boolean> | null = null;
async function tryRefresh(): Promise<boolean> {
  if (!store.refresh) return false;
  refreshing ||= fetch(`${BASE}/auth/refresh`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refreshToken: store.refresh }) })
    .then(async (r) => { if (!r.ok) { store.clear(); return false; } const d = await r.json(); store.set(d.accessToken); return true; })
    .catch(() => false)
    .finally(() => { refreshing = null; });
  return refreshing;
}

export async function api<T = any>(path: string, opts: { method?: string; body?: unknown; query?: Record<string, unknown>; retry?: boolean } = {}): Promise<T> {
  const qs = opts.query ? '?' + new URLSearchParams(Object.entries(opts.query).filter(([, v]) => v !== undefined && v !== '' && v !== null).map(([k, v]) => [k, String(v)])).toString() : '';
  const headers: Record<string, string> = {};
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  if (store.access) headers.Authorization = `Bearer ${store.access}`;
  let res: Response;
  try { res = await fetch(`${BASE}${path}${qs === '?' ? '' : qs}`, { method: opts.method || 'GET', headers, body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined }); }
  catch { throw new ApiError(0, 'NETWORK_ERROR', 'Không kết nối được máy chủ. Kiểm tra mạng hoặc thử lại.', true); }
  if (res.status === 401 && opts.retry !== false && store.refresh && (await tryRefresh())) return api<T>(path, { ...opts, retry: false });
  const text = await res.text();
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch { /* non-JSON */ }
  if (!res.ok) {
    const e = data?.error || {};
    throw new ApiError(res.status, e.code || 'HTTP_ERROR', e.message || `Lỗi ${res.status}`, Boolean(e.retryable), { ...e.details, conversationId: data?.conversationId });
  }
  return data as T;
}
