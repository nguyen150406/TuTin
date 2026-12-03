"use client";

import { CheckCircle2, ClipboardCopy, ExternalLink, Info, Loader2, Plus, QrCode, RefreshCw, Trash2, XCircle } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { InventoryRes, MomoListRes, MomoPaymentRow } from "@/lib/ban-hang/api-types";
import { api, useApi } from "./api";
import { dateTimeVi, ErrorBox, Fold, Spinner, TONE, vnd } from "./ui";

// Thu tiền đơn bán ngoài sàn (Facebook, Zalo, tại chỗ) qua MoMo: chọn món → mã QR / link thanh toán → khách trả →
// đơn tự vào kênh "QR MoMo", trừ tồn kho, trợ lý chia lại tồn kho giữa các sàn. Trạng thái tự hỏi lại MoMo mỗi vài giây.

const STATUS: Record<string, { label: string; tone: string }> = {
  cho_thanh_toan: { label: "Chờ khách trả", tone: "warn" },
  da_thanh_toan: { label: "Đã nhận tiền", tone: "trust" },
  that_bai: { label: "Không thành công", tone: "danger" },
};
const POLL_MS = 4000;
const POLL_FOR_MS = 15 * 60_000;

/** Thẻ một yêu cầu thanh toán: QR, link, trạng thái tự cập nhật. */
export function MomoPaymentCard({ initial, onPaid }: { initial: MomoPaymentRow; onPaid?: () => void }) {
  const [p, setP] = useState(initial);
  const [note, setNote] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [copied, setCopied] = useState(false);
  const paidCb = useRef(onPaid);
  useEffect(() => {
    paidCb.current = onPaid;
  });
  const check = async (manual = false) => {
    if (manual) setChecking(true);
    try {
      const r = await api<{ payment: MomoPaymentRow; recorded: boolean; rebalanced: { skus: number; moved_units: number } | null }>(`/momo/trang-thai?id=${p.id}`);
      setP(r.payment);
      if (r.recorded) {
        setNote(`Đơn ${r.payment.order_id} đã vào kênh QR MoMo và đã trừ tồn kho.${r.rebalanced ? ` Trợ lý đã chia lại tồn kho ${r.rebalanced.skus} sản phẩm giữa các sàn.` : ""}`);
        paidCb.current?.();
      } else if (manual && r.payment.status === "cho_thanh_toan") setNote("MoMo báo khách chưa trả xong.");
    } catch (e) {
      if (manual) setNote((e as Error).message);
    } finally {
      if (manual) setChecking(false);
    }
  };
  const pending = p.status === "cho_thanh_toan";
  useEffect(() => {
    if (!pending) return;
    const started = Date.now();
    const t = setInterval(() => {
      if (Date.now() - started > POLL_FOR_MS) clearInterval(t);
      else void check();
    }, POLL_MS);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending, p.id]);
  const st = STATUS[p.status] ?? STATUS.cho_thanh_toan;
  const svg = p.qr_svg && /^\s*(<\?xml|<svg)/.test(p.qr_svg) ? p.qr_svg : null;
  return (
    <section className="card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2.5">
        <b className="flex items-center gap-1.5 text-sm">
          <QrCode size={15} aria-hidden /> Thanh toán MoMo · {vnd(p.amount_vnd)}
        </b>
        <span className={`chip border ${TONE[st.tone]}`}>
          {p.status === "da_thanh_toan" ? <CheckCircle2 size={13} aria-hidden /> : p.status === "that_bai" ? <XCircle size={13} aria-hidden /> : <Loader2 size={13} className="animate-spin" aria-hidden />} {st.label}
        </span>
      </div>
      <div className="flex flex-wrap gap-4 p-4">
        {pending && svg && (
          <div className="w-44 shrink-0">
            <div className="rounded-2xl border border-line bg-white p-2 [&_svg]:h-auto [&_svg]:w-full" role="img" aria-label="Mã QR thanh toán MoMo" dangerouslySetInnerHTML={{ __html: svg }} />
            <p className="mt-1 text-center text-xs text-ink-mute">Khách mở MoMo, quét mã</p>
          </div>
        )}
        <div className="min-w-[220px] flex-1 text-sm">
          <ul className="space-y-0.5">
            {p.items.map((i) => (
              <li key={i.sku}>
                {i.quantity} × {i.name} <span className="text-ink-mute">({vnd(i.unit_price_vnd)})</span>
              </li>
            ))}
          </ul>
          {p.note && <p className="mt-1 text-xs text-ink-soft">Ghi chú: {p.note}</p>}
          <p className="mt-2 font-mono text-xs text-ink-mute">
            Mã đơn {p.order_id} · tạo {dateTimeVi(p.created_at)}
            {p.paid_at ? ` · trả ${dateTimeVi(p.paid_at)}` : ""}
          </p>
          {p.status === "that_bai" && p.message && <p className="mt-1 text-xs text-danger">{p.message}</p>}
          {pending && p.pay_url && (
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                className="btn-outline !py-1.5 text-xs"
                onClick={async () => {
                  await navigator.clipboard.writeText(p.pay_url!).catch(() => {});
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                }}
              >
                <ClipboardCopy size={14} aria-hidden /> {copied ? "Đã chép link" : "Chép link gửi khách (Zalo, Messenger)"}
              </button>
              <a className="btn-ghost !py-1.5 text-xs" href={p.pay_url} target="_blank" rel="noopener noreferrer">
                <ExternalLink size={14} aria-hidden /> Mở trang thanh toán
              </a>
              <button type="button" className="btn-ghost !py-1.5 text-xs" disabled={checking} onClick={() => check(true)}>
                {checking ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <RefreshCw size={14} aria-hidden />} Kiểm tra ngay
              </button>
            </div>
          )}
          {note && (
            <p className={`mt-3 rounded-xl border p-2 text-xs ${TONE[p.status === "da_thanh_toan" ? "trust" : "info"]}`} role="status">
              {note}
            </p>
          )}
          {p.env === "sandbox" && <p className="mt-2 text-xs text-ink-mute">Môi trường thử nghiệm của MoMo – tiền không thật. Trả thử bằng ứng dụng MoMo thử nghiệm (MoMo UAT) theo hướng dẫn của MoMo.</p>}
        </div>
      </div>
    </section>
  );
}

