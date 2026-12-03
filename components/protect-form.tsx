"use client";

import { useState } from "react";
import { getFamilyKey } from "@/lib/ui/family-key";
import { decodeQrPayload, type DecodedQr } from "@/lib/services/vietqr";
import { decodeQrFile } from "@/lib/ui/qr-decode";
import type { CaseExtra } from "@/lib/ui/use-check";
import { IconArrowRight, IconCheck, IconQr, IconShield } from "./icons";
import { btn, field } from "./ui";

// Form chế độ bảo vệ: Chuyển tiền (tin nhắn + mã QR) và Đổi trả (đặt gì / nhận gì).
// Ảnh QR giải mã ngay trên trình duyệt, không gửi ảnh lên máy chủ; thông tin nhạy cảm được che trước khi xử lý.

type Submit = (input: string, extra: CaseExtra) => void;

const QR_LABEL: Record<DecodedQr["kind"], string> = {
  vietqr: "Mã QR chuyển khoản",
  emv_other: "Mã QR thanh toán (không theo chuẩn VietQR)",
  url: "Mã QR chứa link (TuTin không mở link)",
  text: "Mã QR chỉ chứa chữ, không phải mã chuyển khoản",
};

/** Ngày hôm nay theo giờ Việt Nam để không khóa nhầm ngày hiện tại từ 00:00–07:00 sáng. */
const vnToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(new Date());

function Check({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: React.ReactNode }) {
  return (
    <label className="flex min-h-12 cursor-pointer items-center gap-3 py-1.5 text-lg leading-snug text-ink">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="size-6 shrink-0 accent-brand" />
      <span>{children}</span>
    </label>
  );
}

const PrivacyNote = ({ qr = false, gemini = false }: { qr?: boolean; gemini?: boolean }) => (
  <p className="flex items-start gap-2.5 text-base leading-relaxed text-ink-2">
    <IconShield className="mt-1 size-4 shrink-0 text-brand" />
    <span>
      TuTin tự che số tài khoản, số điện thoại và mã bí mật trước khi xử lý
      {qr ? "; ảnh mã QR được đọc ngay trên máy bạn, không gửi ảnh đi" : ""}. Phần chữ đã che được gửi cho {gemini ? "Google Gemini" : "mô hình AI"} để đọc. Đừng dán mật khẩu hay mã PIN.
    </span>
  </p>
);

/** gemini: máy chủ chạy Gemini – ghi rõ chữ (đã che) được gửi cho Google. */
type FormProps = { onSubmit: Submit; gemini?: boolean };

export function PaymentForm({ onSubmit, gemini = false }: FormProps) {
  const [text, setText] = useState("");
  const [qr, setQr] = useState<{ payload: string; label: string } | undefined>();
  const [qrError, setQrError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [more, setMore] = useState(false);
  const [paid, setPaid] = useState(false);
  const [name, setName] = useState("");
  const [relative, setRelative] = useState(false);

  const onFile = async (input: HTMLInputElement) => {
    const f = input.files?.[0];
    input.value = "";
    if (!f) return;
    setBusy(true);
    setQrError(undefined);
    try {
      const payload = await decodeQrFile(f);
      if (!payload) setQrError("Không đọc được mã QR trong ảnh này. Bạn thử ảnh rõ hơn, chụp thẳng mã nhé.");
      else setQr({ payload, label: QR_LABEL[decodeQrPayload(payload).kind] });
    } catch {
      setQrError("Trình duyệt chưa đọc được ảnh này.");
    } finally {
      setBusy(false);
    }
  };

  const ready = text.trim().length > 0 || Boolean(qr);
  const submit = () => {
    if (!ready) return;
    onSubmit(text.trim(), {
      qr: qr ? [qr.payload] : undefined,
      hints: {
        task: relative ? "gia_dinh" : "thanh_toan",
        order_paid: paid || undefined,
        expected_name: name.trim() || undefined,
        for_relative: relative || undefined,
        family_owner: getFamilyKey(),
      },
    });
  };

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <div className="flex flex-col gap-2">
        <label htmlFor="pay-text" className="text-base font-bold text-ink">
          Tin nhắn hoặc yêu cầu chuyển tiền
        </label>
        <textarea
          id="pay-text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={5}
          maxLength={4000}
          placeholder="Dán tin nhắn của shop, shipper hoặc người lạ đòi chuyển tiền, đặt cọc, gửi mã…"
          className={`${field} resize-none py-3 leading-relaxed`}
        />
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <label className={`${btn.secondary} min-h-12 cursor-pointer px-4 text-base`}>
          <IconQr className="size-5" />
          {busy ? "Đang đọc mã…" : qr ? "Đổi ảnh mã QR" : "Thêm ảnh mã QR"}
          <input type="file" accept="image/*" className="sr-only" onChange={(e) => void onFile(e.currentTarget)} />
        </label>
        {qr && (
          <span className="inline-flex min-h-12 items-center gap-2 rounded-full bg-brand-soft px-3.5 text-base font-semibold text-brand-ink">
            <IconCheck className="size-4 shrink-0" />
            <span>{qr.label}</span>
            <button type="button" onClick={() => setQr(undefined)} className="ml-1 min-h-10 px-1 underline decoration-brand/50 underline-offset-4" aria-label="Bỏ mã QR">
              Bỏ
            </button>
          </span>
        )}
      </div>

      {qrError && (
        <p role="status" className="rounded-2xl bg-wait-soft px-4 py-3 text-base leading-relaxed text-wait">
          {qrError}
        </p>
      )}

      <div className="border-t border-line pt-2">
        <button type="button" onClick={() => setMore(!more)} aria-expanded={more} className={`${btn.quiet} text-lg`}>
          {more ? "Ẩn thông tin thêm" : "Thêm thông tin (không bắt buộc)"}
        </button>
        {more && (
          <div className="mt-2 flex flex-col gap-3 border-l-2 border-line-strong pl-4 py-1">
            <Check checked={paid} onChange={setPaid}>
              Đơn này tôi đã thanh toán trước (không phải trả khi nhận hàng)
            </Check>
            <label className="flex flex-col gap-1.5">
              <span className="text-base font-semibold text-ink-2">Tên người nhận tiền mà shop báo</span>
              <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="Ví dụ: Cửa hàng ABC" className={`${field} min-h-13`} />
            </label>
          </div>
        )}
      </div>

      <Check checked={relative} onChange={setRelative}>
        Tôi đang kiểm giúp người thân, hoặc muốn người thân xem cùng
      </Check>

      <PrivacyNote qr gemini={gemini} />
      <button type="submit" disabled={!ready || busy} className={btn.primary}>
        Kiểm tra trước khi chuyển
        <IconArrowRight className="size-5" />
      </button>
    </form>
  );
}

