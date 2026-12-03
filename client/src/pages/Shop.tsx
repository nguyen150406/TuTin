// Auth, cart, checkout, orders (+ simulated payment), budget
import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { Minus, PackageCheck, Plus, QrCode, Store, Trash2 } from 'lucide-react';
import { api } from '../lib/api';
import { useAsync } from '../lib/useAsync';
import { useApp, roleHome } from '../lib/store';
import { ORDER_STATUS, dateTimeVi, vnd } from '../lib/format';
import { Empty, ErrorBox, PageTitle, Spinner, TONE, VerifyBadge } from '../components/ui';
import { Bot, PackageX } from 'lucide-react';
import { CheckoutConfirm } from '../components/CheckoutConfirm';
import { OrderReturns, ReturnCard } from '../components/OrderReturns';

export function RequireAuth({ children, roles }: { children: JSX.Element; roles?: string[] }) {
  const { user, loading } = useApp(); const loc = useLocation();
  if (loading) return <Spinner />;
  if (!user) return <Navigate to="/login" state={{ from: loc.pathname + loc.search }} replace />;
  if (roles && !roles.includes(user.role)) return <Navigate to={roleHome(user.role)} replace />;
  return children;
}

export function Auth({ mode }: { mode: 'login' | 'register' }) {
  const { login, register } = useApp(); const nav = useNavigate(); const loc = useLocation();
  const from = (loc.state as any)?.from || '/';
  const [f, setF] = useState({ email: '', password: '', name: '', asSeller: false, shopName: '' }); const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setErr(null);
    try { const u = mode === 'login' ? await login(f.email, f.password) : await register({ email: f.email, password: f.password, name: f.name, ...(f.asSeller ? { asSeller: true, shopName: f.shopName || undefined } : {}) }); nav(u.role === 'buyer' ? from : roleHome(u.role), { replace: true }); }
    catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  const demo = (email: string) => setF({ ...f, email, password: 'Demo@12345' });
  return (
    <div className="mx-auto max-w-md">
      <PageTitle sub={mode === 'login' ? 'Chào mừng trở lại.' : 'Tạo tài khoản để dùng giỏ hàng, ngân sách và trợ lý AI.'}>{mode === 'login' ? 'Đăng nhập' : 'Đăng ký'}</PageTitle>
      <form onSubmit={submit} className="card space-y-4 p-6">
        {mode === 'register' && <div><label className="label" htmlFor="name">Họ tên</label><input id="name" className="input" required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoComplete="name" /></div>}
        <div><label className="label" htmlFor="email">Email</label><input id="email" type="email" className="input" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} autoComplete="email" /></div>
        <div><label className="label" htmlFor="pw">Mật khẩu {mode === 'register' && '(tối thiểu 8 ký tự)'}</label><input id="pw" type="password" className="input" required minLength={mode === 'register' ? 8 : 1} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} /></div>
        {mode === 'register' && <><label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-brand" checked={f.asSeller} onChange={(e) => setF({ ...f, asSeller: e.target.checked })} /> Đăng ký làm người bán demo</label>
          {f.asSeller && <div><label className="label" htmlFor="shop">Tên gian hàng</label><input id="shop" className="input" value={f.shopName} onChange={(e) => setF({ ...f, shopName: e.target.value })} /></div>}</>}
        {err && <p className="rounded-lg bg-danger-soft p-2 text-sm text-danger" role="alert">{err}</p>}
        <button className="btn-primary w-full" disabled={busy}>{busy ? 'Đang xử lý…' : mode === 'login' ? 'Đăng nhập' : 'Tạo tài khoản'}</button>
        <p className="text-center text-sm text-ink-soft">{mode === 'login' ? <>Chưa có tài khoản? <Link className="font-semibold text-brand" to="/register" state={{ from }}>Đăng ký</Link></> : <>Đã có tài khoản? <Link className="font-semibold text-brand" to="/login" state={{ from }}>Đăng nhập</Link></>}</p>
      </form>
      {mode === 'login' && <div className="mt-4 rounded-xl border border-dashed border-info/40 bg-info-soft p-4 text-sm text-info"><b>Tài khoản demo</b> (mật khẩu <code>Demo@12345</code>):<div className="mt-2 flex flex-wrap gap-2">{[['Người mua', 'buyer@trustmart.demo'], ['Người bán', 'seller@trustmart.demo'], ['Quản trị', 'admin@trustmart.demo']].map(([l, e]) => <button key={e} type="button" className="btn-ghost !py-1.5 !text-xs" onClick={() => demo(e)}>{l}</button>)}</div></div>}
    </div>
  );
}

