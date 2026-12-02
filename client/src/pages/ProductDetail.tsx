import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Bot, BadgeCheck, ShieldAlert, ShoppingCart, Truck, Undo2 } from 'lucide-react';
import { api } from '../lib/api';
import { useAsync } from '../lib/useAsync';
import { useApp } from '../lib/store';
import { dateVi, specLabel, specValue, vnd } from '../lib/format';
import { DemoBadge, Empty, ErrorBox, Price, RiskBadge, Spinner, Stars, VerifyBadge } from '../components/ui';

export default function ProductDetail() {
  const { id } = useParams(); const nav = useNavigate(); const { user, refreshCart } = useApp();
  const p = useAsync(() => api(`/products/${id}`), [id]);
  const [sort, setSort] = useState('recent'); const [rating, setRating] = useState(''); const [page, setPage] = useState(1);
  const rv = useAsync(() => api(`/products/${id}/reviews`, { query: { sort, rating, page, limit: 6 } }), [id, sort, rating, page]);
  const [risk, setRisk] = useState<Record<string, any>>({}); const [busy, setBusy] = useState<string | null>(null); const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  if (p.loading) return <Spinner />;
  if (p.error) return <ErrorBox error={p.error} onRetry={p.reload} />;
  const d = p.data;
  const add = async (listingId: string) => {
    if (!user) return nav('/login', { state: { from: `/products/${id}` } });
    setBusy(listingId); setMsg(null);
    try { await api('/cart/items', { method: 'POST', body: { listingId, quantity: 1 } }); await refreshCart(); setMsg({ ok: true, text: 'Đã thêm vào giỏ hàng.' }); } catch (e: any) { setMsg({ ok: false, text: e.message }); } finally { setBusy(null); }
  };
  const check = async (listingId: string) => {
    setBusy(`risk-${listingId}`);
    try { const r = await api('/risk/analyze', { method: 'POST', body: { targetType: 'LISTING', targetId: listingId } }); setRisk((x) => ({ ...x, [listingId]: r })); } catch (e: any) { setMsg({ ok: false, text: e.message }); } finally { setBusy(null); }
  };
  const specs = Object.entries(d.specifications || {});
  const unverified = d.unverifiedSpecs?.length > 0;
  return (
    <div className="space-y-10">
      <nav className="text-sm text-ink-mute" aria-label="Breadcrumb"><Link to="/" className="hover:text-brand">Trang chủ</Link> / {d.category && <Link to={`/products?category=${d.category.slug}`} className="hover:text-brand">{d.category.name}</Link>} / <span className="text-ink">{d.name}</span></nav>
      <section className="grid gap-8 md:grid-cols-[minmax(0,420px)_1fr]">
        <div className="card overflow-hidden"><img src={d.imageUrl} alt={`Ảnh minh họa ${d.name}`} className="aspect-square w-full object-cover" /></div>
        <div>
          <DemoBadge />
          <h1 className="mt-3 font-display text-3xl font-bold leading-tight">{d.name}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-3 text-sm"><Stars value={d.avgRating} count={d.reviewCount} /><span className="text-ink-mute">SKU {d.sku}</span><span className="text-ink-mute">Bảo hành {d.warrantyMonths} tháng</span></div>
          {d.listings[0] && <div className="mt-4"><span className="text-xs text-ink-mute">Giá tốt nhất</span><div><Price price={d.listings[0].priceVnd} original={d.listings[0].originalPriceVnd} size="lg" /></div></div>}
          <div className="mt-5 flex flex-wrap gap-2"><Link className="btn-ghost" to={`/assistant?productId=${d.id}&prompt=${encodeURIComponent('Phân tích sản phẩm này và các người bán của nó: có gì cần lưu ý?')}`}><Bot size={16} aria-hidden /> Hỏi AI về sản phẩm này</Link><Link className="btn-ghost" to={`/assistant?productId=${d.id}&prompt=${encodeURIComponent('Cách dùng sản phẩm này cụ thể như thế nào?')}`}><Bot size={16} aria-hidden /> Hỏi cách dùng</Link></div>
          <div className="mt-6"><h2 className="mb-2 font-semibold">Thông số</h2>
            <dl className="grid grid-cols-1 gap-x-6 gap-y-1 text-sm sm:grid-cols-2">{specs.map(([k, v]) => <div key={k} className="flex justify-between gap-3 border-b border-line py-1.5"><dt className="text-ink-soft">{specLabel(k)}</dt><dd className="text-right font-medium">{specValue(v)}</dd></div>)}</dl>
            {unverified && <p className="mt-2 text-xs text-ink-mute">Thông số là dữ liệu mô phỏng, chưa xác minh với nhà sản xuất. Thương hiệu “{d.brand}” là hư cấu.</p>}</div>
        </div>
      </section>

      <section aria-labelledby="offers">
        <h2 id="offers" className="mb-3 font-display text-2xl font-bold">Người bán ({d.listings.length})</h2>
        {msg && <p className={`mb-3 rounded-lg p-3 text-sm ${msg.ok ? 'bg-trust-soft text-trust-dark' : 'bg-danger-soft text-danger'}`} role={msg.ok ? 'status' : 'alert'}>{msg.text} {msg.ok && <Link className="font-semibold underline" to="/cart">Xem giỏ hàng</Link>}</p>}
        <div className="space-y-3">
          {d.listings.map((l: any) => (
            <div key={l.id} className="card p-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="min-w-[200px] flex-1">
                  <Link to={`/sellers/${l.seller.id}`} className="font-semibold hover:text-brand">{l.seller.displayName}</Link>
                  <div className="mt-1 flex flex-wrap items-center gap-2"><VerifyBadge status={l.seller.verificationStatus} /><span className="text-xs text-ink-mute">{l.code}</span></div>
                  <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-soft"><span className="flex items-center gap-1"><Truck size={13} aria-hidden /> Ship {l.shippingFeeVnd ? vnd(l.shippingFeeVnd) : 'miễn phí'}</span><span className="flex items-center gap-1"><Undo2 size={13} aria-hidden /> {l.returnPolicy}</span><span>{l.stockQuantity > 0 ? `Còn ${l.stockQuantity}` : 'Hết hàng'}</span></p>
                </div>
                <div className="text-right"><Price price={l.priceVnd} original={l.originalPriceVnd} />
                  <div className="mt-2 flex flex-wrap justify-end gap-2">
                    <button className="btn-ghost !py-2" onClick={() => check(l.id)} disabled={busy === `risk-${l.id}`}><ShieldAlert size={15} aria-hidden /> {busy === `risk-${l.id}` ? 'Đang phân tích…' : 'Kiểm tra rủi ro'}</button>
                    <button className="btn-primary !py-2" onClick={() => add(l.id)} disabled={l.stockQuantity < 1 || l.status !== 'ACTIVE' || busy === l.id}><ShoppingCart size={15} aria-hidden /> Thêm vào giỏ</button>
                  </div></div>
              </div>
              {risk[l.id] && (
                <div className="mt-4 rounded-lg border border-line bg-paper p-3" role="region" aria-label="Kết quả kiểm tra rủi ro">
                  <div className="flex flex-wrap items-center justify-between gap-2"><RiskBadge band={risk[l.id].band} score={risk[l.id].score} /><Link className="text-sm font-semibold text-brand underline" to={`/reports/${risk[l.id].id}`}>Xem báo cáo đầy đủ & bằng chứng</Link></div>
                  <ul className="mt-2 list-disc pl-5 text-sm text-ink-soft">{risk[l.id].signals.slice(0, 3).map((s: any) => <li key={s.type}><b>{s.title}:</b> {s.detail}</li>)}{!risk[l.id].signals.length && <li>Không thấy tín hiệu đáng ngờ trong dữ liệu hiện có (không phải bảo đảm an toàn).</li>}</ul>
                </div>
              )}
            </div>
          ))}
          {!d.listings.length && <Empty title="Chưa có người bán">Sản phẩm này hiện chưa có niêm yết.</Empty>}
        </div>
      </section>

      <section aria-labelledby="reviews">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3"><div><h2 id="reviews" className="font-display text-2xl font-bold">Đánh giá ({d.reviewCount})</h2><p className="text-sm text-ink-soft">Đánh giá mô phỏng (dữ liệu demo) — không phải ý kiến khách hàng thật; nhãn “mua hàng đã xác thực” cũng là mô phỏng.</p></div>
          <div className="flex gap-2"><select className="input !w-auto" aria-label="Lọc theo sao" value={rating} onChange={(e) => { setRating(e.target.value); setPage(1); }}><option value="">Tất cả sao</option>{[5, 4, 3, 2, 1].map((s) => <option key={s} value={s}>{s} sao</option>)}</select>
            <select className="input !w-auto" aria-label="Sắp xếp đánh giá" value={sort} onChange={(e) => { setSort(e.target.value); setPage(1); }}><option value="recent">Mới nhất</option><option value="helpful">Hữu ích nhất</option><option value="low">Thấp nhất</option><option value="high">Cao nhất</option></select></div></div>
        {rv.loading ? <Spinner /> : rv.error ? <ErrorBox error={rv.error} onRetry={rv.reload} /> : rv.data?.items.length ? (
          <>
            <ul className="space-y-3">{rv.data.items.map((r: any) => (
              <li key={r.id} className="card p-4"><div className="flex flex-wrap items-center gap-3 text-sm"><Stars value={r.rating} /><b>{r.authorAlias}</b>{r.verifiedPurchase && <span className="chip bg-trust-soft text-trust-dark"><BadgeCheck size={12} aria-hidden /> Mua hàng xác thực (mô phỏng)</span>}<span className="text-ink-mute">{dateVi(r.reviewDate)}</span><span className="text-xs text-ink-mute">{r.code}</span></div>
                <p className="mt-2 text-sm">{r.text}</p><p className="mt-1 text-xs text-ink-mute">Người bán: {r.sellerName} · {r.helpfulCount} lượt hữu ích</p></li>))}</ul>
            {rv.data.total > 6 && <div className="mt-4 flex items-center justify-center gap-3"><button className="btn-ghost" disabled={page <= 1} onClick={() => setPage(page - 1)}>← Trước</button><span className="text-sm">Trang {page}/{Math.ceil(rv.data.total / 6)}</span><button className="btn-ghost" disabled={page * 6 >= rv.data.total} onClick={() => setPage(page + 1)}>Sau →</button></div>}
          </>
        ) : <Empty title="Chưa có đánh giá">Sản phẩm này chưa có đánh giá nào — hệ thống sẽ không suy diễn thay.</Empty>}
      </section>
    </div>
  );
}
