import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Bot, PackageX } from 'lucide-react';
import { api } from '../lib/api';
import { useAsync } from '../lib/useAsync';
import { dateTimeVi, vnd } from '../lib/format';
import { Empty, ErrorBox, PageTitle, Spinner, TONE } from '../components/ui';
import { EvidenceGallery, RETURN_STATUS_TONE, ReturnConfirmCard, ReturnStepper, SimulatePanel } from '../components/ReturnWidgets';

const TABS: [string, string, string[]][] = [['all', 'Tất cả', []], ['active', 'Đang xử lý', ['PENDING_SELLER', 'APPROVED', 'IN_TRANSIT']], ['done', 'Đã hoàn tiền', ['REFUNDED']], ['closed', 'Đã hủy / từ chối', ['CANCELLED', 'REJECTED']]];

export function ReturnsList() {
  const r = useAsync(() => api('/returns'), []); const [tab, setTab] = useState('all');
  if (r.loading) return <Spinner />;
  if (r.error) return <ErrorBox error={r.error} onRetry={r.reload} />;
  const allowed = TABS.find((t) => t[0] === tab)![2];
  const items = r.data.items.filter((x: any) => !allowed.length || allowed.includes(x.status));
  return (
    <div className="space-y-3">
      <PageTitle sub="Nhờ trợ lý chỉ bằng một tin nhắn, hoặc tự gửi yêu cầu từ trang đơn hàng.">Trả hàng / Hoàn tiền</PageTitle>
      <div className="flex flex-wrap gap-2"><Link to="/assistant?prompt=T%C3%B4i%20mu%E1%BB%91n%20tr%E1%BA%A3%20h%C3%A0ng%20m%C3%B3n%20n%C3%A0y%20v%C3%AC%20n%C3%B3%20giao%20sai%20m%C3%A0u" className="btn-primary"><Bot size={16} aria-hidden /> Nhờ trợ lý trả hàng</Link><Link to="/orders" className="btn-outline">Chọn từ đơn hàng</Link></div>
      <div className="flex overflow-x-auto overflow-hidden rounded-2xl bg-white shadow-sm" role="tablist" aria-label="Lọc yêu cầu">{TABS.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={`flex-1 whitespace-nowrap border-b-2 px-4 py-3 text-sm ${tab === k ? 'border-brand text-brand' : 'border-transparent hover:text-brand'}`} onClick={() => setTab(k)}>{l}</button>)}</div>
      {items.length ? <ul className="space-y-3">{items.map((x: any) => (
        <li key={x.id} className="overflow-hidden rounded-2xl bg-white shadow-sm"><Link to={`/returns/${x.id}`} className="block hover:bg-cream">
          <div className="flex items-center justify-between border-b border-line px-4 py-2.5 text-sm"><b>{x.code}</b><span className={`chip border ${TONE[RETURN_STATUS_TONE[x.status]]}`}>{x.statusLabel}</span></div>
          <div className="px-4 py-3 text-sm"><p>{x.name} <span className="text-ink-mute">× {x.quantity}</span></p><p className="text-xs text-ink-mute">{x.seller} · {x.reasonLabel}</p></div>
          <div className="flex items-center justify-between border-t border-line px-4 py-2.5 text-sm"><span className="text-xs text-ink-mute">{dateTimeVi(x.createdAt)}{x.requestedVia === 'AI_ASSISTANT' && ' · gửi bởi trợ lý AI'}</span><span>Hoàn tiền: <b className="text-lg text-price">{vnd(x.refundAmountVnd)}</b></span></div></Link></li>))}</ul>
        : <Empty title="Chưa có yêu cầu trả hàng nào"><p>Khi bạn gửi yêu cầu, tiến trình và tiền hoàn sẽ hiện ở đây.</p></Empty>}
    </div>
  );
}

