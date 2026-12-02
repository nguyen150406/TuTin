import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Filter, ListFilter, Star } from 'lucide-react';
import { api } from '../lib/api';
import { useAsync } from '../lib/useAsync';
import { Empty, ErrorBox, ProductCard, Spinner } from '../components/ui';

const TABS: [string, string][] = [['relevance', 'Liên quan'], ['sold', 'Bán chạy'], ['rating', 'Đánh giá cao'], ['discount', 'Giảm giá sâu']];

export default function Products() {
  const [sp, setSp] = useSearchParams();
  const get = (k: string) => sp.get(k) || '';
  const [min, setMin] = useState(get('minPrice')); const [max, setMax] = useState(get('maxPrice'));
  useEffect(() => { setMin(get('minPrice')); setMax(get('maxPrice')); /* eslint-disable-next-line */ }, [sp]);
  const cats = useAsync(() => api('/categories'), []);
  const page = Number(get('page') || 1);
  const res = useAsync(() => api('/listings', { query: { q: get('q'), category: get('category'), minPrice: get('minPrice'), maxPrice: get('maxPrice'), sort: get('sort') || undefined, verifiedOnly: get('verifiedOnly') || undefined, minRating: get('minRating'), page, limit: 30 } }), [sp.toString()]);
  const set = (k: string, v: string) => { const n = new URLSearchParams(sp); if (v) n.set(k, v); else n.delete(k); n.delete('page'); setSp(n); };
  const total = res.data?.total ?? 0; const sort = get('sort') || 'relevance';
  const tab = (active: boolean) => `rounded-full px-4 py-2 text-sm font-medium transition ${active ? 'bg-brand text-white shadow-sm' : 'bg-cream text-ink-soft hover:bg-brand-soft hover:text-brand'}`;
  return (
    <div className="grid gap-4 lg:grid-cols-[190px_1fr]">
      <aside className="card h-fit space-y-5 p-4 text-sm lg:sticky lg:top-36" aria-label="Bộ lọc tìm kiếm">
        <h2 className="flex items-center gap-2 text-base font-bold"><ListFilter size={16} aria-hidden /> Bộ lọc</h2>
        <div><h3 className="mb-2 font-semibold">Theo danh mục</h3>
          <ul className="space-y-1"><li><button className={`w-full text-left ${!get('category') ? 'font-semibold text-brand' : 'hover:text-brand'}`} onClick={() => set('category', '')}>Tất cả</button></li>
            {cats.data?.items.map((c: any) => <li key={c.slug}><button className={`w-full text-left ${get('category') === c.slug ? 'font-semibold text-brand' : 'hover:text-brand'}`} onClick={() => set('category', c.slug)}>{c.name}</button></li>)}</ul></div>
        <div><h3 className="mb-2 font-semibold">Khoảng giá (₫)</h3>
          <div className="flex items-center gap-1"><input className="input !px-2 !py-1.5" inputMode="numeric" placeholder="₫ TỪ" aria-label="Giá tối thiểu" value={min} onChange={(e) => setMin(e.target.value.replace(/\D/g, ''))} /><span aria-hidden>–</span><input className="input !px-2 !py-1.5" inputMode="numeric" placeholder="₫ ĐẾN" aria-label="Giá tối đa" value={max} onChange={(e) => setMax(e.target.value.replace(/\D/g, ''))} /></div>
          <button className="btn-primary mt-2 w-full !py-2" onClick={() => { const n = new URLSearchParams(sp); min ? n.set('minPrice', min) : n.delete('minPrice'); max ? n.set('maxPrice', max) : n.delete('maxPrice'); n.delete('page'); setSp(n); }}>Áp dụng</button></div>
        <div><h3 className="mb-2 font-semibold">Đánh giá</h3>
          <ul className="space-y-1">{[4, 3].map((r) => <li key={r}><button className={`flex items-center gap-1 ${get('minRating') === String(r) ? 'font-semibold text-brand' : 'hover:text-brand'}`} onClick={() => set('minRating', get('minRating') === String(r) ? '' : String(r))}>{[...Array(r)].map((_, i) => <Star key={i} size={13} className="fill-amber-500 text-amber-500" aria-hidden />)} trở lên</button></li>)}</ul></div>
        <label className="flex cursor-pointer items-center gap-2"><input type="checkbox" className="h-4 w-4 accent-brand" checked={get('verifiedOnly') === 'true'} onChange={(e) => set('verifiedOnly', e.target.checked ? 'true' : '')} /> Shop đã xác minh</label>
        <button className="btn-ghost w-full !py-2" onClick={() => setSp(get('q') ? { q: get('q') } : {})}>Xóa tất cả</button>
      </aside>
      <section aria-live="polite">
        {get('q') && <p className="mb-3 flex items-center gap-2 text-base"><Filter size={16} aria-hidden /> Kết quả tìm kiếm cho “<b className="text-brand">{get('q')}</b>”{res.data?.relaxedMatch && <span className="text-xs text-ink-mute">(kết quả gần đúng)</span>}</p>}
        <div className="card mb-3 flex flex-wrap items-center gap-2 p-3 text-sm">
          <span className="mr-1 text-ink-soft">Sắp xếp theo</span>
          {TABS.map(([k, l]) => <button key={k} className={tab(sort === k)} onClick={() => set('sort', k === 'relevance' ? '' : k)}>{l}</button>)}
          <select className="rounded-full border-0 bg-cream px-4 py-2 text-sm font-medium text-ink-soft" aria-label="Sắp xếp theo giá" value={sort.startsWith('price') ? sort : ''} onChange={(e) => e.target.value && set('sort', e.target.value)}><option value="">Giá</option><option value="price_asc">Giá: Thấp đến Cao</option><option value="price_desc">Giá: Cao đến Thấp</option></select>
          <span className="ml-auto text-ink-soft">{res.loading ? 'Đang tìm…' : `${total} kết quả (mỗi shop một mục)`}</span>
        </div>
        {res.loading ? <Spinner /> : res.error ? <ErrorBox error={res.error} onRetry={res.reload} /> : res.data?.items.length ? (
          <>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5">{res.data.items.map((p: any) => <ProductCard key={p.id} p={p} />)}</div>
            {total > 30 && <div className="mt-6 flex items-center justify-center gap-3"><button className="btn-ghost" disabled={page <= 1} onClick={() => { const n = new URLSearchParams(sp); n.set('page', String(page - 1)); setSp(n); window.scrollTo(0, 0); }}>← Trước</button><span className="text-sm">Trang {page}/{Math.ceil(total / 30)}</span><button className="btn-ghost" disabled={page * 30 >= total} onClick={() => { const n = new URLSearchParams(sp); n.set('page', String(page + 1)); setSp(n); window.scrollTo(0, 0); }}>Sau →</button></div>}
          </>
        ) : <Empty title="Không tìm thấy kết quả nào">Hãy thử bỏ bớt bộ lọc hoặc dùng từ khóa khác. TrustMart sẽ không bịa sản phẩm không có trong danh mục.</Empty>}
      </section>
    </div>
  );
}
