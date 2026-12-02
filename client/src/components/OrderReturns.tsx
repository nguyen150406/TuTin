// Returns & refunds (simulated) for one order: request form with server-side preview, and progress of existing requests.
import { useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { api } from '../lib/api';
import { useAsync } from '../lib/useAsync';
import { dateTimeVi, newIdempotencyKey, vnd } from '../lib/format';
import { TONE } from './ui';

export const RETURN_TONE: Record<string, string> = { PENDING_SELLER: 'warn', APPROVED: 'info', IN_TRANSIT: 'info', REFUNDED: 'trust', REJECTED: 'danger', CANCELLED: 'ink' };

const STEP_BUTTONS: Record<string, [string, string, boolean?][]> = {
  PENDING_SELLER: [['seller-approve', 'Mô phỏng: shop duyệt'], ['seller-reject', 'Mô phỏng: shop từ chối'], ['cancel', 'Hủy yêu cầu', true]],
  APPROVED: [['ship', 'Tôi đã gửi hàng trả'], ['cancel', 'Hủy yêu cầu', true]],
  IN_TRANSIT: [['receive', 'Mô phỏng: shop nhận hàng & hoàn tiền']],
};

export function ReturnCard({ r, onChanged }: { r: any; onChanged?: () => void }) {
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null);
  const step = async (s: string) => {
    setBusy(true); setErr(null);
    try { await api(`/returns/${r.id}/${s}`, { method: 'POST', body: { confirm: true } }); onChanged?.(); } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <li className="rounded-sm border border-line bg-white">
      <div className="flex items-center justify-between border-b border-line px-4 py-2.5 text-sm"><b>{r.code}</b><span className={`chip border ${TONE[RETURN_TONE[r.status] || 'ink']}`}>{r.statusLabel}</span></div>
      <div className="space-y-2 px-4 py-3 text-sm">
        <div className="flex justify-between gap-3"><span>{r.name} <span className="text-ink-mute">× {r.quantity}</span><br /><span className="text-xs text-ink-mute">{r.seller} · {r.reasonLabel}</span></span><span className="text-right">Hoàn: <b className="text-price">{vnd(r.refundAmountVnd)}</b>{r.shippingRefundVnd > 0 && <><br /><span className="text-xs text-ink-mute">gồm phí ship {vnd(r.shippingRefundVnd)}</span></>}</span></div>
        {r.pickupCode && r.status === 'APPROVED' && <p className="text-xs">Mã gửi trả: <b className="font-mono">{r.pickupCode}</b> · Phí gửi trả: {r.returnShippingBy === 'SELLER' ? 'shop chịu' : 'người mua chịu'}</p>}
        <ol className="space-y-0.5 border-l-2 border-line pl-3 text-xs text-ink-mute">{r.timeline?.map((t: any, k: number) => <li key={k}>{dateTimeVi(t.at)} — {t.note}</li>)}</ol>
        {STEP_BUTTONS[r.status] && onChanged && <div className="flex flex-wrap gap-2 pt-1">{STEP_BUTTONS[r.status].map(([s, label, danger]) => <button key={s} className={danger ? 'text-sm text-danger underline' : 'btn-ghost'} disabled={busy} onClick={() => step(s)}>{label}</button>)}</div>}
        {err && <p className="text-sm text-danger" role="alert">{err}</p>}
      </div>
    </li>
  );
}