export function Cart() {
  const { refreshCart } = useApp();
  const c = useAsync(() => api('/cart'), []);
  const [err, setErr] = useState<string | null>(null);
  const act = async (fn: () => Promise<any>) => { setErr(null); try { c.setData(await fn()); await refreshCart(); } catch (e: any) { setErr(e.message); } };
  if (c.loading) return <Spinner />;
  if (c.error) return <ErrorBox error={c.error} onRetry={c.reload} />;
  const d = c.data;
  if (!d.items.length) return <Empty title="Giỏ hàng trống"><Link to="/products" className="btn-primary mt-4">Tiếp tục mua sắm</Link></Empty>;
  return (
    <div>
      <PageTitle>Giỏ hàng</PageTitle>
      {err && <p className="mb-3 rounded-lg bg-danger-soft p-3 text-sm text-danger" role="alert">{err}</p>}
      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-3">{Object.values(d.items.reduce((m: any, l: any) => { (m[l.sellerId] ||= { id: l.sellerId, name: l.sellerName, ver: l.sellerVerification, ship: l.shippingFeeVnd, items: [] }).items.push(l); m[l.sellerId].ship = Math.max(m[l.sellerId].ship, l.shippingFeeVnd); return m; }, {})).map((g: any) => (
          <section key={g.id} className="overflow-hidden rounded-2xl bg-white shadow-sm" aria-label={`Shop ${g.name}`}>
            <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2.5 text-sm"><Store size={16} aria-hidden /><Link to={`/sellers/${g.id}`} className="font-medium hover:text-brand">{g.name}</Link><VerifyBadge status={g.ver} /><span className="ml-auto text-xs text-ink-mute">Phí vận chuyển của shop: {g.ship ? vnd(g.ship) : 'miễn phí'}</span></div>
            <ul className="divide-y divide-line">{g.items.map((l: any) => (
              <li key={l.itemId} className="flex gap-4 p-4"><img src={l.imageUrl} alt="" className="h-20 w-20 rounded-sm border border-line object-cover" />
                <div className="flex-1"><Link to={`/item/${l.listingId}`} className="text-sm hover:text-brand">{l.name}</Link><p className="text-xs text-ink-mute">{l.listingCode}</p>
                  {l.optionGroups?.length > 0 && <div className="mt-1.5 flex flex-wrap gap-2">{l.optionGroups.map((g: any) => { const cur = l.variant?.find((v: any) => v.name === g.name)?.value || ''; return (
                    <label key={g.name} className={`flex items-center gap-1.5 text-xs ${cur ? 'text-ink-soft' : 'font-semibold text-warn'}`}>{g.name}
                      <select className="rounded-lg border border-line bg-white px-2 py-1 text-xs" value={cur} onChange={(e) => act(() => api(`/cart/items/${l.itemId}`, { method: 'PATCH', body: { variant: [...(l.variant || []).filter((v: any) => v.name !== g.name), { name: g.name, value: e.target.value }] } }))}>
                        {!cur && <option value="">Chọn…</option>}{g.values.map((v: string) => <option key={v} value={v}>{v}</option>)}</select></label>); })}</div>}
                  {l.quantity > l.stockQuantity && <p className="mt-1 text-xs text-danger" role="alert">Chỉ còn {l.stockQuantity} sản phẩm.</p>}
                  <div className="mt-2 flex items-center gap-2"><button className="btn-ghost !p-1.5" aria-label="Giảm số lượng" disabled={l.quantity <= 1} onClick={() => act(() => api(`/cart/items/${l.itemId}`, { method: 'PATCH', body: { quantity: l.quantity - 1 } }))}><Minus size={14} /></button><span className="w-8 text-center text-sm font-semibold" aria-live="polite">{l.quantity}</span><button className="btn-ghost !p-1.5" aria-label="Tăng số lượng" onClick={() => act(() => api(`/cart/items/${l.itemId}`, { method: 'PATCH', body: { quantity: l.quantity + 1 } }))}><Plus size={14} /></button>
                    <button className="ml-3 flex items-center gap-1 text-sm text-danger" onClick={() => act(() => api(`/cart/items/${l.itemId}`, { method: 'DELETE' }))}><Trash2 size={14} aria-hidden /> Xóa</button></div></div>
                <div className="text-right text-sm"><p className="text-ink-mute">{vnd(l.priceVnd)}</p><b className="text-price">{vnd(l.lineTotalVnd)}</b></div></li>))}</ul>
          </section>))}</div>
        <aside className="card h-fit space-y-3 p-5"><h2 className="font-semibold">Tổng quan</h2>
          <dl className="space-y-1 text-sm"><div className="flex justify-between"><dt className="text-ink-soft">Tạm tính</dt><dd>{vnd(d.subtotalVnd)}</dd></div><div className="flex justify-between"><dt className="text-ink-soft">Phí vận chuyển</dt><dd>{vnd(d.shippingTotalVnd)}</dd></div><div className="flex justify-between border-t border-line pt-2 text-base"><dt className="font-semibold">Tổng</dt><dd className="font-bold text-price">{vnd(d.totalVnd)}</dd></div></dl>
          <p className="text-xs text-ink-mute">Tổng tiền do máy chủ tính lại khi thanh toán. Không có mã giảm giá nào ngoài giá niêm yết.</p>
          <Link to="/checkout" className="btn-primary w-full">Tiến hành thanh toán</Link></aside>
      </div>
    </div>
  );
}

