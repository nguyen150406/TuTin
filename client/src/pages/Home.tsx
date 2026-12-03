import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Baby, BadgeCheck, Bike, Bot, ChevronRight, CookingPot, Dumbbell, Flame, Gift, Headphones, HeartPulse, Keyboard, Lamp, PawPrint, Pencil, PiggyBank, Plug, Receipt, RotateCcw, Scale, ShieldCheck, Shirt, Smartphone, Sparkles, Star, TrendingUp, Truck, Wallet, type LucideIcon } from 'lucide-react';
import { api } from '../lib/api';
import { useAsync } from '../lib/useAsync';
import { ErrorBox, ProductCard, Spinner } from '../components/ui';

// One icon set (lucide) on soft gradient tiles — consistent, crisp at any size
const CAT_ICON: Record<string, [LucideIcon, string]> = {
  'phones-tablets': [Smartphone, 'from-[#4f8cff] to-[#2563eb]'], audio: [Headphones, 'from-[#a78bfa] to-[#7c3aed]'], 'home-appliances': [Plug, 'from-[#38bdf8] to-[#0284c7]'],
  'home-kitchen': [CookingPot, 'from-[#fb923c] to-[#ea580c]'], beauty: [Sparkles, 'from-[#f472b6] to-[#db2777]'], fashion: [Shirt, 'from-[#2dd4bf] to-[#0d9488]'],
  pets: [PawPrint, 'from-[#fbbf24] to-[#d97706]'], computing: [Keyboard, 'from-[#94a3b8] to-[#475569]'],
  // danh mục thêm cùng hàng Chợ Mẫu (trợ lý TuTin)
  'sports-outdoor': [Dumbbell, 'from-[#4ade80] to-[#16a34a]'], 'mom-baby': [Baby, 'from-[#fda4af] to-[#e11d48]'], 'home-living': [Lamp, 'from-[#fcd34d] to-[#b45309]'],
  stationery: [Pencil, 'from-[#93c5fd] to-[#2563eb]'], health: [HeartPulse, 'from-[#fb7185] to-[#be123c]'], 'snacks-gifts': [Gift, 'from-[#f9a8d4] to-[#c026d3]'], 'auto-moto': [Bike, 'from-[#a3a3a3] to-[#404040]'],
};
const QUICK: [LucideIcon, string, string, string][] = [
  [Flame, 'Giá sốc', '/products?sort=discount', 'from-[#ff7a59] to-[#f43f5e]'], [BadgeCheck, 'Shop xác minh', '/products?verifiedOnly=true&sort=sold', 'from-[#38bdf8] to-[#0369a1]'],
  [TrendingUp, 'Bán chạy', '/products?sort=sold', 'from-[#34d399] to-[#059669]'], [Star, 'Đánh giá cao', '/products?sort=rating', 'from-[#fbbf24] to-[#ea580c]'],
  [Bot, 'Trợ lý AI', '/assistant', 'from-[#a78bfa] to-[#6d28d9]'], [PiggyBank, 'Ngân sách', '/budget', 'from-[#f472b6] to-[#be185d]'],
  [Receipt, 'Đơn mua', '/orders', 'from-[#60a5fa] to-[#1d4ed8]'], [RotateCcw, 'Trả hàng', '/returns', 'from-[#2dd4bf] to-[#0f766e]'],
];
const SAMPLE = ['Tai nghe Bluetooth dưới 1 triệu dùng được với iPhone', 'Shop mới mở giá rẻ hơn 45%, tôi nên kiểm tra gì?', 'Có 3 triệu, chọn bàn phím và chuột không vượt ngân sách'];

function Section({ title, icon, to, children }: { title: string; icon?: React.ReactNode; to?: string; children: React.ReactNode }) {
  return (
    <section className="card overflow-hidden" aria-label={title}>
      <div className="flex items-center justify-between px-5 pb-1 pt-4">
        <h2 className="flex items-center gap-2 text-lg font-bold text-ink">{icon}{title}</h2>
        {to && <Link to={to} className="flex items-center rounded-full px-3 py-1 text-sm font-medium text-brand hover:bg-brand-soft">Xem tất cả <ChevronRight size={16} aria-hidden /></Link>}
      </div>
      <div className="p-4 pt-3">{children}</div>
    </section>
  );
}

