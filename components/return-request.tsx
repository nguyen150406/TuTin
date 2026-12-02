"use client";

import Link from "next/link";
import { useState } from "react";
import { RESOLUTIONS, type Resolution } from "@/lib/cho-mau/catalog";
import type { AfterSalesSummary } from "@/lib/schema/check";
import { fetchOrders, hhmm, submitReturn, type ReturnView } from "@/lib/ui/cho-mau";
import { IconArrowUpRight, IconBasket, IconCheck, IconRefresh, IconSend } from "./icons";
import { ProductImg } from "./cho-mau/product-img";
import { btn, field } from "./ui";

// Phiếu "Yêu cầu trả hàng" TuTin soạn sẵn cho đơn trên Chợ Mẫu (sàn mô phỏng có API).
// Human-in-the-loop: người dùng đọc, sửa mô tả, chọn đổi / hoàn tiền rồi tự bấm gửi; TuTin không gửi ngầm.

type Props = { as: AfterSalesSummary; checkId?: string; readOnly?: boolean };

function Timeline({ r }: { r: ReturnView }) {
  return (
    <ol className="flex flex-col gap-0">
      {r.steps.map((s, i) => {
        const last = i === r.steps.length - 1;
        return (
          <li key={s.code} className="relative flex gap-3 pb-4 last:pb-0">
            {!last && <span aria-hidden className="absolute left-[13px] top-7 h-[calc(100%-1.25rem)] w-0.5 bg-go" />}
            <span className={`flex size-7 shrink-0 items-center justify-center rounded-full ${last && r.status !== "dong_y" ? "bg-brand-soft text-brand" : "bg-go text-white"}`}>
              <IconCheck className="size-4" />
            </span>
            <span className="flex flex-col">
              <span className={`text-lg leading-snug ${last ? "font-bold text-ink" : "text-ink-2"}`}>{s.label}</span>
              <span className="text-base text-ink-3">lúc {hhmm(s.at)}</span>
            </span>
          </li>
        );
      })}
      {r.status === "da_huy" && <li className="pl-10 text-lg font-bold text-ink-3">Đã hủy yêu cầu</li>}
    </ol>
  );
}

