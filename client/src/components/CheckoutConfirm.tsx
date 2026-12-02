import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { api } from '../lib/api';
import { newIdempotencyKey, vnd } from '../lib/format';
import { useApp } from '../lib/store';

/** Final order summary + explicit user confirmation. The ONLY place an order gets created. */
export function CheckoutConfirm({ items, subtotalVnd, shippingTotalVnd, totalVnd, confirmToken, budget, compact = false }: { items: any[]; subtotalVnd: number; shippingTotalVnd: number; totalVnd: number; confirmToken: string; budget?: number; compact?: boolean }) {
  const nav = useNavigate(); const { refreshCart } = useApp();
  const saved = JSON.parse(localStorage.getItem('tm_addr') || '{}');
  const [addr, setAddr] = useState({ fullName: saved.fullName || '', phone: saved.phone || '', line: saved.line || '' });
  const [ok, setOk] = useState(false); const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null);
  const key = useRef(newIdempotencyKey()); // same key on retry => no duplicate orders
  const valid = addr.fullName.trim() && addr.phone.trim().length >= 8 && addr.line.trim().length >= 3;
  const over = budget && budget > 0 && totalVnd > budget;
  const submit = async () => {
    setBusy(true); setErr(null);
    try {
      localStorage.setItem('tm_addr', JSON.stringify(addr));
      const r = await api('/orders', { method: 'POST', body: { confirm: true, confirmToken, idempotencyKey: key.current, shippingAddress: addr } });
      await refreshCart(); nav(`/orders/${r.order.id}`);
    } catch (e: any) { setErr(e.code === 'CART_CHANGED' ? `${e.message} Hãy mở lại bước thanh toán để xem tổng tiền mới.` : e.message); } finally { setBusy(false); }
  };
  return (
    <div className={compact ? 'space-y-3' : 'card space-y-4 p-5'}>
      <h3 className="font-semibold">Tóm tắt đơn hàng cuối cùng</h3>
      <ul className="divide-y divide-line text-sm">{items.map((l) => <li key={l.listingId} className="flex justify-between gap-3 py-2"><span>{l.name} <span className="text-ink-mute">× {l.quantity}</span><br /><span className="text-xs text-ink-mute">{l.sellerName} · {l.listingCode}</span></span><b>{vnd(l.priceVnd * l.quantity)}</b></li>)}</ul>
      <dl className="space-y-1 text-sm"><div className="flex justify-between"><dt className="text-ink-soft">Tạm tính</dt><dd>{vnd(subtotalVnd)}</dd></div><div className="flex justify-between"><dt className="text-ink-soft">Phí vận chuyển</dt><dd>{vnd(shippingTotalVnd)}</dd></div><div className="flex justify-between border-t border-line pt-2 text-base"><dt className="font-semibold">Tổng thanh toán</dt><dd className="font-bold text-price">{vnd(totalVnd)}</dd></div></dl>
      {over && <p className="rounded-lg bg-warn-soft p-2 text-sm text-warn" role="alert">Tổng tiền vượt ngân sách bạn đã đặt ({vnd(budget)}).</p>}
      <div className="grid gap-3 sm:grid-cols-2"><div><label className="label" htmlFor={`n${key.current}`}>Người nhận</label><input id={`n${key.current}`} className="input" value={addr.fullName} onChange={(e) => setAddr({ ...addr, fullName: e.target.value })} autoComplete="name" /></div>
        <div><label className="label" htmlFor={`p${key.current}`}>Số điện thoại</label><input id={`p${key.current}`} className="input" value={addr.phone} onChange={(e) => setAddr({ ...addr, phone: e.target.value })} autoComplete="tel" inputMode="tel" /></div>
        <div className="sm:col-span-2"><label className="label" htmlFor={`a${key.current}`}>Địa chỉ</label><input id={`a${key.current}`} className="input" value={addr.line} onChange={(e) => setAddr({ ...addr, line: e.target.value })} autoComplete="street-address" /></div></div>
      <p className="text-xs text-ink-mute">Đây là địa chỉ giả lập; hãy dùng thông tin hư cấu. Không nhập thông tin thẻ/ngân hàng ở bất kỳ đâu trong ứng dụng.</p>
      <label className="flex cursor-pointer items-start gap-2 text-sm"><input type="checkbox" className="mt-0.5 h-4 w-4 accent-brand" checked={ok} onChange={(e) => setOk(e.target.checked)} /> <span>Tôi đã kiểm tra sản phẩm, người bán và tổng tiền <b>{vnd(totalVnd)}</b>, và đồng ý tạo đơn hàng này.</span></label>
      {err && <p className="rounded-lg bg-danger-soft p-2 text-sm text-danger" role="alert">{err}</p>}
      <button className="btn-primary w-full" disabled={!ok || !valid || busy} onClick={submit}><Lock size={15} aria-hidden /> {busy ? 'Đang tạo đơn…' : 'Xác nhận đặt hàng'}</button>
      <p className="text-center text-xs text-ink-mute">Bước tiếp theo là thanh toán <b>mô phỏng</b> — không phát sinh giao dịch ngân hàng thật.</p>
    </div>
  );
}
