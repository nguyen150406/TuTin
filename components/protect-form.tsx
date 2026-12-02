"use client";

import { useEffect, useState } from "react";
import { ddmm, fetchOrders, type OrderView } from "@/lib/ui/cho-mau";
import { getFamilyKey } from "@/lib/ui/family-key";
import { decodeQrFile } from "@/lib/ui/qr-decode";
import type { CaseExtra } from "@/lib/ui/use-check";
import { IconArrowRight, IconBasket, IconCheck, IconQr, IconShield } from "./icons";
import { ILLO_BY_KIND } from "./illos";
import { btn, field } from "./ui";

// Form chế độ bảo vệ: Chuyển tiền (tin nhắn + mã QR) và Đổi trả (đặt gì / nhận gì).
// Ảnh QR giải mã ngay trên trình duyệt, không gửi ảnh lên máy chủ; thông tin nhạy cảm được che trước khi xử lý.

type Submit = (input: string, extra: CaseExtra) => void;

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

const PrivacyNote = ({ qr = false }: { qr?: boolean }) => (
  <p className="flex items-start gap-2.5 text-base leading-relaxed text-ink-2">
    <IconShield className="mt-1 size-4 shrink-0 text-brand" />
    <span>
      TuTin tự che số tài khoản, số điện thoại và mã bí mật trước khi xử lý
      {qr ? "; ảnh mã QR được đọc ngay trên máy bạn, không gửi ảnh đi" : ""}. Đừng dán mật khẩu hay mã PIN.
    </span>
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

  const onFile = async (input: HTMLInputElement) => {
    const f = input.files?.[0];
    input.value = "";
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

/** Chọn đơn trên Chợ Mẫu (sàn mô phỏng có API): TuTin đọc phân loại, ngày giao, hạn trả từ đơn và gửi yêu cầu thay bạn. */
function OrderPicker({ selected, onSelect, autoOpen }: { selected?: OrderView; onSelect: (o: OrderView | undefined) => void; autoOpen?: string }) {
  const [orders, setOrders] = useState<OrderView[] | undefined>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | undefined>();

  const load = async (pick?: string) => {
    setLoading(true);
    setError(undefined);
    try {
      const list = await fetchOrders();
      setOrders(list);
      const o = pick ? list.find((x) => x.id === pick) : undefined;
      if (o) onSelect(o);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không tải được đơn");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (autoOpen) void load(autoOpen);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoOpen]);

  if (selected) {
    const Illo = ILLO_BY_KIND[selected.illo];
    return (
      <div className="flex items-center gap-3 rounded-2xl border-2 border-[#9fd6cc] bg-[#f1faf8] p-3">
        <span className="flex size-14 shrink-0 items-center justify-center rounded-xl bg-white p-1.5">
          <Illo className="size-full" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-extrabold text-[#0b5f56]">Chợ Mẫu · đơn {selected.code}</p>
          <p className="truncate text-base font-bold text-ink">{selected.product}</p>
          <p className="text-base text-ink-3">{selected.variant.map(([k, v]) => `${k}: ${v}`).join(" · ")}</p>
        </div>
        <button type="button" onClick={() => onSelect(undefined)} className="min-h-12 shrink-0 rounded-full px-3 text-base font-bold text-brand-ink underline underline-offset-4">
          Bỏ chọn
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2 rounded-2xl bg-[#f1faf8] p-4">
      <p className="flex items-center gap-2 text-base font-bold text-[#0b5f56]">
        <IconBasket className="size-5" /> Mua trên Chợ Mẫu (sàn mô phỏng)?
      </p>
      {!orders ? (
        <>
          <p className="text-base leading-relaxed text-ink-2">Chọn đơn để TuTin tự đọc đơn, tính hạn và gửi yêu cầu trả hàng giúp bạn.</p>
          <button type="button" onClick={() => void load()} disabled={loading} className={`${btn.secondary} self-start bg-white px-5 text-base`}>
            {loading ? "Đang tải đơn…" : "Chọn đơn từ Chợ Mẫu"}
          </button>
        </>
      ) : (
        <ul className="flex flex-col gap-2" aria-label="Đơn trên Chợ Mẫu">
          {orders.map((o) => {
            const Illo = ILLO_BY_KIND[o.illo];
            return (
              <li key={o.id}>
                <button type="button" onClick={() => onSelect(o)} className="flex w-full items-center gap-3 rounded-xl bg-white p-2.5 text-left shadow-card transition-colors hover:bg-surface-alt">
                  <span className="flex size-12 shrink-0 items-center justify-center rounded-lg bg-paper p-1">
                    <Illo className="size-full" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-base font-bold text-ink">{o.product}</span>
                    <span className="block text-sm text-ink-3">
                      {o.code} · giao {ddmm(o.delivered_at)} · {o.return && o.return.status !== "da_huy" ? `đã có yêu cầu ${o.return.code}` : o.returnable ? `trả hàng đến ${ddmm(o.return_until)}` : "hết hạn trả hàng"}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {error && <p className="text-base text-stop">{error}</p>}
    </div>
  );
}

export function AfterSalesForm({ onSubmit, initialOrder }: { onSubmit: Submit; initialOrder?: string }) {
  const [text, setText] = useState("");
  const [platform, setPlatform] = useState<(typeof PLATFORMS)[number][0] | undefined>();
  const [received, setReceived] = useState("");
  const [days, setDays] = useState("");
  const [order, setOrder] = useState<OrderView | undefined>();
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
          hints: order
            ? { task: "sau_mua", cho_mau_order: order.id, family_owner: getFamilyKey(true) }
            : {
                task: "sau_mua",
                platform,
                received_at: received || undefined,
                return_days: Number.isInteger(nDays) && nDays >= 1 && nDays <= 365 ? nDays : undefined,
                family_owner: getFamilyKey(),
              },
        });
      }}
    >
      <OrderPicker selected={order} onSelect={setOrder} autoOpen={initialOrder} />

      <div className="flex flex-col gap-2">
        <label htmlFor="as-text" className="text-base font-bold text-ink">
          {order ? "Bạn nhận được gì, có vấn đề gì?" : "Bạn đã đặt gì và nhận được gì?"}
        </label>
        <textarea
          id="as-text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={4}
          maxLength={4000}
          placeholder={order ? "Ví dụ: Nhận áo màu trắng size M, có quay video mở hộp." : "Ví dụ: Đặt áo màu đen size L nhưng nhận áo trắng size M, có quay video mở hộp."}
          className={`${field} resize-none py-3 leading-relaxed`}
        />
      </div>

      {order ? (
        <p className="text-base leading-relaxed text-ink-2">TuTin đọc phân loại đã đặt, ngày giao và hạn trả hàng từ đơn {order.code}, bạn không cần nhập.</p>
      ) : (
      <>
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
      </>
      )}

      <PrivacyNote />
      <button type="submit" disabled={!ready} className={btn.primary}>
        Kiểm tra và soạn khiếu nại
        <IconArrowRight className="size-5" />
      </button>
    </form>
  );
}