export function ReturnRequestCard({ as, checkId, readOnly = false }: Props) {
  const order = as.order!;
  const draft = as.return_request;
  const [resolution, setResolution] = useState<Resolution>(draft?.resolution ?? "hoan_tien");
  const [description, setDescription] = useState(draft?.description ?? "");
  const [sent, setSent] = useState<ReturnView | undefined>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const orderHref = `/cho-mau/don/${order.id}`;

  const refresh = async () => {
    setBusy(true);
    setError(undefined);
    try {
      const o = (await fetchOrders()).find((x) => x.id === order.id);
      if (o?.return) setSent(o.return);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không cập nhật được");
    } finally {
      setBusy(false);
    }
  };

  const send = async () => {
    if (!draft) return;
    setBusy(true);
    setError(undefined);
    try {
      setSent(await submitReturn({ order_id: order.id, reason: draft.reason, resolution, description: description.trim(), evidence: draft.evidence, check_id: checkId }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Chưa gửi được");
    } finally {
      setBusy(false);
    }
  };

  const head = (
    <div className="flex flex-wrap items-center gap-2">
      <span className="inline-flex items-center gap-1.5 rounded-full bg-[#e6f4f1] px-3 py-1 text-sm font-extrabold text-[#0b5f56]">
        <IconBasket className="size-4" /> Chợ Mẫu · sàn mô phỏng
      </span>
      <span className="text-base font-semibold text-ink-3">
        Đơn {order.code} · {order.shop}
      </span>
    </div>
  );

  // Đã có yêu cầu (gửi vừa xong, hoặc có từ trước lúc TuTin kiểm).
  if (sent || as.existing_return) {
    return (
      <section aria-label="Yêu cầu trả hàng" className="flex flex-col gap-4 rounded-lg bg-surface p-5 shadow-card">
        {head}
        <div className="flex items-start gap-3">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-go text-white">
            <IconCheck className="size-6" />
          </span>
          <div>
            <h2 className="text-[1.375rem] font-extrabold leading-tight tracking-[-0.02em] text-ink">
              {sent ? `Đã gửi yêu cầu ${sent.code}` : `Đơn đã có yêu cầu ${as.existing_return!.code}`}
            </h2>
            <p className="mt-1 text-lg leading-relaxed text-ink-2">{sent ? sent.status_label : as.existing_return!.status_label}</p>
          </div>
        </div>
        {sent && <Timeline r={sent} />}
        {sent && sent.status !== "dong_y" && sent.status !== "da_huy" && <p className="text-base leading-relaxed text-ink-3">Shop trên sàn mô phỏng tự phản hồi sau khoảng 1–3 phút. Bấm cập nhật để xem.</p>}
        {error && <p className="rounded-2xl bg-stop-soft px-4 py-3 text-base text-stop">{error}</p>}
        <div className="flex flex-wrap gap-2">
          {!readOnly && (
            <button type="button" onClick={refresh} disabled={busy} className={`${btn.secondary} px-5 text-base`}>
              <IconRefresh className="size-5" /> {busy ? "Đang cập nhật…" : "Cập nhật trạng thái"}
            </button>
          )}
          <Link href={orderHref} className={`${btn.outline} px-5 text-base`}>
            Xem đơn trên Chợ Mẫu <IconArrowUpRight className="size-5" />
          </Link>
        </div>
      </section>
    );
  }

  if (!draft) return null;

  return (
    <section aria-label="Yêu cầu trả hàng soạn sẵn" className="flex flex-col gap-4 rounded-lg bg-surface p-5 shadow-card">
      {head}
      <div className="flex items-start gap-3">
        {order.image && <ProductImg path={order.image} alt="" size={200} className="size-16 shrink-0 rounded-xl border border-line" />}
        <div className="min-w-0">
          <h2 className="text-[1.375rem] font-extrabold leading-tight tracking-[-0.02em] text-ink">Yêu cầu trả hàng TuTin đã soạn</h2>
          <p className="mt-1 text-lg leading-relaxed text-ink-2">
            {order.product}
            {order.variant.length > 0 && ` (${order.variant.map(([k, v]) => `${k}: ${v}`).join(", ")})`}. Đọc lại rồi bấm gửi, TuTin chỉ gửi khi bạn bấm.
          </p>
        </div>
      </div>

      <dl className="flex flex-col gap-3 text-lg">
        <div className="flex flex-col gap-1">
          <dt className="text-base font-semibold text-ink-3">Lý do</dt>
          <dd className="font-bold text-ink">{draft.reason_label}</dd>
        </div>
        <div className="flex flex-col gap-1.5">
          <dt className="text-base font-semibold text-ink-3">Bạn muốn</dt>
          <dd className="flex flex-wrap gap-2" role="radiogroup" aria-label="Bạn muốn">
            {(Object.keys(RESOLUTIONS) as Resolution[]).map((k) => (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={resolution === k}
                disabled={readOnly}
                onClick={() => setResolution(k)}
                className="min-h-12 rounded-full bg-surface-alt px-4 text-base font-bold text-ink-2 transition-colors hover:bg-line aria-checked:bg-brand aria-checked:text-white"
              >
                {RESOLUTIONS[k]}
              </button>
            ))}
          </dd>
        </div>
        <div className="flex flex-col gap-1.5">
          <dt>
            <label htmlFor="rr-desc" className="text-base font-semibold text-ink-3">
              Mô tả gửi shop (sửa được)
            </label>
          </dt>
          <dd>
            <textarea id="rr-desc" value={description} readOnly={readOnly} onChange={(e) => setDescription(e.target.value)} rows={5} maxLength={1500} className={`${field} resize-y py-3 text-base leading-relaxed`} />
          </dd>
        </div>
        {draft.evidence.length > 0 && (
          <div className="flex flex-col gap-1.5">
            <dt className="text-base font-semibold text-ink-3">Bằng chứng kèm theo</dt>
            <dd>
              <ul className="flex flex-col gap-1.5">
                {draft.evidence.map((e) => (
                  <li key={e} className="flex items-center gap-2 text-base text-ink">
                    <IconCheck className="size-4 shrink-0 text-go" /> {e}
                  </li>
                ))}
              </ul>
            </dd>
          </div>
        )}
      </dl>

      {error && <p className="rounded-2xl bg-stop-soft px-4 py-3 text-base text-stop">{error}</p>}
      {readOnly ? (
        <p className="text-base text-ink-3">Chỉ người mua gửi được yêu cầu này, trên máy của họ.</p>
      ) : (
        <>
          <button type="button" onClick={send} disabled={busy || description.trim().length < 10} className={btn.primary}>
            <IconSend className="size-5" /> {busy ? "Đang gửi…" : "Gửi yêu cầu lên Chợ Mẫu"}
          </button>
          <p className="-mt-1 text-center text-base text-ink-3">Sàn mô phỏng để thử: không có hàng thật, không có tiền thật.</p>
        </>
      )}
    </section>
  );
}