type Line = { sku: string; quantity: number; price: string };
const digits = (s: string) => s.replace(/\D/g, "");

export function MomoPanel({ onChanged }: { onChanged?: () => void }) {
  const q = useApi<MomoListRes>("/momo");
  const inv = useApi<InventoryRes>("/ton-kho");
  const [lines, setLines] = useState<Line[]>([{ sku: "", quantity: 1, price: "" }]);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [created, setCreated] = useState<MomoPaymentRow | null>(null);
  if (q.error) return <ErrorBox error={q.error} onRetry={q.reload} />;
  if (!q.data || !inv.data) return <Spinner />;
  const products = inv.data.items.filter((i) => i.stock > 0);
  const bySku = new Map(inv.data.items.map((i) => [i.sku, i]));
  const unit = (l: Line) => (l.price ? Number(l.price) : (bySku.get(l.sku)?.price_vnd ?? 0));
  const total = lines.reduce((t, l) => t + (l.sku ? unit(l) * l.quantity : 0), 0);
  const set = (k: number, v: Partial<Line>) => setLines((ls) => ls.map((l, i) => (i === k ? { ...l, ...v } : l)));
  const submit = async () => {
    setBusy(true);
    setErr(null);
    try {
      const items = lines.filter((l) => l.sku).map((l) => ({ sku: l.sku, quantity: l.quantity, ...(l.price ? { unit_price_vnd: Number(l.price) } : {}) }));
      const r = await api<{ payment: MomoPaymentRow }>("/momo", { body: { items, note: note.trim() || undefined } });
      setCreated(r.payment);
      setLines([{ sku: "", quantity: 1, price: "" }]);
      setNote("");
      q.reload();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const paid = () => {
    q.reload();
    inv.reload();
    onChanged?.();
  };
  return (
    <div className="space-y-5">
      <Fold id="momo-create" title="Thu tiền đơn ngoài sàn qua MoMo" defaultOpen>
      <section className="card p-5" aria-labelledby="momo-title">
        <h2 id="momo-title" className="flex items-center gap-2 font-bold">
          <QrCode size={18} aria-hidden /> Thu tiền đơn ngoài sàn qua MoMo
          {q.data.env === "sandbox" && <span className={`chip border ${TONE.info}`}>Thử nghiệm</span>}
        </h2>
        <p className="mt-1 max-w-3xl text-[13px] leading-relaxed text-ink-soft">
          Khách chốt đơn qua Facebook, Zalo hay mua tại chỗ: chọn món, TuTin tạo mã QR và link thanh toán MoMo đúng số tiền. Khách trả xong, MoMo báo về TuTin: đơn tự vào kênh <b>QR MoMo</b> (tính vào lãi thật, thuế), tồn kho tự trừ và trợ lý chia lại tồn kho giữa các sàn nếu cần – không cần nhập file.
        </p>
        {!q.data.configured ? (
          <p className={`mt-4 flex items-start gap-2 rounded-2xl border p-3 text-sm ${TONE.warn}`}>
            <Info size={16} className="mt-0.5 shrink-0" aria-hidden /> Thu tiền qua cổng thanh toán chưa bật trên bản này.
          </p>
        ) : (
          <div className="mt-4 space-y-2">
            {lines.map((l, k) => {
              const p = bySku.get(l.sku);
              return (
                <div key={k} className="flex flex-wrap items-end gap-2">
                  <div className="min-w-[240px] flex-1">
                    <label className="label" htmlFor={`mm-sku-${k}`}>
                      Sản phẩm
                    </label>
                    <select id={`mm-sku-${k}`} className="input" value={l.sku} onChange={(e) => set(k, { sku: e.target.value, price: "" })}>
                      <option value="">– Chọn sản phẩm –</option>
                      {products.map((i) => (
                        <option key={i.sku} value={i.sku}>
                          {i.name} · còn {i.stock} · {vnd(i.price_vnd)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="label" htmlFor={`mm-q-${k}`}>
                      Số lượng
                    </label>
                    <input id={`mm-q-${k}`} className="input !w-20" type="number" min={1} max={p?.stock ?? 999} value={l.quantity} onChange={(e) => set(k, { quantity: Math.max(1, Math.min(999, Number(e.target.value) || 1)) })} />
                  </div>
                  <div>
                    <label className="label" htmlFor={`mm-p-${k}`}>
                      Giá một món (bỏ trống = giá bán)
                    </label>
                    <input id={`mm-p-${k}`} className="input !w-40" inputMode="numeric" placeholder={p?.price_vnd ? p.price_vnd.toLocaleString("vi-VN") : "VD: 150.000"} value={l.price ? Number(l.price).toLocaleString("vi-VN") : ""} onChange={(e) => set(k, { price: digits(e.target.value) })} />
                  </div>
                  {lines.length > 1 && (
                    <button type="button" className="btn-ghost !p-2" aria-label="Bỏ dòng này" onClick={() => setLines((ls) => ls.filter((_, i) => i !== k))}>
                      <Trash2 size={15} aria-hidden />
                    </button>
                  )}
                </div>
              );
            })}
            <div className="flex flex-wrap items-end gap-2 pt-1">
              <button type="button" className="btn-ghost !py-1.5 text-xs" disabled={lines.length >= 20} onClick={() => setLines((ls) => [...ls, { sku: "", quantity: 1, price: "" }])}>
                <Plus size={14} aria-hidden /> Thêm món
              </button>
              <div className="min-w-[200px] flex-1">
                <label className="label" htmlFor="mm-note">
                  Ghi chú (tên khách, kênh chốt đơn)
                </label>
                <input id="mm-note" className="input" maxLength={120} placeholder="VD: chị Lan – Zalo" value={note} onChange={(e) => setNote(e.target.value)} />
              </div>
              <p className="text-sm">
                Tổng: <b className="text-lg tabular-nums">{vnd(total)}</b>
              </p>
              <button type="button" className="btn-primary !py-2" disabled={busy || !total} onClick={submit}>
                {busy ? <Loader2 size={15} className="animate-spin" aria-hidden /> : <QrCode size={15} aria-hidden />} Tạo mã thanh toán
              </button>
            </div>
            {err && <ErrorBox error={{ message: err }} />}
          </div>
        )}
      </section>
      </Fold>
      {created && <MomoPaymentCard key={created.id} initial={created} onPaid={paid} />}
      {q.data.items.filter((p) => p.id !== created?.id).length > 0 && (
        <Fold id="momo-recent" title="Thanh toán gần đây" defaultOpen>
        <section className="card overflow-hidden">
          <h3 className="px-5 pt-4 pb-2 text-sm font-bold">Thanh toán gần đây</h3>
          <div className="space-y-3 px-5 pb-5">
            {q.data.items
              .filter((p) => p.id !== created?.id)
              .map((p) =>
                p.status === "cho_thanh_toan" ? (
                  <MomoPaymentCard key={p.id} initial={p} onPaid={paid} />
                ) : (
                  <div key={p.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-line p-3 text-sm">
                    <span className={`chip border ${TONE[(STATUS[p.status] ?? STATUS.that_bai).tone]}`}>{(STATUS[p.status] ?? STATUS.that_bai).label}</span>
                    <b className="tabular-nums">{vnd(p.amount_vnd)}</b>
                    <span className="min-w-[160px] flex-1 truncate text-ink-soft">{p.items.map((i) => `${i.quantity} × ${i.name}`).join(", ")}</span>
                    <span className="font-mono text-xs text-ink-mute">
                      {p.order_id} · {dateTimeVi(p.paid_at ?? p.created_at)}
                    </span>
                  </div>
                ),
              )}
          </div>
        </section>
        </Fold>
      )}
    </div>
  );
}