const Grid = ({ items }: { items: any[] }) => <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">{items.map((p) => <ProductCard key={p.id} p={p} />)}</div>;

export default function Home() {
  const cats = useAsync(() => api('/categories'), []);
  const flash = useAsync(() => api('/listings', { query: { sort: 'discount', limit: 6 } }), []);
  const best = useAsync(() => api('/listings', { query: { sort: 'sold', limit: 6 } }), []);
  const [page, setPage] = useState(1);
  const [more, setMore] = useState<any[]>([]);
  const feed = useAsync(async () => { const r = await api('/listings', { query: { sort: 'reviews', page, limit: 18 } }); setMore((m) => (page === 1 ? r.items : [...m, ...r.items])); return r; }, [page]);
  return (
    <div className="space-y-5">
      <div className="grid gap-3 md:grid-cols-[2fr_1fr]">
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#123a6b] via-[#005A9C] to-[#3fb2e0] p-6 text-white shadow-lift md:p-9">
          <div className="absolute -right-16 -top-16 h-64 w-64 rounded-full bg-white/10" aria-hidden />
          <div className="absolute -bottom-20 right-24 h-48 w-48 rounded-full bg-aqua/20 blur-2xl" aria-hidden />
          <p className="relative inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold backdrop-blur"><ShieldCheck size={13} aria-hidden /> Mua sắm có kiểm chứng</p>
          <h1 className="relative mt-4 max-w-lg text-3xl font-extrabold leading-tight tracking-tight !text-white md:text-[40px]">Mỗi shop một giá,<br />mỗi giá một bằng chứng.</h1>
          <p className="relative mt-3 max-w-md text-sm text-white/85">So sánh cùng một sản phẩm giữa nhiều người bán, xem chỉ số rủi ro kèm bằng chứng trước khi bấm đặt hàng.</p>
          <div className="relative mt-5 flex flex-wrap gap-2">{SAMPLE.map((s) => <Link key={s} to={`/assistant?prompt=${encodeURIComponent(s)}`} className="rounded-full bg-white/15 px-3 py-1.5 text-xs text-white ring-1 ring-white/25 backdrop-blur transition hover:bg-white hover:text-brand">{s}</Link>)}</div>
          <Link to="/assistant" className="relative mt-6 inline-flex items-center gap-2 rounded-full bg-white px-6 py-3 text-sm font-bold text-brand shadow-sm transition hover:-translate-y-px hover:shadow-md"><Bot size={17} aria-hidden /> Hỏi trợ lý TrustMart</Link>
        </div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-1">
          <Link to="/products?sort=discount" className="group relative flex items-center gap-4 overflow-hidden rounded-3xl bg-gradient-to-br from-[#fff1ec] to-[#ffe2d6] p-5 transition hover:shadow-card"><span className="icon-tile h-14 w-14 bg-gradient-to-br from-[#ff7a59] to-[#f43f5e]"><Flame size={26} aria-hidden /></span><span><b className="block text-[15px] text-[#c2410c]">Giá sốc hôm nay</b><span className="text-xs text-ink-soft">Giảm sâu theo giá niêm yết của từng shop</span></span><ChevronRight size={18} className="ml-auto shrink-0 text-[#c2410c] transition group-hover:translate-x-0.5" aria-hidden /></Link>
          <Link to="/products?verifiedOnly=true&sort=sold" className="group relative flex items-center gap-4 overflow-hidden rounded-3xl bg-gradient-to-br from-[#eaf6fd] to-[#d6eefb] p-5 transition hover:shadow-card"><span className="icon-tile h-14 w-14 bg-gradient-to-br from-[#38bdf8] to-[#0369a1]"><BadgeCheck size={26} aria-hidden /></span><span><b className="block text-[15px] text-navy">Shop đã xác minh</b><span className="text-xs text-ink-soft">Người bán có huy hiệu xác minh (mô phỏng)</span></span><ChevronRight size={18} className="ml-auto shrink-0 text-navy transition group-hover:translate-x-0.5" aria-hidden /></Link>
        </div>
      </div>

      <nav className="card px-3 py-4" aria-label="Lối tắt">
        <ul className="grid grid-cols-4 gap-y-4 sm:grid-cols-8">{QUICK.map(([Icon, t, to, g]) => <li key={t}><Link to={to} className="group flex flex-col items-center gap-2 text-center text-xs font-medium text-ink-soft hover:text-brand"><span className={`icon-tile h-12 w-12 bg-gradient-to-br ${g} transition group-hover:-translate-y-0.5 group-hover:shadow-md`}><Icon size={22} strokeWidth={2.2} aria-hidden /></span>{t}</Link></li>)}</ul>
      </nav>

      <ul className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
        {[[Scale, 'So sánh giữa các shop'], [ShieldCheck, 'Chỉ số rủi ro có bằng chứng'], [Wallet, 'Ngân sách tính bởi máy chủ'], [Truck, 'Thanh toán mô phỏng an toàn']].map(([Icon, t]: any) => <li key={t} className="flex items-center gap-3 rounded-2xl bg-white px-4 py-3 font-medium shadow-sm"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand"><Icon size={18} aria-hidden /></span> {t}</li>)}
      </ul>

      <Section title="Danh mục">
        {cats.loading ? <Spinner /> : cats.error ? <ErrorBox error={cats.error} onRetry={cats.reload} /> : (
          <div className="grid grid-cols-4 gap-2 md:grid-cols-8">{cats.data?.items.map((c: any) => { const [Icon, g] = CAT_ICON[c.slug] || [Sparkles, 'from-[#94a3b8] to-[#475569]']; return (
            <Link key={c.slug} to={`/products?category=${c.slug}`} className="group flex flex-col items-center gap-2.5 rounded-2xl p-3 text-center text-xs font-medium transition hover:bg-cream"><span className={`icon-tile h-14 w-14 bg-gradient-to-br ${g} transition group-hover:-translate-y-0.5 group-hover:shadow-md`} aria-hidden><Icon size={26} strokeWidth={2} /></span><span className="line-clamp-2 text-ink-soft group-hover:text-ink">{c.name}</span></Link>); })}</div>)}
      </Section>

      <Section title="Giá sốc hôm nay" icon={<span className="icon-tile h-8 w-8 rounded-xl bg-gradient-to-br from-[#ff7a59] to-[#f43f5e]"><Flame size={17} aria-hidden /></span>} to="/products?sort=discount">{flash.loading ? <Spinner /> : <Grid items={flash.data?.items || []} />}</Section>
      <Section title="Bán chạy nhất" icon={<span className="icon-tile h-8 w-8 rounded-xl bg-gradient-to-br from-[#34d399] to-[#059669]"><TrendingUp size={17} aria-hidden /></span>} to="/products?sort=sold">{best.loading ? <Spinner /> : <Grid items={best.data?.items || []} />}</Section>

      <section aria-label="Gợi ý hôm nay">
        <div className="mb-3 flex items-center gap-3"><span className="h-px flex-1 bg-line" aria-hidden /><h2 className="flex items-center gap-2 rounded-full bg-white px-5 py-2 text-base font-bold text-brand shadow-sm"><Sparkles size={17} aria-hidden /> Gợi ý hôm nay</h2><span className="h-px flex-1 bg-line" aria-hidden /></div>
        <div>{feed.error ? <ErrorBox error={feed.error} onRetry={feed.reload} /> : <Grid items={more} />}</div>
        {feed.loading && <Spinner />}
        {!feed.loading && feed.data && more.length < feed.data.total && <div className="py-4 text-center"><button className="btn-outline px-12" onClick={() => setPage((x) => x + 1)}>Xem thêm</button></div>}
      </section>
    </div>
  );
}