export function Checkout() {
  const v = useAsync(() => api('/checkout/validate', { method: 'POST' }), []);
  if (v.loading) return <Spinner label="Đang kiểm tra tồn kho và giá…" />;
  if (v.error) return <ErrorBox error={v.error} onRetry={v.reload} />;
  const d = v.data;
  return (
    <div className="mx-auto max-w-2xl"><PageTitle sub="Kiểm tra lần cuối trước khi tạo đơn.">Thanh toán</PageTitle>
      {!d.ok ? <div className="space-y-3"><div className="rounded-xl border border-danger/30 bg-danger-soft p-4 text-sm text-danger" role="alert"><b>Chưa thể đặt hàng:</b><ul className="mt-1 list-disc pl-5">{d.issues.map((i: any, k: number) => <li key={k}>{i.message}</li>)}</ul></div><Link className="btn-ghost" to="/cart">Quay lại giỏ hàng</Link></div>
        : <CheckoutConfirm {...d} budget={d.budget?.monthlyVnd} />}
    </div>
  );
}

// Buyer-facing tabs follow the order lifecycle (like common VN marketplaces); a failed payment is still "waiting for payment" since it can be retried.
const ORDER_TABS: [string, string, string[]][] = [['', 'Tất cả', []], ['TO_PAY', 'Chờ thanh toán', ['PENDING_PAYMENT', 'PAYMENT_FAILED']], ['TO_RECEIVE', 'Chờ giao hàng', ['PAID']], ['DONE', 'Hoàn thành', ['COMPLETED']], ['RETURNS', 'Trả hàng/Hoàn tiền', []], ['CANCELLED', 'Đã hủy', ['CANCELLED']]];
export function Orders() {
  const o = useAsync(() => api('/orders'), []);
  const rt = useAsync(() => api('/returns'), []);
  const [tab, setTab] = useState('');
  if (o.loading) return <Spinner />;
  if (o.error) return <ErrorBox error={o.error} onRetry={o.reload} />;
  const returns: any[] = rt.data?.items || [];
  // fully refunded orders that have no return request on record (e.g. seeded history)
  const refundedOnly = o.data.items.filter((x: any) => x.status === 'REFUNDED' && !returns.some((r) => r.orderId === x.id));
  const inTab = (k: string) => { const sts = ORDER_TABS.find((t) => t[0] === k)?.[2] || []; return o.data.items.filter((x: any) => !k || sts.includes(x.status)); };
  const count = (k: string) => (k === 'RETURNS' ? returns.length + refundedOnly.length : inTab(k).length);
  const items = tab === 'RETURNS' ? refundedOnly : inTab(tab);
  return (
    <div><PageTitle>Đơn mua</PageTitle>
      <div className="mb-3 flex overflow-x-auto overflow-hidden rounded-2xl bg-white shadow-sm" role="tablist" aria-label="Lọc đơn hàng">{ORDER_TABS.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={`flex-1 whitespace-nowrap border-b-2 px-4 py-3 text-sm ${tab === k ? 'border-brand text-brand' : 'border-transparent hover:text-brand'}`} onClick={() => setTab(k)}>{l}{k === '' ? '' : ` (${count(k)})`}</button>)}</div>
      {tab === 'RETURNS' && returns.length > 0 && <ul className="mb-3 space-y-3">{returns.map((r) => <li key={r.id}><Link to={`/orders/${r.orderId}`} className="block hover:opacity-90"><ul><ReturnCard r={r} /></ul></Link></li>)}</ul>}
      {tab === 'RETURNS' && !returns.length && !refundedOnly.length ? <Empty title="Chưa có yêu cầu trả hàng nào"><p className="mt-1 text-sm text-ink-mute">Mở một đơn đã nhận hàng (tab Hoàn thành) để yêu cầu trả hàng.</p></Empty>
      : items.length ? <ul className="space-y-3">{items.map((x: any) => { const st = ORDER_STATUS[x.status]; return (
        <li key={x.id} className="overflow-hidden rounded-2xl bg-white shadow-sm"><Link to={`/orders/${x.id}`} className="block hover:bg-cream">
          <div className="flex items-center justify-between border-b border-line px-4 py-2.5 text-sm"><b>{x.code}</b><span className={`chip border ${TONE[st.tone]}`}>{st.label}</span></div>
          <ul className="divide-y divide-line">{x.items.map((i: any, k: number) => <li key={k} className="flex justify-between gap-3 px-4 py-2.5 text-sm"><span>{i.name} <span className="text-ink-mute">× {i.quantity}</span><br /><span className="text-xs text-ink-mute">{i.seller}</span></span><span>{vnd(i.priceVnd)}</span></li>)}</ul>
          <div className="flex items-center justify-between border-t border-line px-4 py-2.5 text-sm"><span className="text-xs text-ink-mute">{dateTimeVi(x.placedAt)}</span><span>Thành tiền: <b className="text-lg text-price">{vnd(x.totalVnd)}</b></span></div></Link>
          {['PENDING_PAYMENT', 'PAYMENT_FAILED'].includes(x.status) && <div className="flex justify-end border-t border-line px-4 py-2"><Link to={`/orders/${x.id}`} className="btn-primary !py-1.5">{x.status === 'PAYMENT_FAILED' ? 'Thanh toán lại' : 'Thanh toán ngay'}</Link></div>}
          {x.status === 'PAID' && <div className="flex items-center justify-end gap-3 border-t border-line px-4 py-2"><span className="text-xs text-ink-mute">Đơn đang được giao. Có thể trả hàng sau khi nhận.</span><Link to={`/orders/${x.id}`} className="btn-primary !py-1.5"><PackageCheck size={14} aria-hidden /> Đã nhận được hàng</Link></div>}
          {x.status === 'COMPLETED' && <div className="flex flex-wrap justify-end gap-2 border-t border-line px-4 py-2"><Link to={`/assistant?orderId=${x.id}&prompt=${encodeURIComponent('Tôi muốn trả hàng món trong đơn này vì ')}`} className="btn-outline !py-1.5"><Bot size={14} aria-hidden /> Nhờ trợ lý trả hàng</Link><Link to={`/orders/${x.id}/return`} className="btn-ghost !py-1.5"><PackageX size={14} aria-hidden /> Trả hàng/Hoàn tiền</Link></div>}</li>); })}</ul>
        : tab === 'RETURNS' ? null : <Empty title="Chưa có đơn hàng ở mục này"><Link className="btn-primary mt-3" to="/products">Mua sắm ngay</Link></Empty>}
    </div>
  );
}

