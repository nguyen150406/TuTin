import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

// Tải trang an toàn cho công cụ chạy trên server (parse_link, read_page, Tiki).
// Chặn SSRF: chỉ http(s), không IP nội bộ (kiểm cả sau DNS và sau mỗi lần chuyển hướng),
// tối đa 3 lần chuyển hướng, timeout, giới hạn dung lượng. Không vượt captcha (docs/02 mục 7, 12).

export const USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36 TuTin/0.1";

export class FetchError extends Error {
  constructor(
    message: string,
    readonly code: "url_khong_hop_le" | "dia_chi_noi_bo" | "qua_nhieu_chuyen_huong" | "het_gio" | "qua_lon" | "http" | "mang",
    readonly status?: number,
  ) {
    super(message);
  }
}

/** IPv4 / IPv6 thuộc dải nội bộ, loopback, link-local, multicast… */
export function isPrivateAddress(ip: string): boolean {
  const v = isIP(ip);
  if (v === 4) {
    const [a, b] = ip.split(".").map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 198 && (b === 18 || b === 19)) ||
      a >= 224
    );
  }
  if (v === 6) {
    const x = ip.toLowerCase();
    if (x === "::" || x === "::1") return true;
    if (x.startsWith("::ffff:")) return isPrivateAddress(x.slice(7));
    return /^(fc|fd|fe8|fe9|fea|feb|ff)/.test(x);
  }
  return true; // không phải IP hợp lệ: coi như không an toàn
}

/** Kiểm URL trước khi gọi: giao thức, tên miền, địa chỉ sau DNS. */
export async function assertPublicUrl(raw: string, resolve = lookup): Promise<URL> {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw new FetchError(`URL không hợp lệ: ${raw}`, "url_khong_hop_le");
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") throw new FetchError("Chỉ hỗ trợ http(s)", "url_khong_hop_le");
  if (u.username || u.password) throw new FetchError("URL không được chứa tài khoản", "url_khong_hop_le");
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) {
    throw new FetchError("Địa chỉ nội bộ", "dia_chi_noi_bo");
  }
  const addrs = isIP(host) ? [{ address: host }] : await resolve(host, { all: true }).catch(() => []);
  if (addrs.length === 0) throw new FetchError(`Không phân giải được ${host}`, "mang");
  if (addrs.some((a) => isPrivateAddress(a.address))) throw new FetchError("Địa chỉ nội bộ", "dia_chi_noi_bo");
  return u;
}

export type SafeResponse = { url: string; status: number; contentType: string; body: string; ms: number; redirects: string[] };

export type SafeFetchOptions = {
  timeoutMs?: number;
  maxBytes?: number;
  maxRedirects?: number;
  accept?: string;
  /** Chỉ đi theo chuyển hướng (không đọc thân trang), dùng để mở link rút gọn. */
  headOnly?: boolean;
  fetchImpl?: typeof fetch;
  resolve?: typeof lookup;
};

export async function safeFetch(raw: string, opts: SafeFetchOptions = {}): Promise<SafeResponse> {
  const { timeoutMs = 8000, maxBytes = 2_000_000, maxRedirects = 3, accept = "text/html,application/json", fetchImpl = fetch } = opts;
  const started = performance.now();
  const deadline = AbortSignal.timeout(timeoutMs);
  const redirects: string[] = [];
  let current = raw;
  for (let hop = 0; ; hop++) {
    const u = await assertPublicUrl(current, opts.resolve);
    const init: RequestInit = {
      redirect: "manual",
      signal: deadline,
      headers: { "User-Agent": USER_AGENT, Accept: accept, "Accept-Language": "vi-VN,vi;q=0.9" },
    };
    let res: Response;
    try {
      res = await fetchImpl(u, init).catch(async (e: Error) => {
        // Lỗi mạng thoáng qua (kết nối giữ lại bị đóng…) gặp khá thường: thử lại một lần.
        if (e.name === "TimeoutError" || e.name === "AbortError") throw e;
        await new Promise((r) => setTimeout(r, 300));
        return fetchImpl(u, init);
      });
    } catch (e) {
      const err = e as Error & { cause?: { code?: string; message?: string } };
      if (err.name === "TimeoutError" || err.name === "AbortError") throw new FetchError("Hết giờ", "het_gio");
      throw new FetchError(`Lỗi mạng: ${err.cause?.code ?? err.cause?.message ?? err.message}`, "mang");
    }
    const loc = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && loc) {
      if (hop >= maxRedirects) throw new FetchError("Quá nhiều lần chuyển hướng", "qua_nhieu_chuyen_huong");
      current = new URL(loc, u).toString();
      redirects.push(current);
      continue;
    }
    const base = { url: u.toString(), status: res.status, contentType: res.headers.get("content-type") ?? "", redirects };
    if (opts.headOnly) {
      await res.body?.cancel();
      return { ...base, body: "", ms: Math.round(performance.now() - started) };
    }
    const body = await readLimited(res, maxBytes);
    return { ...base, body, ms: Math.round(performance.now() - started) };
  }
}

async function readLimited(res: Response, maxBytes: number): Promise<string> {
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      throw new FetchError("Trang quá lớn", "qua_lon");
    }
    chunks.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}