export function ReturnDetail() {
  const { id } = useParams(); const d = useAsync(() => api(`/returns/${id}`), [id]);
  if (d.loading) return <Spinner />;
  if (d.error) return <ErrorBox error={d.error} onRetry={d.reload} />;
  const r = d.data.request;
  return (
    <div className="mx-auto max-w-3xl space-y-3">
      <PageTitle sub={`Gửi lúc ${dateTimeVi(r.createdAt)}${r.requestedVia === 'AI_ASSISTANT' ? ' · bởi trợ lý AI' : ''}`}>Yêu cầu {r.code}</PageTitle>
      <section className="rounded-sm bg-white p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2"><span className={`chip border ${TONE[RETURN_STATUS_TONE[r.status]]}`}>{r.statusLabel}</span><Link className="text-sm text-brand underline" to={`/orders/${r.orderId}`}>Xem đơn hàng gốc</Link></div>
        <ReturnStepper status={r.status} />
        {r.pickupCode && r.status !== 'REFUNDED' && <p className="rounded-sm bg-cream p-2 text-sm">Mã lấy hàng/gửi trả: <b className="font-mono">{r.pickupCode}</b></p>}
        <SimulatePanel request={r} onChange={() => d.reload()} />
      </section>
      <section className="rounded-sm bg-white p-5 shadow-sm">
        <h2 className="mb-2 font-semibold">Sản phẩm trả</h2>
        <p className="text-sm">{r.name} × {r.quantity} <span className="text-ink-mute">· {r.seller}</span></p>
        <dl className="mt-3 space-y-1 text-sm">
          <div className="flex justify-between"><dt className="text-ink-mute">Lý do</dt><dd className="text-right">{r.reasonLabel}</dd></div>
          <div className="flex justify-between"><dt className="text-ink-mute">Phí gửi trả</dt><dd>{r.returnShippingBy === 'SELLER' ? 'Shop chịu' : 'Người mua chịu'}</dd></div>
          <div className="flex justify-between"><dt className="text-ink-mute">Tiền hàng</dt><dd>{vnd(r.unitPriceVnd * r.quantity)}</dd></div>
          {r.shippingRefundVnd > 0 && <div className="flex justify-between"><dt className="text-ink-mute">Hoàn phí vận chuyển</dt><dd>{vnd(r.shippingRefundVnd)}</dd></div>}
          <div className="flex justify-between border-t border-line pt-2 text-base"><dt className="font-semibold">Tổng tiền hoàn</dt><dd className="font-bold text-price">{vnd(r.refundAmountVnd)}</dd></div>
        </dl>
        <p className="mt-2 text-xs text-ink-mute">{r.label}</p>
      </section>
      {(r.reasonDetail || r.evidence?.length > 0) && (
        <section className="space-y-3 rounded-sm bg-white p-5 shadow-sm">
          <h2 className="font-semibold">Minh chứng gửi shop</h2>
          {r.reasonDetail && <p className="whitespace-pre-line rounded-sm bg-cream p-3 text-sm">{r.reasonDetail}</p>}
          {r.evidence?.length > 0 ? <EvidenceGallery photos={r.evidence} /> : <p className="text-xs text-ink-mute">Yêu cầu này được tạo trước khi bắt buộc ảnh minh chứng.</p>}
        </section>)}
      <section className="rounded-sm bg-white p-5 shadow-sm"><h2 className="mb-3 font-semibold">Lịch sử xử lý</h2>
        <ol className="space-y-3 border-l-2 border-line pl-4">{[...r.timeline].reverse().map((t: any, i: number) => (
          <li key={i} className="relative text-sm"><span className="absolute -left-[22px] top-1 h-2.5 w-2.5 rounded-full bg-brand" aria-hidden /><p>{t.note}</p><p className="text-xs text-ink-mute">{dateTimeVi(t.at)} · {t.actor === 'BUYER' ? 'Người mua' : t.actor === 'SELLER' ? 'Shop (mô phỏng)' : 'Hệ thống'}</p></li>))}</ol></section>
    </div>
  );
}