export function OrderDetail() {
  const { id } = useParams(); const { refreshCart } = useApp();
  const o = useAsync(() => api(`/orders/${id}`), [id]);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null); const [confirm, setConfirm] = useState(false);
  if (o.loading) return <Spinner />;
  if (o.error) return <ErrorBox error={o.error} onRetry={o.reload} />;
  const { order, paymentSessions } = o.data; const st = ORDER_STATUS[order.status];
  const open = paymentSessions.find((s: any) => s.status === 'CREATED');
  const run = async (fn: () => Promise<any>) => { setBusy(true); setErr(null); try { await fn(); setConfirm(false); await o.reload(); await refreshCart(); } catch (e: any) { setErr(e.message); } finally { setBusy(false); } };
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <PageTitle sub={`Đặt lúc ${dateTimeVi(order.placedAt)}`}>Đơn {order.code}</PageTitle>
      <div className="card space-y-3 p-5">
        <div className="flex items-center justify-between"><span className={`chip border ${TONE[st.tone]}`}>{st.label}</span><b className="text-xl text-price">{vnd(order.totalVnd)}</b></div>
        <ul className="divide-y divide-line text-sm">{order.items.map((i: any, k: number) => <li key={k} className="flex justify-between py-2"><span>{i.name} × {i.quantity}<br /><span className="text-xs text-ink-mute">{i.seller}{i.variant?.length ? ` · ${i.variant.map((v: any) => `${v.name}: ${v.value}`).join(', ')}` : ''}</span></span><b>{vnd(i.priceVnd * i.quantity)}</b></li>)}</ul>
        <p className="text-xs text-ink-mute">Tạm tính {vnd(order.subtotalVnd)} + vận chuyển {vnd(order.shippingTotalVnd)}. Giao tới: {order.shippingAddress?.fullName}, {order.shippingAddress?.line}.</p>
      </div>
      {err && <p className="rounded-lg bg-danger-soft p-3 text-sm text-danger" role="alert">{err}</p>}
      {['PENDING_PAYMENT', 'PAYMENT_FAILED'].includes(order.status) && (
        <div className="card space-y-4 p-5"><h2 className="font-semibold">Thanh toán mô phỏng</h2>
          <p className="rounded-lg bg-info-soft p-3 text-sm text-info"><b>Thanh toán mô phỏng — không phát sinh giao dịch ngân hàng thật.</b> Hãy chọn kết quả để kiểm thử luồng đơn hàng.</p>
          {order.status === 'PAYMENT_FAILED' && <p className="text-sm text-danger" role="alert">Lần thanh toán trước thất bại. Bạn có thể thử lại (hệ thống sẽ giữ lại hàng nếu còn).</p>}
          {!open ? <button className="btn-primary" disabled={busy} onClick={() => run(() => api('/payments/mock-sessions', { method: 'POST', body: { orderId: order.id } }))}><QrCode size={16} aria-hidden /> {order.status === 'PAYMENT_FAILED' ? 'Thử thanh toán lại' : 'Tạo phiên thanh toán mô phỏng'}</button> : (
            <div className="space-y-3">
              <div className="flex items-center gap-4 rounded-lg border border-dashed border-line p-4"><div className="grid h-24 w-24 place-items-center rounded bg-cream text-ink-mute" aria-hidden><QrCode size={56} /></div>
                <div className="text-sm"><p>Mã thanh toán demo: <b className="font-mono">{open.demoCode}</b></p><p>Số tiền: <b>{vnd(open.amountVnd)}</b></p><p className="text-xs text-ink-mute">Tham chiếu: {open.providerRef}</p></div></div>
              <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-0.5 h-4 w-4 accent-brand" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} /> Tôi hiểu đây là thanh toán mô phỏng và xác nhận thực hiện.</label>
              <div className="flex flex-wrap gap-2"><button className="btn-primary" disabled={!confirm || busy} onClick={() => run(() => api(`/payments/mock-sessions/${open.id}/simulate-success`, { method: 'POST', body: { confirm: true } }))}>Mô phỏng thanh toán thành công</button>
                <button className="btn-ghost" disabled={!confirm || busy} onClick={() => run(() => api(`/payments/mock-sessions/${open.id}/simulate-failure`, { method: 'POST', body: { confirm: true } }))}>Mô phỏng thanh toán thất bại</button></div></div>)}
          {order.status === 'PENDING_PAYMENT' && <button className="text-sm text-danger underline" disabled={busy} onClick={() => run(() => api(`/orders/${order.id}/cancel`, { method: 'POST' }))}>Hủy đơn hàng</button>}
        </div>)}
      {order.status === 'PAID' && <p className="rounded-sm bg-info-soft p-4 text-sm text-info" role="status">Thanh toán mô phỏng thành công. Đơn hàng đã được ghi nhận trong cơ sở dữ liệu; không có tiền thật được chuyển.</p>}
      {['COMPLETED', 'REFUNDED'].includes(order.status) && <div className="card flex flex-wrap items-center justify-between gap-3 p-4"><div><b>Cần trả hàng hoặc hoàn tiền?</b><p className="text-sm text-ink-soft">Chỉ cần nhắn lý do (ví dụ “giao sai màu”), trợ lý tự làm hết các bước còn lại.</p></div><div className="flex flex-wrap gap-2"><Link to={`/assistant?orderId=${order.id}&prompt=${encodeURIComponent('Tôi muốn trả hàng món trong đơn này vì ')}`} className="btn-primary"><Bot size={16} aria-hidden /> Nhờ trợ lý</Link><Link to={`/orders/${order.id}/return`} className="btn-ghost">Tự điền yêu cầu</Link></div></div>}
      {order.status === 'PAID' && (
        <div className="card flex flex-wrap items-center justify-between gap-3 p-5"><div><h2 className="font-semibold">Bạn đã nhận được hàng?</h2><p className="text-sm text-ink-mute">Chỉ bấm khi đã nhận và kiểm tra hàng. Bạn vẫn có thể yêu cầu trả hàng trong thời hạn đổi trả.</p></div>
          <button className="btn-primary" disabled={busy} onClick={() => { if (window.confirm('Xác nhận bạn đã nhận được hàng?')) run(() => api(`/orders/${order.id}/receive`, { method: 'POST' })); }}><PackageCheck size={16} aria-hidden /> Đã nhận được hàng</button></div>)}
      {order.status === 'COMPLETED' && <p className="rounded-xl bg-trust-soft p-4 text-sm text-trust-dark" role="status">Bạn đã xác nhận nhận hàng. Nếu sản phẩm có vấn đề, hãy gửi yêu cầu trả hàng bên dưới.</p>}
      <OrderReturns order={order} onChanged={o.reload} />
      {paymentSessions.length > 0 && <div className="card p-5"><h2 className="mb-2 font-semibold">Lịch sử thanh toán</h2><ul className="space-y-1 text-sm">{paymentSessions.map((s: any) => <li key={s.id} className="flex justify-between"><span>{dateTimeVi(s.finalizedAt)} · {s.providerRef}</span><b>{s.status === 'SUCCEEDED' ? 'Thành công' : s.status === 'FAILED' ? 'Thất bại' : 'Đang chờ'}</b></li>)}</ul></div>}
    </div>
  );
}

