import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { BadgeCheck, Bot, Minus, Plus, ShieldAlert, ShoppingCart, Store, Truck, Undo2 } from 'lucide-react';
import { api } from '../lib/api';
import { useAsync } from '../lib/useAsync';
import { useApp } from '../lib/store';
import { dateVi, pct, specLabel, specValue, vnd } from '../lib/format';
import { DemoBadge, Empty, ErrorBox, Price, RiskBadge, Spinner, Stars, VerifyBadge, fmtSold } from '../components/ui';
import { askTutin } from '../tutin/tutin';

const Row = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="flex gap-4 py-2 text-sm"><dt className="w-28 shrink-0 text-ink-mute">{label}</dt><dd className="flex-1">{children}</dd></div>
);

export default function Item() {
  const { id } = useParams(); const nav = useNavigate(); const { user, refreshCart } = useApp();
  const d = useAsync(() => api(`/listings/${id}`), [id]);
  const [qty, setQty] = useState(1);
  const [opts, setOpts] = useState<Record<string, string>>({});
  const [star, setStar] = useState(''); const [sort, setSort] = useState('recent'); const [page, setPage] = useState(1);
  const rv = useAsync(() => api(`/listings/${id}/reviews`, { query: { rating: star, sort, page, limit: 6 } }), [id, star, sort, page]);
  const [risk, setRisk] = useState<any>(null); const [busy, setBusy] = useState<string | null>(null); const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  if (d.loading) return <Spinner />;
  if (d.error) return <ErrorBox error={d.error} onRetry={d.reload} />;
  const { listing: l, product: p, seller: s, otherShops } = d.data;
  const add = async (buyNow = false) => {
    if (!user) return nav('/login', { state: { from: `/item/${id}` } });
    const need = (p.optionGroups || []).filter((g: any) => !opts[g.name]).map((g: any) => g.name.toLowerCase());
    if (need.length) { setMsg({ ok: false, text: `Chọn ${need.join(', ')} trước khi thêm vào giỏ.` }); return; }
    setBusy(buyNow ? 'buy' : 'add'); setMsg(null);
    try { await api('/cart/items', { method: 'POST', body: { listingId: l.id, quantity: qty, variant: Object.entries(opts).map(([name, value]) => ({ name, value })) } }); await refreshCart(); if (buyNow) nav('/cart'); else setMsg({ ok: true, text: 'Đã thêm vào giỏ hàng.' }); }
    catch (e: any) { setMsg({ ok: false, text: e.message }); } finally { setBusy(null); }
  };
  const check = async () => { setBusy('risk'); try { setRisk(await api('/risk/analyze', { method: 'POST', body: { targetType: 'LISTING', targetId: l.id } })); } catch (e: any) { setMsg({ ok: false, text: e.message }); } finally { setBusy(null); } };
  const specs = Object.entries(p.specifications || {});
  const soldOut = l.stockQuantity < 1 || l.status !== 'ACTIVE';
  return (
    <div className="space-y-3">
      <nav className="text-sm text-ink-mute" aria-label="Breadcrumb"><Link to="/" className="hover:text-brand">TrustMart</Link> › {p.category && <Link to={`/products?category=${p.category.slug}`} className="hover:text-brand">{p.category.name}</Link>} › <span className="text-ink">{p.name}</span></nav>

      <section className="grid gap-6 rounded-sm bg-white p-4 shadow-sm md:grid-cols-[minmax(0,440px)_1fr]">
        <div>
          <img src={p.imageUrl} alt={p.name} className="aspect-square w-full rounded-sm border border-line object-cover" onError={(e) => { (e.target as HTMLImageElement).src = `/api/v1/img/${p.sku}.svg`; }} />
          {p.imageCredit && <p className="mt-1 text-[11px] text-ink-mute">{p.imageCredit}{p.imageSource && <> · <a className="underline" href={p.imageSource} target="_blank" rel="noreferrer noopener">nguồn</a></>}</p>}
        </div>
        <div>
          <h1 className="text-xl font-medium leading-snug"><DemoBadge className="mr-2 align-middle" />{p.name}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm">
            <span className="flex items-center gap-1 border-b border-brand text-brand"><b>{l.avgRating ? l.avgRating.toFixed(1) : '—'}</b> <Stars value={l.avgRating} /></span>
            <span><b className="border-b border-ink">{l.reviewCount}</b> <span className="text-ink-mute">Đánh giá</span></span>
            <span><b>{fmtSold(l.soldCount)}</b> <span className="text-ink-mute">Đã bán</span></span>
          </div>
          <div className="mt-3 rounded-sm bg-cream px-4 py-3"><Price price={l.priceVnd} original={l.originalPriceVnd} size="lg" /></div>
          <dl className="mt-2 divide-y divide-line/60">
            <Row label="Người bán"><Link to={`/sellers/${s.id}`} className="font-medium hover:text-brand">{s.displayName}</Link> <VerifyBadge status={s.verificationStatus} /></Row>
            <Row label="Vận chuyển"><span className="inline-flex items-center gap-1"><Truck size={15} className="text-brand" aria-hidden /> {l.shippingFeeVnd ? `Phí ${vnd(l.shippingFeeVnd)}` : 'Miễn phí vận chuyển'}</span></Row>
            <Row label="Đổi trả"><span className="inline-flex items-center gap-1"><Undo2 size={15} aria-hidden /> {l.returnPolicy}</span></Row>
            {p.warrantyMonths > 0 && <Row label="Bảo hành">{p.warrantyMonths} tháng</Row>}
            {(p.optionGroups || []).map((g: any) => (
              <Row key={g.name} label={g.name}>
                <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={g.name}>{g.values.map((v: string) => (
                  <button key={v} type="button" role="radio" aria-checked={opts[g.name] === v} onClick={() => setOpts((o) => ({ ...o, [g.name]: v }))}
                    className={`rounded-lg border px-2.5 py-1 text-sm transition ${opts[g.name] === v ? 'border-brand bg-brand-soft font-semibold text-brand' : 'border-line hover:border-brand/50'}`}>{v}</button>))}
                </div>
                {/size|cỡ|kích/i.test(g.name) && <button type="button" className="mt-1.5 text-xs font-semibold text-brand underline underline-offset-2" onClick={() => askTutin('Mình nên lấy size nào?')}>TuTin chọn size giúp theo số đo của bạn</button>}
              </Row>))}
            <Row label="Số lượng">
              <span className="inline-flex items-center"><button className="grid h-8 w-8 place-items-center border border-line hover:bg-cream disabled:opacity-40" aria-label="Giảm" disabled={qty <= 1} onClick={() => setQty(qty - 1)}><Minus size={14} /></button>
                <input className="h-8 w-14 border-y border-line text-center text-sm" aria-label="Số lượng" value={qty} readOnly />
                <button className="grid h-8 w-8 place-items-center border border-line hover:bg-cream disabled:opacity-40" aria-label="Tăng" disabled={qty >= Math.min(20, l.stockQuantity)} onClick={() => setQty(qty + 1)}><Plus size={14} /></button></span>
              <span className="ml-3 text-ink-mute">{soldOut ? 'Hết hàng' : `${l.stockQuantity} sản phẩm có sẵn`}</span>
            </Row>
          </dl>
          {msg && <p className={`mt-2 rounded-sm p-2 text-sm ${msg.ok ? 'bg-trust-soft text-trust-dark' : 'bg-danger-soft text-danger'}`} role={msg.ok ? 'status' : 'alert'}>{msg.text} {msg.ok && <Link className="font-semibold underline" to="/cart">Xem giỏ hàng</Link>}</p>}
          <div className="mt-4 flex flex-wrap gap-2">
            <button className="btn-outline !px-6" disabled={soldOut || busy === 'add'} onClick={() => add(false)}><ShoppingCart size={16} aria-hidden /> Thêm vào giỏ hàng</button>
            <button className="btn-primary !px-10" disabled={soldOut || busy === 'buy'} onClick={() => add(true)}>Mua ngay</button>
          </div>
          <div className="mt-3 flex flex-wrap gap-2 text-sm">
            <button className="btn-ghost !py-1.5" onClick={check} disabled={busy === 'risk'}><ShieldAlert size={15} aria-hidden /> {busy === 'risk' ? 'Đang phân tích…' : 'Kiểm tra rủi ro shop này'}</button>
            <Link className="btn-ghost !py-1.5" to={`/assistant?listingId=${l.id}&productId=${p.id}&prompt=${encodeURIComponent('Shop này có đáng tin không? So với các shop khác bán cùng sản phẩm thì sao?')}`}><Bot size={15} aria-hidden /> Hỏi AI</Link>
            <Link className="btn-ghost !py-1.5" to={`/assistant?listingId=${l.id}&productId=${p.id}&prompt=${encodeURIComponent('Cách dùng sản phẩm này cụ thể như thế nào?')}`}><Bot size={15} aria-hidden /> Hỏi cách dùng</Link>
          </div>
          {risk && (
            <div className="mt-3 rounded-sm border border-line bg-cream p-3" role="region" aria-label="Kết quả kiểm tra rủi ro">
              <div className="flex flex-wrap items-center justify-between gap-2"><RiskBadge band={risk.band} score={risk.score} /><Link className="text-sm font-semibold text-brand underline" to={`/reports/${risk.id}`}>Xem báo cáo đầy đủ & bằng chứng</Link></div>
              <ul className="mt-2 list-disc pl-5 text-sm text-ink-soft">{risk.signals.slice(0, 3).map((x: any) => <li key={x.type}><b>{x.title}:</b> {x.detail}</li>)}{!risk.signals.length && <li>Không thấy tín hiệu đáng ngờ trong dữ liệu hiện có (không phải bảo đảm an toàn).</li>}</ul>
            </div>
          )}
        </div>
      </section>

      <section className="flex flex-wrap items-center gap-6 rounded-sm bg-white p-4 shadow-sm" aria-label="Thông tin shop">
        <div className="flex items-center gap-3"><span className="grid h-16 w-16 place-items-center rounded-full bg-brand text-2xl font-bold text-white" aria-hidden>{s.displayName.charAt(0)}</span>
          <div><p className="flex flex-wrap items-center gap-2 font-medium">{s.displayName} <VerifyBadge status={s.verificationStatus} /></p><p className="text-xs text-ink-mute">{s.code} · tham gia {dateVi(s.joinedAt)}</p>
            <Link to={`/sellers/${s.id}`} className="btn-outline mt-2 !py-1 text-xs"><Store size={13} aria-hidden /> Xem shop</Link></div></div>
        <dl className="grid flex-1 grid-cols-2 gap-x-8 gap-y-2 text-sm sm:grid-cols-4">
          <div><dt className="text-ink-mute">Đánh giá shop</dt><dd className="font-medium text-brand">{s.avgRating ? `${s.avgRating}/5` : '—'} <span className="text-xs text-ink-mute">({s.reviewCount})</span></dd></div>
          <div><dt className="text-ink-mute">Tỷ lệ phản hồi</dt><dd className="font-medium text-brand">{pct(s.responseRate)}</dd></div>
          <div><dt className="text-ink-mute">Đơn hoàn tất</dt><dd className="font-medium text-brand">{s.completedOrderCount.toLocaleString('vi-VN')}</dd></div>
          <div><dt className="text-ink-mute">Tỷ lệ hủy đơn</dt><dd className="font-medium text-brand">{pct(s.cancelRate)}</dd></div>
        </dl>
      </section>

      {otherShops.length > 0 && (
        <section className="overflow-hidden rounded-2xl bg-white shadow-sm" aria-labelledby="others">
          <h2 id="others" className="border-b border-line px-5 py-4 text-lg font-bold text-ink">Các shop khác cũng bán sản phẩm này ({otherShops.length})</h2>
          <ul className="divide-y divide-line">{otherShops.map((o: any) => (
            <li key={o.id}><Link to={`/item/${o.id}`} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-cream">
              <div className="min-w-[180px]"><p className="font-medium">{o.seller.name}</p><VerifyBadge status={o.seller.verificationStatus} /></div>
              <div className="text-sm text-ink-soft"><Stars value={o.avgRating} count={o.reviewCount} /></div>
              <div className="text-sm text-ink-soft">Đã bán {fmtSold(o.soldCount)}</div>
              <div className="text-sm text-ink-soft">Ship {o.shippingFeeVnd ? vnd(o.shippingFeeVnd) : 'miễn phí'}</div>
              <b className="text-price">{vnd(o.priceVnd)}</b>
            </Link></li>))}</ul>
        </section>
      )}

      <section className="rounded-sm bg-white p-4 shadow-sm" aria-labelledby="spec">
        <h2 id="spec" className="mb-3 text-lg font-bold text-ink">Chi tiết sản phẩm</h2>
        <dl className="grid grid-cols-1 gap-x-8 text-sm sm:grid-cols-2">{specs.map(([k, v]) => <div key={k} className="flex gap-4 border-b border-line/60 py-1.5"><dt className="w-40 shrink-0 text-ink-mute">{specLabel(k)}</dt><dd>{specValue(v)}</dd></div>)}</dl>
        {p.unverifiedSpecs?.length > 0 && <p className="mt-2 text-xs text-ink-mute">Thông số là dữ liệu mô phỏng, chưa xác minh với nhà sản xuất.</p>}
        <p className="mt-4 whitespace-pre-line text-sm leading-relaxed">{p.description}</p>
        <p className="mt-2 text-xs text-ink-mute">Nguồn dữ liệu: {p.dataSource}.</p>
      </section>

      <section className="rounded-sm bg-white p-4 shadow-sm" aria-labelledby="reviews">
        <h2 id="reviews" className="mb-3 text-lg font-bold text-ink">Đánh giá của shop này</h2>
        <p className="mb-3 text-xs text-ink-mute">Đánh giá mô phỏng (dữ liệu demo), không phải ý kiến khách hàng thật; nhãn “mua hàng xác thực” cũng là mô phỏng.</p>
        <div className="mb-4 flex flex-wrap items-center gap-6 rounded-sm border border-brand/30 bg-brand-soft p-4">
          <div className="text-center"><p className="text-3xl font-medium text-brand">{l.avgRating ? l.avgRating.toFixed(1) : '—'}<span className="text-base"> / 5</span></p><Stars value={l.avgRating} /></div>
          <div className="flex flex-wrap gap-2 text-sm" role="group" aria-label="Lọc theo sao">
            <button className={`rounded-sm border px-3 py-1 ${star === '' ? 'border-brand bg-white text-brand' : 'border-line bg-white'}`} onClick={() => { setStar(''); setPage(1); }}>Tất cả ({l.reviewCount})</button>
            {[5, 4, 3, 2, 1].map((k) => <button key={k} className={`rounded-sm border px-3 py-1 ${star === String(k) ? 'border-brand bg-white text-brand' : 'border-line bg-white'}`} onClick={() => { setStar(String(k)); setPage(1); }}>{k} sao ({l.ratingDist[k]})</button>)}
          </div>
          <select className="input !w-auto" aria-label="Sắp xếp đánh giá" value={sort} onChange={(e) => { setSort(e.target.value); setPage(1); }}><option value="recent">Mới nhất</option><option value="helpful">Hữu ích nhất</option><option value="low">Thấp nhất</option><option value="high">Cao nhất</option></select>
        </div>
        {rv.loading ? <Spinner /> : rv.error ? <ErrorBox error={rv.error} onRetry={rv.reload} /> : rv.data?.items.length ? (
          <>
            <ul className="divide-y divide-line">{rv.data.items.map((r: any) => (
              <li key={r.id} className="flex gap-3 py-3"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-cream text-sm font-semibold text-ink-soft" aria-hidden>{r.authorAlias?.charAt(0)}</span>
                <div className="min-w-0 flex-1"><p className="text-sm font-medium">{r.authorAlias} {r.verifiedPurchase && <span className="ml-1 inline-flex items-center gap-0.5 text-xs font-normal text-trust"><BadgeCheck size={12} aria-hidden /> Đã mua (mô phỏng)</span>}</p>
                  <Stars value={r.rating} /><p className="text-xs text-ink-mute">{dateVi(r.reviewDate)} · {r.code}</p><p className="mt-1 text-sm">{r.text}</p><p className="mt-1 text-xs text-ink-mute">{r.helpfulCount} lượt hữu ích</p></div></li>))}</ul>
            {rv.data.total > 6 && <div className="mt-3 flex items-center justify-center gap-3"><button className="btn-ghost" disabled={page <= 1} onClick={() => setPage(page - 1)}>←</button><span className="text-sm">{page}/{Math.ceil(rv.data.total / 6)}</span><button className="btn-ghost" disabled={page * 6 >= rv.data.total} onClick={() => setPage(page + 1)}>→</button></div>}
          </>
        ) : <Empty title="Chưa có đánh giá phù hợp">Shop này chưa có đánh giá ở mức sao đã chọn — hệ thống sẽ không suy diễn thay.</Empty>}
      </section>
    </div>
  );
}
