import type { IndicatorStatus } from "@/lib/schema/check";

// QR & Phishing Verification / URL Reputation (Architecture mục 4.3; Data Strategy mục 6.1, 6.3).
// KHÔNG mở URL lạ. Hai lớp:
//  1. Heuristic nội bộ (luôn chạy): tên miền giả thương hiệu, punycode, IP, link rút gọn, đuôi tên miền hay bị lạm dụng.
//  2. Google Safe Browsing (phi thương mại) / Web Risk – chỉ khi URL_REPUTATION_PROVIDER bật + có khóa.
// Gửi ra ngoài: chỉ scheme + host + path (bỏ query / fragment có thể chứa token). NO_MATCH ≠ an toàn.

export type UrlSignal = { code: "lookalike_domain" | "punycode" | "ip_host" | "shortener" | "risky_tld" | "http_only"; severity: "nang" | "vua" | "nhe"; note: string };

export type UrlCheck = {
  /** Chỉ host – dạng hiển thị / lưu. */
  host: string;
  /** scheme://host/path – không query. */
  sanitized: string;
  official?: string;
  signals: UrlSignal[];
  reputation: IndicatorStatus;
  reputation_source?: string;
};

/** Thương hiệu hay bị giả mạo → tên miền chính thức. */
const BRANDS: { token: string; domains: string[]; name: string }[] = [
  { token: "shopee", domains: ["shopee.vn", "shopee.com", "shp.ee", "shope.ee", "shopeefood.vn", "shopeepay.vn"], name: "Shopee" },
  { token: "lazada", domains: ["lazada.vn", "lazada.com"], name: "Lazada" },
  { token: "tiki", domains: ["tiki.vn", "ti.ki"], name: "Tiki" },
  { token: "tiktok", domains: ["tiktok.com"], name: "TikTok" },
  { token: "momo", domains: ["momo.vn"], name: "MoMo" },
  { token: "zalopay", domains: ["zalopay.vn"], name: "ZaloPay" },
  { token: "vnpay", domains: ["vnpay.vn"], name: "VNPAY" },
  { token: "vietcombank", domains: ["vietcombank.com.vn"], name: "Vietcombank" },
  { token: "vietinbank", domains: ["vietinbank.vn"], name: "VietinBank" },
  { token: "techcombank", domains: ["techcombank.com", "techcombank.com.vn"], name: "Techcombank" },
  { token: "bidv", domains: ["bidv.com.vn"], name: "BIDV" },
  { token: "agribank", domains: ["agribank.com.vn"], name: "Agribank" },
  { token: "vpbank", domains: ["vpbank.com.vn"], name: "VPBank" },
  { token: "mbbank", domains: ["mbbank.com.vn"], name: "MBBank" },
  { token: "sacombank", domains: ["sacombank.com", "sacombank.com.vn"], name: "Sacombank" },
  { token: "tpbank", domains: ["tpb.vn", "tpbank.vn"], name: "TPBank" },
  { token: "ghtk", domains: ["ghtk.vn"], name: "Giao Hàng Tiết Kiệm" },
  { token: "ghn", domains: ["ghn.vn"], name: "Giao Hàng Nhanh" },
  { token: "viettelpost", domains: ["viettelpost.com.vn", "viettelpost.vn"], name: "Viettel Post" },
  { token: "vnpost", domains: ["vnpost.vn"], name: "VNPost" },
  { token: "jtexpress", domains: ["jtexpress.vn"], name: "J&T Express" },
];

const SHORTENERS = ["bit.ly", "tinyurl.com", "cutt.ly", "rb.gy", "t.ly", "is.gd", "shorturl.at", "s.id", "tiny.cc", "rebrand.ly", "ow.ly"];
const RISKY_TLDS = ["xyz", "top", "click", "icu", "cc", "vip", "online", "site", "live", "buzz", "monster", "rest", "cyou", "cfd", "sbs"];

