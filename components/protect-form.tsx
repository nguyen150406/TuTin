"use client";

import { useState } from "react";
import { getFamilyKey } from "@/lib/ui/family-key";
import { decodeQrFile } from "@/lib/ui/qr-decode";
import type { CaseExtra } from "@/lib/ui/use-check";
import { IconArrowRight, IconCheck, IconQr, IconShield } from "./icons";
import { btn, card, field } from "./ui";

// Form chế độ bảo vệ (multi-agent): Payment & Scam (tin nhắn + mã QR) và After-Sales (đặt gì / nhận gì).
// Ảnh QR được giải mã ngay trên trình duyệt – chỉ chuỗi payload gửi lên. Thông tin thêm là gợi ý, không bắt buộc.

type Submit = (input: string, extra: CaseExtra) => void;

const textareaCls =
  "w-full resize-none rounded-xl bg-transparent px-3 pb-2 pt-3 text-lg leading-relaxed text-ink placeholder:text-ink-3 focus:outline-none focus-visible:outline-none";
const wrapCls = `${card} flex flex-col p-2 transition-[border-color,box-shadow] duration-150 focus-within:border-brand focus-within:shadow-[0_0_0_4px_rgb(11_93_71_/_0.12),var(--shadow-card)]`;

function Check({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: React.ReactNode }) {
  return (
    <label className="flex min-h-12 cursor-pointer items-start gap-3 py-1 text-lg leading-snug text-ink">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-1 size-6 shrink-0 accent-[var(--color-brand)]" />
      <span>{children}</span>
    </label>
  );
}

const PrivacyNote = ({ qr = false }: { qr?: boolean }) => (
  <p className="flex items-start gap-2 text-base leading-relaxed text-ink-3">
    <IconShield className="mt-1 size-4 shrink-0" />
    TuTin tự che số tài khoản, số điện thoại, mã OTP trước khi xử lý{qr ? "; ảnh QR được đọc ngay trên máy bạn, không tải lên" : ""}. Đừng dán mật khẩu hay mã PIN.
  </p>
);

export function PaymentForm({ onSubmit }: { onSubmit: Submit }) {
  const [text, setText] = useState("");
  const [qr, setQr] = useState<{ payload: string; label: string } | undefined>();
  const [qrError, setQrError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [more, setMore] = useState(false);
  const [paid, setPaid] = useState(false);
  const [name, setName] = useState("");
  const [relative, setRelative] = useState(false);

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true);
    setQrError(undefined);
    try {
      const payload = await decodeQrFile(f);
      if (!payload) setQrError("Không đọc được mã QR trong ảnh này. Bạn thử ảnh rõ hơn, chụp thẳng mã nhé.");
      else setQr({ payload, label: payload.startsWith("000201") ? "Mã QR chuyển khoản" : /^https?:/i.test(payload) ? "Mã QR chứa link (TuTin không mở link)" : "Mã QR chứa chữ" });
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
      <div className={wrapCls}>
        <label htmlFor="pay-text" className="sr-only">
          Tin nhắn cần kiểm
        </label>
        <textarea
          id="pay-text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={5}
          maxLength={4000}
          placeholder="Dán tin nhắn của shop, shipper hoặc người lạ đòi chuyển tiền, đặt cọc, gửi mã…"
          className={textareaCls}
        />
        <div className="flex flex-wrap items-center gap-2 border-t border-line px-1 pt-2">
          <label className={`${btn.secondary} min-h-12 cursor-pointer px-4 text-base`}>
            <IconQr className="size-5" />
            {busy ? "Đang đọc mã…" : qr ? "Đổi ảnh mã QR" : "Thêm ảnh mã QR"}
            <input type="file" accept="image/*" className="sr-only" onChange={(e) => void onFile(e.target.files?.[0])} />
          </label>
          {qr && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-soft px-3 py-1 text-base font-semibold text-brand-ink">
              <IconCheck className="size-4" /> {qr.label}
              <button type="button" onClick={() => setQr(undefined)} className="ml-1 underline decoration-brand/40 underline-offset-2" aria-label="Bỏ mã QR">
                Bỏ
              </button>
            </span>
          )}
        </div>
        {qrError && (
          <p role="status" className="mx-2 mb-1 mt-2 rounded-xl bg-wait-soft px-3 py-2 text-base leading-relaxed text-wait">
            {qrError}
          </p>
        )}
      </div>

      <div>
        <button type="button" onClick={() => setMore(!more)} aria-expanded={more} className={`${btn.quiet} text-lg`}>
          {more ? "Ẩn thông tin thêm" : "Thêm thông tin (không bắt buộc)"}
        </button>
        {more && (
          <div className="mt-2 flex flex-col gap-2 rounded-2xl border border-line bg-surface p-4">
            <Check checked={paid} onChange={setPaid}>
              Đơn này tôi đã thanh toán trước (không phải trả khi nhận hàng)
            </Check>
            <label className="flex flex-col gap-1.5 pt-1">
              <span className="text-base font-semibold text-ink-2">Tên người nhận tiền mà shop báo</span>
              <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="Ví dụ: Cửa hàng ABC" className={`${field} min-h-13`} />
            </label>
          </div>
        )}
      </div>

      <Check checked={relative} onChange={setRelative}>
        Tôi đang kiểm giúp người thân, hoặc muốn người thân xem cùng
      </Check>

      <PrivacyNote qr />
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

export function AfterSalesForm({ onSubmit }: { onSubmit: Submit }) {
  const [text, setText] = useState("");
  const [platform, setPlatform] = useState<(typeof PLATFORMS)[number][0] | undefined>();
  const [received, setReceived] = useState("");
  const [days, setDays] = useState("");
  const today = new Date().toISOString().slice(0, 10);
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
      <div className={wrapCls}>
        <label htmlFor="as-text" className="sr-only">
          Mô tả đơn hàng
        </label>
        <textarea
          id="as-text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={4}
          maxLength={4000}
          placeholder="Bạn đã đặt gì và nhận được gì? Ví dụ: Đặt áo màu đen size L nhưng nhận áo trắng size M, có quay video mở hộp."
          className={textareaCls}
        />
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-base font-semibold text-ink-2">Mua ở đâu?</legend>
        <div className="flex flex-wrap gap-2">
          {PLATFORMS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={platform === id}
              onClick={() => setPlatform(platform === id ? undefined : id)}
              className="min-h-12 rounded-full border border-line-strong bg-surface px-4 text-base font-semibold text-ink-2 transition-colors hover:border-ink-3 aria-pressed:border-brand aria-pressed:bg-brand-soft aria-pressed:text-brand-ink"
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
          <input type="number" inputMode="numeric" min={1} max={365} value={days} onChange={(e) => setDays(e.target.value)} placeholder="Xem trong trang đơn hàng" className={`${field} min-h-13`} />
        </label>
      </div>

      <PrivacyNote />
      <button type="submit" disabled={!ready} className={btn.primary}>
        Kiểm tra và soạn khiếu nại
        <IconArrowRight className="size-5" />
      </button>
    </form>
  );
}
