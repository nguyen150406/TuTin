import { env } from "@/lib/env";

// Gửi email qua Resend (REST, không cần SDK) – canh giá (SAA-34). Thiếu RESEND_API_KEY / EMAIL_FROM → không có mailer,
// nút canh giá không hiện (docs/08 mục 5: thiếu key thì tính năng đó tắt).

export type Mail = { to: string; subject: string; text: string; html: string };

export interface Mailer {
  send(m: Mail): Promise<void>;
}

export class MailError extends Error {
  constructor(
    message: string,
    /** Mã HTTP của Resend (422 = địa chỉ / dữ liệu không hợp lệ). */
    readonly status?: number,
  ) {
    super(message);
  }
}

export function resendMailer(apiKey: string, from: string, fetchImpl: typeof fetch = fetch): Mailer {
  return {
    async send(m) {
      const res = await fetchImpl("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from, to: [m.to], subject: m.subject, text: m.text, html: m.html }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) throw new MailError(`Resend HTTP ${res.status}: ${(await res.text().catch(() => "")).slice(0, 200)}`, res.status);
    },
  };
}

/** Mailer theo biến môi trường; undefined khi chưa cấu hình. */
export function defaultMailer(): Mailer | undefined {
  const e = env();
  return e.RESEND_API_KEY && e.EMAIL_FROM ? resendMailer(e.RESEND_API_KEY, e.EMAIL_FROM) : undefined;
}

const ESC: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ESC[c]);