/** Manual form (like a marketplace "Request return" page): pick item + reason, preview refund, confirm. */
export function ReturnForm() {
  const { id } = useParams(); const [sp] = useSearchParams(); const nav = useNavigate();
  const data = useAsync(() => api('/returns/eligible-orders'), []); const reasons = useAsync(() => api('/returns/reasons'), []);
  const [itemId, setItemId] = useState(sp.get('item') || ''); const [qty, setQty] = useState(1); const [reason, setReason] = useState('WRONG_ITEM');
  const [prev, setPrev] = useState<any>(null); const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null);
  if (data.loading || reasons.loading) return <Spinner />;
  if (data.error) return <ErrorBox error={data.error} onRetry={data.reload} />;
  const order = data.data.items.find((o: any) => o.orderId === id || o.code === id);
  if (!order) return <Empty title="Không tìm thấy đơn hàng có thể trả"><Link className="btn-primary mt-3" to="/orders">Về đơn mua</Link></Empty>;
  const item = order.items.find((i: any) => i.itemId === itemId) || order.items.find((i: any) => i.returnable) || order.items[0];
  const check = async () => {
    setBusy(true); setErr(null); setPrev(null);
    try { setPrev(await api('/returns/preview', { method: 'POST', body: { orderId: order.orderId, itemId: item.itemId, quantity: qty, reasonCode: reason } })); } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <div className="mx-auto max-w-2xl space-y-3">
      <PageTitle sub={`Đơn ${order.code} · còn ${order.daysLeft} ngày trong thời hạn đổi trả`}>Yêu cầu trả hàng / hoàn tiền</PageTitle>
      <Link to={`/assistant?orderId=${order.orderId}&prompt=${encodeURIComponent('Tôi muốn trả hàng món trong đơn này vì ')}`} className="flex items-center gap-2 rounded-sm border border-brand/30 bg-brand-soft p-3 text-sm text-brand hover:bg-white"><Bot size={18} aria-hidden /> <span><b>Nhanh hơn:</b> nhắn cho trợ lý lý do trả hàng, trợ lý sẽ tự làm hết các bước còn lại.</span></Link>
      <section className="space-y-4 rounded-sm bg-white p-5 shadow-sm">
        <div><label className="label" htmlFor="it">Sản phẩm</label>
          <select id="it" className="input" value={item.itemId} onChange={(e) => { setItemId(e.target.value); setPrev(null); setQty(1); }}>{order.items.map((i: any) => <option key={i.itemId} value={i.itemId}>{i.name} (× {i.quantity}){i.returnable ? '' : ' — không thể trả'}</option>)}</select>
          {item.blocker && <p className="mt-1 text-sm text-danger" role="alert">{item.blocker.message}</p>}</div>
        <div><label className="label" htmlFor="q">Số lượng trả</label><input id="q" type="number" min={1} max={Math.max(1, item.availableQty)} className="input !w-28" value={qty} onChange={(e) => { setQty(Math.max(1, Number(e.target.value) || 1)); setPrev(null); }} /></div>
        <div><span className="label">Lý do</span>
          <div className="space-y-1" role="radiogroup" aria-label="Lý do trả hàng">{reasons.data?.items.map((r: any) => <label key={r.code} className="flex cursor-pointer items-center gap-2 text-sm"><input type="radio" name="reason" className="accent-brand" checked={reason === r.code} onChange={() => { setReason(r.code); setPrev(null); }} /> {r.label}</label>)}</div></div>
        <p className="text-xs text-ink-mute">Bước tiếp theo: tải ảnh minh chứng và viết mô tả chi tiết để shop xem xét.</p>
        {err && <p className="rounded-sm bg-danger-soft p-2 text-sm text-danger" role="alert">{err}</p>}
        <button className="btn-primary" disabled={busy || !item.returnable} onClick={check}>{busy ? 'Đang kiểm tra…' : 'Kiểm tra & xem tiền hoàn'}</button>
      </section>
      {prev && !prev.ok && <div className="rounded-sm border border-danger/30 bg-danger-soft p-3 text-sm text-danger" role="alert"><b className="flex items-center gap-1"><PackageX size={16} aria-hidden /> Chưa thể gửi yêu cầu:</b><ul className="mt-1 list-disc pl-5">{prev.issues.map((i: any, k: number) => <li key={k}>{i.message}</li>)}</ul></div>}
      {prev?.ok && <ReturnConfirmCard card={{ orderId: prev.order.id, orderCode: prev.order.code, itemId: prev.item.itemId, itemName: prev.item.name, seller: prev.item.seller, quantity: prev.quantity, reasonCode: prev.reason.code, reasonLabel: prev.reason.label, reasonDetail: prev.reasonDetail, evidenceRules: prev.evidence, refund: prev.refund, process: prev.process, daysLeft: prev.order.daysLeft, confirmToken: prev.confirmToken }} />}
      <button className="text-sm text-ink-soft underline" onClick={() => nav(-1)}>Quay lại</button>
    </div>
  );
}