export function Budget() {
  const { user, setUser } = useApp(); const cart = useAsync(() => api('/cart'), []);
  const [amount, setAmount] = useState(String(user?.budget?.monthlyVnd || '')); const [notes, setNotes] = useState(user?.budget?.notes || ''); const [msg, setMsg] = useState<string | null>(null);
  const budget = Number(amount) || 0; const total = cart.data?.totalVnd || 0; const pct = budget ? Math.min(100, (total / budget) * 100) : 0;
  const save = async (e: FormEvent) => { e.preventDefault(); const r = await api('/auth/me', { method: 'PATCH', body: { budget: { monthlyVnd: budget, notes } } }); setUser(r.user); setMsg('Đã lưu ngân sách.'); };
  const prompts = [`Tôi có ${vnd(budget || 2000000)} cho tai nghe và chuột. Đừng để vượt ngân sách.`, 'Tôi có 3 triệu, chọn giúp một bàn phím và một con chuột, không vượt ngân sách.'];
  return (
    <div className="mx-auto max-w-3xl space-y-6"><PageTitle sub="Đặt ngân sách để trợ lý chọn phương án không vượt mức. Mọi phép tính do máy chủ thực hiện.">Ngân sách</PageTitle>
      <form onSubmit={save} className="card space-y-4 p-5"><div><label className="label" htmlFor="b">Ngân sách (VND)</label><input id="b" className="input" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ''))} placeholder="ví dụ 3000000" /></div>
        <div><label className="label" htmlFor="n">Ghi chú</label><input id="n" className="input" maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Mục đích chi tiêu" /></div>
        <button className="btn-primary">Lưu ngân sách</button>{msg && <span className="ml-3 text-sm text-trust" role="status">{msg}</span>}</form>
      <div className="card space-y-3 p-5"><h2 className="font-semibold">Giỏ hàng so với ngân sách</h2>
        {cart.loading ? <Spinner /> : <><div className="flex justify-between text-sm"><span>Giỏ hàng (gồm ship): <b>{vnd(total)}</b></span><span>Ngân sách: <b>{budget ? vnd(budget) : 'chưa đặt'}</b></span></div>
          <div className="h-3 rounded-full bg-cream" role="img" aria-label={`Đã dùng ${Math.round(pct)}% ngân sách`}><div className={`h-3 rounded-full ${total > budget && budget ? 'bg-danger' : 'bg-trust'}`} style={{ width: `${pct}%` }} /></div>
          {budget > 0 && total > budget && <p className="text-sm text-danger" role="alert">Giỏ hàng vượt ngân sách {vnd(total - budget)}.</p>}
          {budget > 0 && total <= budget && <p className="text-sm text-ink-soft">Còn lại {vnd(budget - total)}.</p>}</>}
      </div>
      <div className="card p-5"><h2 className="mb-2 font-semibold">Hỏi trợ lý ngân sách</h2><ul className="space-y-2">{prompts.map((p) => <li key={p}><Link className="text-sm text-brand underline" to={`/assistant?prompt=${encodeURIComponent(p)}`}>{p}</Link></li>)}</ul></div>
    </div>
  );
}