export function OrderReturns({ order, onChanged }: { order: any; onChanged: () => void }) {
  const reasons = useAsync(() => api('/returns/reasons'), []);
  const list = useAsync(() => api('/returns'), [order.id]);
  const returnable = ['PAID', 'COMPLETED'].includes(order.status);
  const items = order.items.filter((i: any) => i.quantity - (i.returnedQty || 0) > 0);
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ itemId: items[0]?.itemId || '', quantity: 1, reasonCode: '', reasonDetail: '' });
  const [preview, setPreview] = useState<any>(null); const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null);
  const mine = (list.data?.items || []).filter((r: any) => r.orderId === order.id);
  const item = order.items.find((i: any) => i.itemId === f.itemId);
  const edit = (patch: Partial<typeof f>) => { setF({ ...f, ...patch }); setPreview(null); setAgree(false); };
  const reload = () => { list.reload(); onChanged(); };

  const doPreview = async () => {
    setBusy(true); setErr(null);
    try { setPreview(await api('/returns/preview', { method: 'POST', body: { orderId: order.id, ...f, reasonDetail: f.reasonDetail || undefined } })); } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  const submit = async () => {
    setBusy(true); setErr(null);
    try {
      await api('/returns', { method: 'POST', body: { orderId: order.id, ...f, reasonDetail: f.reasonDetail || undefined, confirm: true, confirmToken: preview.confirmToken, idempotencyKey: newIdempotencyKey() } });
      setOpen(false); setPreview(null); setAgree(false); reload();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };

  if (!returnable && !mine.length) return null;
  return (
    <div className="card space-y-4 p-5">
      <div className="flex items-center justify-between gap-3"><h2 className="font-semibold">Trả hàng / Hoàn tiền</h2>
        {returnable && items.length > 0 && !open && <button className="btn-ghost" onClick={() => setOpen(true)}><RotateCcw size={16} aria-hidden /> Yêu cầu trả hàng</button>}</div>
      {reasons.data && <p className="text-xs text-ink-mute">Đổi trả trong {reasons.data.windowDays} ngày kể từ ngày đặt. {reasons.data.label}</p>}
      {open && (
        <div className="space-y-3 rounded-lg border border-line p-4">
          <div><label className="label" htmlFor="rt-item">Sản phẩm</label>
            <select id="rt-item" className="input" value={f.itemId} onChange={(e) => edit({ itemId: e.target.value, quantity: 1 })}>{items.map((i: any) => <option key={i.itemId} value={i.itemId}>{i.name} (còn trả được {i.quantity - (i.returnedQty || 0)})</option>)}</select></div>
          <div><label className="label" htmlFor="rt-qty">Số lượng</label>
            <input id="rt-qty" type="number" className="input" min={1} max={item ? item.quantity - (item.returnedQty || 0) : 1} value={f.quantity} onChange={(e) => edit({ quantity: Math.max(1, Number(e.target.value) || 1) })} /></div>
          <div><label className="label" htmlFor="rt-reason">Lý do</label>
            <select id="rt-reason" className="input" value={f.reasonCode} onChange={(e) => edit({ reasonCode: e.target.value })}><option value="">— Chọn lý do —</option>{reasons.data?.items.map((r: any) => <option key={r.code} value={r.code}>{r.label}</option>)}</select></div>
          <div><label className="label" htmlFor="rt-detail">Mô tả thêm (không bắt buộc)</label>
            <textarea id="rt-detail" className="input" rows={2} maxLength={500} value={f.reasonDetail} onChange={(e) => edit({ reasonDetail: e.target.value })} /></div>
          {!preview?.ok && <div className="flex gap-2"><button className="btn-primary" disabled={busy || !f.itemId || !f.reasonCode} onClick={doPreview}>Xem số tiền hoàn</button><button className="btn-ghost" onClick={() => { setOpen(false); setPreview(null); }}>Đóng</button></div>}
          {preview && !preview.ok && <ul className="space-y-1 text-sm text-danger" role="alert">{preview.issues.map((x: any, k: number) => <li key={k}>{x.message}</li>)}</ul>}
          {preview?.ok && (
            <div className="space-y-3 rounded-lg bg-cream p-3 text-sm">
              <p>Tiền hàng: <b>{vnd(preview.refund.itemsVnd)}</b>{preview.refund.shippingRefundVnd > 0 && <> + phí vận chuyển <b>{vnd(preview.refund.shippingRefundVnd)}</b></>} = <b className="text-price">{vnd(preview.refund.totalVnd)}</b></p>
              <p className="text-xs text-ink-mute">{preview.refund.method}. {preview.process.note}</p>
              <label className="flex items-start gap-2"><input type="checkbox" className="mt-0.5 h-4 w-4 accent-brand" checked={agree} onChange={(e) => setAgree(e.target.checked)} /> Tôi xác nhận gửi yêu cầu trả hàng này (hoàn tiền mô phỏng).</label>
              <div className="flex gap-2"><button className="btn-primary" disabled={!agree || busy} onClick={submit}>Gửi yêu cầu</button><button className="btn-ghost" onClick={() => { setPreview(null); setAgree(false); }}>Sửa lại</button></div>
            </div>)}
          {err && <p className="text-sm text-danger" role="alert">{err}</p>}
        </div>)}
      {mine.length > 0 && <ul className="space-y-3">{mine.map((r: any) => <ReturnCard key={r.id} r={r} onChanged={reload} />)}</ul>}
    </div>
  );
}
