import { createHmac } from "node:crypto";
import { stripVi } from "@/lib/agent/scam-rules";
import type { IndicatorStatus, LookupStatus } from "@/lib/schema/check";

// Tra cứu người thụ hưởng (Data Strategy mục 5.2–5.4): Casso VietQR Account Lookup
// POST https://openapi.casso.vn/paykit/v1/lookup [S5]. MẶC ĐỊNH TẮT (CASSO_LOOKUP_ENABLED=false) cho tới khi
// nhà cung cấp xác nhận cho phép dùng trong mô hình kiểm tra an toàn của người tiêu dùng.
// Agent chỉ nhận kết quả tối thiểu: lookup_status, name_match, checked_at – KHÔNG nhận tên đầy đủ hay STK.
// Credentials chỉ có quyền lookup (không payout); không gửi token / STK vào LLM hay log.

export type LookupConfig = { enabled: boolean; accessToken?: string; fetchImpl?: typeof fetch };

export type LookupOutcome = {
  status: LookupStatus;
  /** So tên trả về với tên mong đợi – làm LOCAL, tên trả về không rời hàm này. */
  name_match: "true" | "false" | "unknown";
  checked_at: string;
  source: "casso" | "none";
};

/** Chuẩn hóa tên để so: bỏ dấu, viết hoa, bỏ ký tự lạ. */
export const normName = (s: string) =>
  stripVi(s)
    .toUpperCase()
    .replace(/[^A-Z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Tên khớp khi trùng hẳn, hoặc mọi từ của tên ngắn đều có trong tên dài (≥ 2 từ). */
export function namesMatch(a: string, b: string): boolean {
  const x = normName(a);
  const y = normName(b);
  if (!x || !y) return false;
  if (x === y) return true;
  const [short, long] = x.length <= y.length ? [x, y] : [y, x];
  const words = short.split(" ");
  const set = new Set(long.split(" "));
  return words.length >= 2 && words.every((w) => set.has(w));
}

export async function lookupBeneficiary(
  input: { bin: string; account: string; expectedName?: string },
  cfg: LookupConfig,
  now: () => Date = () => new Date(),
): Promise<LookupOutcome> {
  const checked_at = now().toISOString();
  const base = { checked_at, name_match: "unknown" as const };
  if (!/^\d{6}$/.test(input.bin) || !/^\d{4,19}$/.test(input.account)) return { ...base, status: "INPUT_INVALID", source: "none" };
  if (!cfg.enabled || !cfg.accessToken) return { ...base, status: "NOT_AUTHORIZED", source: "none" };
  const f = cfg.fetchImpl ?? fetch;
  try {
    const res = await f("https://openapi.casso.vn/paykit/v1/lookup", {
      method: "POST",
      headers: { Authorization: `Bearer ${cfg.accessToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ bin: Number(input.bin), accountNumber: input.account }),
      signal: AbortSignal.timeout(6_000),
    });
    if (res.status === 401 || res.status === 403) return { ...base, status: "NOT_AUTHORIZED", source: "casso" };
    if (res.status === 429) return { ...base, status: "RATE_LIMITED", source: "casso" };
    if (res.status >= 500) return { ...base, status: "SOURCE_UNAVAILABLE", source: "casso" };
    const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    // Schema phản hồi cần xác nhận lại trong môi trường thật (Data Strategy mục 5.2): đọc phòng thủ.
    const data = (body.data ?? body) as Record<string, unknown>;
    const name = [data.accountName, data.account_name, data.name].find((v): v is string => typeof v === "string" && v.trim().length > 0);
    if (!res.ok || !name) {
      const msg = JSON.stringify(body).toLowerCase();
      if (/not.?found|khong ton tai|không tồn tại/.test(msg)) return { ...base, status: "ACCOUNT_NOT_FOUND", source: "casso" };
      if (/unsupported|not support|khong ho tro|không hỗ trợ/.test(msg)) return { ...base, status: "BANK_UNSUPPORTED", source: "casso" };
      if (res.status === 400) return { ...base, status: "INPUT_INVALID", source: "casso" };
      return { ...base, status: "SOURCE_UNAVAILABLE", source: "casso" };
    }
    return {
      checked_at,
      status: "LOOKUP_OK",
      source: "casso",
      name_match: input.expectedName ? (namesMatch(name, input.expectedName) ? "true" : "false") : "unknown",
    };
  } catch {
    return { ...base, status: "SOURCE_UNAVAILABLE", source: "casso" };
  }
}

/**
 * Scam Intelligence Adapter (Data Strategy mục 6.1, 6.3). TuTin CHƯA có nguồn đối tác được cấp quyền
 * (nTrust / ngân hàng / ví): trả NOT_AUTHORIZED, không giả lập kết quả. Không bao giờ đổi NO_MATCH thành "an toàn".
 */
export async function lookupScamIndicator(_ref: { type: "account" | "phone" | "url"; fingerprint: string }, cfg: { enabled: boolean }): Promise<{ status: IndicatorStatus; source?: string }> {
  if (!cfg.enabled) return { status: "NOT_AUTHORIZED" };
  // Chỗ nối cho adapter đối tác khi có hợp đồng; hiện chưa có nguồn nên coi như không truy cập được.
  return { status: "SOURCE_UNAVAILABLE" };
}

/** Dấu vân tay STK / SĐT (HMAC có khóa bí mật) – để so chính xác mà không lưu bản rõ (Data Strategy mục 14). */
export function fingerprint(value: string, secret: string): string {
  return createHmac("sha256", secret).update(value.replace(/\D/g, "")).digest("hex").slice(0, 32);
}
