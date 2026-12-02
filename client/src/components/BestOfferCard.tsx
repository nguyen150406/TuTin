import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Award, ShoppingCart, Star, Tag } from 'lucide-react';
import { api } from '../lib/api';
import { useApp } from '../lib/store';
import { vnd } from '../lib/format';
import { RiskBadge, VerifyBadge, fmtSold } from './ui';

const FLAG: Record<string, { label: string; cls: string }> = {
  RECOMMENDED: { label: 'Khuyến nghị', cls: 'bg-brand text-white' }, CHEAPEST: { label: 'Rẻ nhất', cls: 'bg-sky text-navy' }, MOST_TRUSTED: { label: 'Uy tín nhất', cls: 'bg-aqua text-navy' },
};

/** Result of "find the cheapest AND most trustworthy seller": every number below was ranked by the server, not by the LLM. */
export function BestOfferCard({ card }: { card: any }) {
  const { user, refreshCart } = useApp(); const nav = useNavigate();
  const [busy, setBusy] = useState<string | null>(null); const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const add = async (listingId: string) => {
    if (!user) return nav('/login', { state: { from: '/assistant' } });
    setBusy(listingId); setMsg(null);
    try { await api('/cart/items', { method: 'POST', body: { listingId, quantity: 1 } }); await refreshCart(); setMsg({ ok: true, t: 'Đã thêm vào giỏ hàng (chưa đặt đơn).' }); } catch (e: any) { setMsg({ ok: false, t: e.message }); } finally { setBusy(null); }
  };
  const cmp = card.screenshotComparison;
  return (
    <div className="space-y-3 rounded-sm border border-line bg-white p-3 text-sm" aria-label="Kết quả so sánh các shop">
      <div className="flex items-center gap-3"><img src={card.product.imageUrl} alt="" className="h-14 w-14 rounded-sm border border-line object-cover" />
        <div><p className="text-xs text-ink-mute">Sản phẩm đã nhận diện</p><p className="font-semibold leading-snug">{card.product.name}</p></div></div>
      {card.notes?.length > 0 && <ul className="rounded-sm bg-info-soft p-2 text-xs text-info">{card.notes.map((n: string) => <li key={n}>• {n}</li>)}</ul>}
      {cmp && <p className="text-xs text-ink-soft">Giá bạn thấy trong ảnh: <b>{vnd(cmp.screenshotPriceVnd)}</b> · Shop khuyến nghị bán {vnd(cmp.screenshotPriceVnd - cmp.differenceVnd)} ({cmp.differenceVnd >= 0 ? `rẻ hơn ${vnd(cmp.differenceVnd)}` : `đắt hơn ${vnd(-cmp.differenceVnd)}`}, chưa gồm ship).</p>}
      <ul className="space-y-2">{card.offers.map((o: any) => (
        <li key={o.listingId} className={`rounded-sm border p-3 ${o.flags.includes('RECOMMENDED') ? 'border-brand bg-brand-soft/60' : 'border-line'}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div><p className="flex flex-wrap items-center gap-2 font-medium">{o.seller.name} <VerifyBadge status={o.seller.verificationStatus} />{o.flags.map((f: string) => <span key={f} className={`chip ${FLAG[f].cls}`}>{f === 'RECOMMENDED' ? <Award size={12} aria-hidden /> : <Tag size={12} aria-hidden />} {FLAG[f].label}</span>)}</p>
              <p className="mt-0.5 flex flex-wrap items-center gap-x-3 text-xs text-ink-mute"><span className="inline-flex items-center gap-1"><Star size={12} className="fill-amber-500 text-amber-500" aria-hidden /> {o.avgRating || '—'} ({o.reviewCount})</span><span>Đã bán {fmtSold(o.soldCount)}</span><span>{o.code}</span></p></div>
            <div className="text-right"><p className="text-base font-bold text-price">{vnd(o.totalVnd)}</p><p className="text-[11px] text-ink-mute">{vnd(o.priceVnd)} + ship {o.shippingFeeVnd ? vnd(o.shippingFeeVnd) : '0đ'}</p></div></div>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2"><RiskBadge band={o.risk.band} score={o.risk.score} size="sm" />
            <div className="flex gap-2"><Link to={`/item/${o.listingId}`} className="btn-ghost !px-3 !py-1.5 text-xs">Xem</Link>
              {o.flags.includes('RECOMMENDED') && <button className="btn-primary !px-3 !py-1.5 text-xs" disabled={busy === o.listingId} onClick={() => add(o.listingId)}><ShoppingCart size={14} aria-hidden /> Thêm vào giỏ</button>}</div></div>
          {o.risk.topSignals.length > 0 && <p className="mt-1 text-[11px] text-ink-mute">Tín hiệu: {o.risk.topSignals.join('; ')}</p>}
        </li>))}</ul>
      {msg && <p className={`text-xs ${msg.ok ? 'text-brand' : 'text-danger'}`} role={msg.ok ? 'status' : 'alert'}>{msg.t} {msg.ok && <Link to="/cart" className="font-semibold underline">Xem giỏ hàng</Link>}</p>}
      <p className="text-[11px] text-ink-mute">Quy tắc chọn: {card.rule} Chỉ số rủi ro là chỉ báo kinh nghiệm, không phải xác suất. Dữ liệu mô phỏng.</p>
    </div>
  );
}