const PLATFORMS = [
  ["shopee", "Shopee"],
  ["tiktok", "TikTok Shop"],
  ["lazada", "Lazada"],
  ["tiki", "Tiki"],
  ["khac", "Nơi khác"],
] as const;

export function AfterSalesForm({ onSubmit, gemini = false }: FormProps) {
  const [text, setText] = useState("");
  const [platform, setPlatform] = useState<(typeof PLATFORMS)[number][0] | undefined>();
  const [received, setReceived] = useState("");
  const [days, setDays] = useState("");
  const today = vnToday();
  const ready = text.trim().length >= 8;
  const nDays = Number(days);

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!ready) return;
        onSubmit(text.trim(), {
          hints: {
            task: "sau_mua",
            platform,
            received_at: received || undefined,
            return_days: Number.isInteger(nDays) && nDays >= 1 && nDays <= 365 ? nDays : undefined,
            family_owner: getFamilyKey(),
          },
        });
      }}
    >
      <div className="flex flex-col gap-2">
        <label htmlFor="as-text" className="text-base font-bold text-ink">
          Bạn đã đặt gì và nhận được gì?
        </label>
        <textarea
          id="as-text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={4}
          maxLength={4000}
          placeholder="Ví dụ: Đặt áo màu đen size L nhưng nhận áo trắng size M, có quay video mở hộp."
          className={`${field} resize-none py-3 leading-relaxed`}
        />
      </div>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-base font-bold text-ink-2">Mua ở đâu?</legend>
          <div className="flex flex-wrap gap-2">
            {PLATFORMS.map(([id, label]) => (
              <button
                key={id}
                type="button"
                aria-pressed={platform === id}
                onClick={() => setPlatform(platform === id ? undefined : id)}
                className="min-h-12 rounded-full bg-surface-alt px-4 text-base font-bold text-ink-2 transition-colors hover:bg-line hover:text-ink aria-pressed:bg-brand aria-pressed:text-white"
              >
                {label}
              </button>
            ))}
          </div>
        </fieldset>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5">
            <span className="text-base font-semibold text-ink-2">Ngày nhận hàng</span>
            <input type="date" value={received} max={today} onChange={(e) => setReceived(e.target.value)} className={`${field} min-h-13`} />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-base font-semibold text-ink-2">Ứng dụng ghi đổi trả trong (ngày)</span>
            <input type="number" inputMode="numeric" min={1} max={365} value={days} onChange={(e) => setDays(e.target.value)} placeholder="Ví dụ: 15" className={`${field} min-h-13`} />
          </label>
        </div>

      <PrivacyNote gemini={gemini} />
      <button type="submit" disabled={!ready} className={btn.primary}>
        Kiểm tra và soạn khiếu nại
        <IconArrowRight className="size-5" />
      </button>
    </form>
  );
}