const URL_RE = /\b((?:https?:\/\/|www\.)[^\s<>"'()]+|(?:[a-z0-9-]+\.)+(?:vn|com|net|xyz|top|click|icu|cc|vip|online|site|live|buzz|info|me|io|shop|link)(?:\/[^\s<>"'()]*)?)/giu;

/** Lấy URL trong chữ (đã che PII). Bỏ dấu câu cuối. */
export function extractUrls(text: string, max = 5): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(URL_RE)) {
    let u = m[1].replace(/[.,;:!?…]+$/u, "");
    if (!/^https?:\/\//i.test(u)) u = `https://${u.replace(/^www\./i, "www.")}`;
    try {
      const parsed = new URL(u);
      if (!parsed.hostname.includes(".")) continue;
      out.add(parsed.toString());
    } catch {
      /* bỏ */
    }
    if (out.size >= max) break;
  }
  return [...out];
}

const registrable = (host: string) => host.split(".").slice(-3).join(".");

export function heuristics(raw: string): Omit<UrlCheck, "reputation" | "reputation_source"> | undefined {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return undefined;
  }
  const host = u.hostname.toLowerCase().replace(/^www\./, "");
  const sanitized = `${u.protocol}//${u.hostname}${u.pathname}`;
  const signals: UrlSignal[] = [];
  const brand = BRANDS.find((b) => b.domains.some((d) => host === d || host.endsWith(`.${d}`)));
  if (!brand) {
    const flat = host.replace(/[^a-z0-9]/g, "");
    const fake = BRANDS.find((b) => flat.includes(b.token) && b.token.length >= 4);
    if (fake) signals.push({ code: "lookalike_domain", severity: "nang", note: `Tên miền có chữ "${fake.token}" nhưng không phải trang chính thức của ${fake.name} (${fake.domains[0]})` });
  }
  if (host.split(".").some((p) => p.startsWith("xn--"))) signals.push({ code: "punycode", severity: "vua", note: "Tên miền dùng ký tự lạ (punycode) – hay dùng để giả chữ giống trang thật" });
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) signals.push({ code: "ip_host", severity: "vua", note: "Link là địa chỉ IP, không phải tên miền" });
  if (SHORTENERS.some((s) => host === s)) signals.push({ code: "shortener", severity: "nhe", note: "Link rút gọn – không biết trang đích thật" });
  const tld = host.split(".").pop() ?? "";
  if (RISKY_TLDS.includes(tld)) signals.push({ code: "risky_tld", severity: "nhe", note: `Đuôi tên miền .${tld} hay bị dùng cho trang lừa đảo` });
  if (u.protocol === "http:") signals.push({ code: "http_only", severity: "nhe", note: "Link không mã hóa (http)" });
  return { host, sanitized, official: brand ? registrable(host) : undefined, signals };
}

export type ReputationConfig = { provider: "disabled" | "safe_browsing" | "web_risk"; apiKey?: string; fetchImpl?: typeof fetch };

async function safeBrowsing(url: string, key: string, f: typeof fetch): Promise<IndicatorStatus> {
  const res = await f(`https://safebrowsing.googleapis.com/v4/threatMatches:find?key=${encodeURIComponent(key)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client: { clientId: "tutin", clientVersion: "0.1" },
      threatInfo: {
        threatTypes: ["MALWARE", "SOCIAL_ENGINEERING", "UNWANTED_SOFTWARE", "POTENTIALLY_HARMFUL_APPLICATION"],
        platformTypes: ["ANY_PLATFORM"],
        threatEntryTypes: ["URL"],
        threatEntries: [{ url }],
      },
    }),
    signal: AbortSignal.timeout(5_000),
  });
  if (res.status === 400 || res.status === 403) return "NOT_AUTHORIZED";
  if (!res.ok) return "SOURCE_UNAVAILABLE";
  const body = (await res.json().catch(() => ({}))) as { matches?: unknown[] };
  return body.matches?.length ? "MATCH_FOUND" : "NO_MATCH";
}

async function webRisk(url: string, key: string, f: typeof fetch): Promise<IndicatorStatus> {
  const q = new URLSearchParams({ uri: url, key });
  for (const t of ["MALWARE", "SOCIAL_ENGINEERING", "UNWANTED_SOFTWARE"]) q.append("threatTypes", t);
  const res = await f(`https://webrisk.googleapis.com/v1/uris:search?${q}`, { signal: AbortSignal.timeout(5_000) });
  if (res.status === 400 || res.status === 403) return "NOT_AUTHORIZED";
  if (!res.ok) return "SOURCE_UNAVAILABLE";
  const body = (await res.json().catch(() => ({}))) as { threat?: unknown };
  return body.threat ? "MATCH_FOUND" : "NO_MATCH";
}

/** Kiểm một URL: heuristic + reputation (nếu bật). Không mở URL. */
export async function checkUrl(raw: string, cfg: ReputationConfig): Promise<UrlCheck | undefined> {
  const h = heuristics(raw);
  if (!h) return undefined;
  if (h.official) return { ...h, reputation: "NO_MATCH", reputation_source: "official_domain" };
  if (cfg.provider === "disabled" || !cfg.apiKey) return { ...h, reputation: "NOT_AUTHORIZED" };
  const f = cfg.fetchImpl ?? fetch;
  try {
    const reputation = cfg.provider === "web_risk" ? await webRisk(h.sanitized, cfg.apiKey, f) : await safeBrowsing(h.sanitized, cfg.apiKey, f);
    return { ...h, reputation, reputation_source: cfg.provider };
  } catch {
    return { ...h, reputation: "SOURCE_UNAVAILABLE", reputation_source: cfg.provider };
  }
}
