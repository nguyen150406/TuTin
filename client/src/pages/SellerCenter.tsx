import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  AlertTriangle, BadgeCheck, Bot, CheckCircle2, ChevronLeft, ChevronRight, ClipboardList, Cpu, ExternalLink, LayoutDashboard, Loader2, MessageSquarePlus,
  MessageSquareText, Package, RefreshCw, Search, Send, Sparkles, Star, Store, User, X, ImagePlus, Camera, Headset, Scale,
} from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { useAsync } from '../lib/useAsync';
import { dateTimeVi, dateVi, ORDER_STATUS, specLabel, specValue, vnd } from '../lib/format';
import { DemoBadge, ErrorBox, Spinner, TONE, VerifyBadge } from '../components/ui';
import { BarSeries, Delta, RatingBars, Spark, StockBadge, dec, dm, vndShort } from '../components/SellerCharts';
import { SellerChatCard } from '../components/SellerCards';
import { ListingDraftEditor } from '../components/ListingDraft';
import { fileToImage, type Img } from '../lib/image';
import Reconciliation from './Reconciliation';

type Tab = 'overview' | 'products' | 'orders' | 'reviews' | 'reconcile' | 'ai';
const TABS: { key: Tab; label: string; Icon: typeof Store }[] = [
  { key: 'overview', label: 'Tổng quan', Icon: LayoutDashboard }, { key: 'products', label: 'Sản phẩm & tồn kho', Icon: Package },
  { key: 'orders', label: 'Đơn hàng', Icon: ClipboardList }, { key: 'reviews', label: 'Đánh giá', Icon: MessageSquareText }, { key: 'reconcile', label: 'Đối soát', Icon: Scale }, { key: 'ai', label: 'Trợ lý AI', Icon: Bot },
];

export default function SellerCenter() {
  const [sp, setSp] = useSearchParams();
  const tab = (TABS.find((t) => t.key === sp.get('tab'))?.key || 'overview') as Tab;
  const productId = sp.get('product');
  const go = (next: Partial<Record<'tab' | 'product' | 'prompt', string | null>>) => {
    const p = new URLSearchParams(sp);
    Object.entries(next).forEach(([k, v]) => (v == null ? p.delete(k) : p.set(k, v)));
    setSp(p, { replace: false });
  };
  const head = useAsync(() => api('/seller/overview'), []);
  return (
    <div className="space-y-5">
      {head.error ? <ErrorBox error={head.error} onRetry={head.reload} /> : (
        <header className="card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-4 bg-gradient-to-r from-[#123a6b] to-[#0b74c4] p-5 text-white">
            <div className="flex items-center gap-4">
              <span className="grid h-14 w-14 place-items-center rounded-2xl bg-white/15"><Store size={28} aria-hidden /></span>
              <div><p className="text-xs uppercase tracking-wider text-white/80">Kênh người bán</p>
                <h1 className="text-2xl font-extrabold !text-white">{head.data?.seller.displayName || '…'}</h1>
                {head.data && <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-white/85">{head.data.seller.code} · Tham gia {dateVi(head.data.seller.joinedAt)} · Phản hồi {Math.round(head.data.seller.responseRate * 100)}% {head.data.seller.verificationStatus === 'VERIFIED' && <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2 py-0.5"><BadgeCheck size={12} aria-hidden /> Đã xác minh</span>}</p>}</div>
            </div>
            <div className="flex flex-wrap gap-2"><DemoBadge className="!bg-white/90" /></div>
          </div>
          <nav className="flex gap-1 overflow-x-auto px-3" aria-label="Các mục quản lý">
            {TABS.map(({ key, label, Icon }) => (
              <button key={key} type="button" onClick={() => go({ tab: key === 'overview' ? null : key, product: null })} aria-current={tab === key ? 'page' : undefined}
                className={`flex items-center gap-2 whitespace-nowrap border-b-2 px-3 py-3 text-sm font-semibold transition ${tab === key ? 'border-brand text-brand' : 'border-transparent text-ink-soft hover:text-ink'}`}>
                <Icon size={16} aria-hidden /> {label}{key === 'ai' && <span className="rounded-full bg-gradient-to-r from-[#0b74c4] to-[#7a4fa3] px-1.5 text-[10px] text-white">AI</span>}
              </button>))}
          </nav>
        </header>
      )}
      {tab === 'overview' && <Overview data={head.data} loading={head.loading} openProduct={(id) => go({ product: id })} ask={(q) => go({ tab: 'ai', prompt: q })} />}
      {tab === 'products' && <Products openProduct={(id) => go({ product: id })} />}
      {tab === 'orders' && <Orders />}
      {tab === 'reviews' && <Reviews />}
      {tab === 'reconcile' && <Reconciliation ask={(q) => go({ tab: 'ai', prompt: q })} />}
      {tab === 'ai' && <SellerAssistant initialPrompt={sp.get('prompt')} clearPrompt={() => go({ prompt: null })} openProduct={(id) => go({ product: id })} />}
      {productId && <ProductDrawer id={productId} onClose={() => go({ product: null })} onAsk={(q) => go({ tab: 'ai', product: null, prompt: q })} />}
    </div>
  );
}

function Kpi({ label, value, sub, icon }: { label: string; value: ReactNode; sub?: ReactNode; icon?: ReactNode }) {
  return <div className="card p-4"><p className="flex items-center gap-1.5 text-xs text-ink-mute">{icon}{label}</p><p className="mt-1 text-2xl font-extrabold tabular-nums tracking-tight">{value}</p>{sub && <div className="mt-0.5">{sub}</div>}</div>;
}

// ---------------------------------------------------------------- overview
function Overview({ data, loading, openProduct, ask }: { data: any; loading: boolean; openProduct: (id: string) => void; ask: (q: string) => void }) {
  const [metric, setMetric] = useState<'revenueVnd' | 'orders' | 'units'>('revenueVnd');
  const [q, setQ] = useState('');
  if (loading || !data) return <Spinner />;
  const { overview: o, inventory: inv, topProducts } = data;
  const c = o.current;
  return (
    <div className="space-y-5">
      <form onSubmit={(e) => { e.preventDefault(); if (q.trim()) ask(q.trim()); }} className="card flex flex-wrap items-center gap-3 border border-brand/20 bg-gradient-to-r from-brand-soft to-white p-4">
        <span className="grid h-10 w-10 place-items-center rounded-xl bg-brand text-white"><Sparkles size={20} aria-hidden /></span>
        <div className="min-w-[220px] flex-1"><label htmlFor="quick-ask" className="text-sm font-bold">Hỏi Trợ lý AI người bán</label>
          <input id="quick-ask" className="input mt-1" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ví dụ: Những sản phẩm nào sắp hết hàng và cần nhập bao nhiêu để bán tiếp 1 tháng?" /></div>
        <button className="btn-primary self-end"><Send size={16} aria-hidden /> Hỏi</button>
      </form>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
        <Kpi label={`Doanh thu ${o.periodDays} ngày`} value={vndShort(c.revenueVnd)} sub={<Delta pct={o.change.revenuePct} />} />
        <Kpi label="Đơn hàng" value={c.orders.toLocaleString('vi-VN')} sub={<Delta pct={o.change.ordersPct} />} />
        <Kpi label="Sản phẩm đã bán" value={c.units.toLocaleString('vi-VN')} sub={<Delta pct={o.change.unitsPct} />} />
        <Kpi label="Giá trị đơn TB" value={vndShort(c.avgOrderValueVnd)} sub={<span className="text-xs text-ink-mute">Tỷ lệ hủy {Math.round(c.cancelRate * 100)}%</span>} />
        <Kpi label="Chờ giao" value={o.pendingToShip} sub={<span className="text-xs text-ink-mute">{o.pendingPayment} đơn chờ thanh toán</span>} />
        <Kpi label="Đánh giá" value={<span className="flex items-center gap-1">{o.reviews.avg}<Star size={18} className="fill-amber-400 text-amber-400" aria-hidden /></span>} sub={<span className="text-xs text-ink-mute">{o.reviews.total} đánh giá · {o.reviews.unansweredNegative} xấu chưa trả lời</span>} />
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-[1.6fr_1fr]">
        <section className="card p-5" aria-labelledby="trend">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2"><h2 id="trend" className="font-bold">Diễn biến 90 ngày</h2>
            <div className="flex rounded-full bg-cream p-1 text-xs" role="group" aria-label="Chọn chỉ số">{([['revenueVnd', 'Doanh thu'], ['orders', 'Đơn hàng'], ['units', 'Sản phẩm']] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={metric === k} onClick={() => setMetric(k)} className={`rounded-full px-3 py-1 font-semibold ${metric === k ? 'bg-white text-brand shadow-sm' : 'text-ink-soft'}`}>{l}</button>)}</div></div>
          <BarSeries data={o.series} value={(d) => d[metric]} label={metric === 'revenueVnd' ? 'Doanh thu theo ngày' : metric === 'orders' ? 'Số đơn theo ngày' : 'Sản phẩm bán theo ngày'} format={metric === 'revenueVnd' ? vndShort : (v) => String(Math.round(v))} unit={metric === 'revenueVnd' ? 'đ' : metric === 'orders' ? ' đơn' : ' sp'} height={220} />
          <p className="mt-1 text-xs text-ink-mute">Không tính đơn đã hủy; doanh thu không tính đơn hoàn tiền.</p>
        </section>
        <section className="card p-5" aria-labelledby="stock-alert">
          <div className="mb-3 flex items-center justify-between"><h2 id="stock-alert" className="font-bold">Cảnh báo tồn kho</h2><button type="button" className="text-xs font-semibold text-brand hover:underline" onClick={() => ask('Những sản phẩm nào sắp hết hàng và cần nhập số lượng bao nhiêu để bán tiếp trong 1 tháng?')}>Hỏi AI cần nhập bao nhiêu →</button></div>
          <div className="mb-3 grid grid-cols-4 gap-2 text-center text-xs">{[['Hết hàng', inv.summary.outOfStock, 'crit'], ['Sắp hết', inv.summary.critical, 'danger'], ['Cần nhập', inv.summary.low, 'warn'], ['Tồn nhiều', inv.summary.overstock + inv.summary.noDemand, 'info']].map(([l, v, t]) => <div key={l as string} className={`rounded-xl border p-2 ${TONE[t as string]}`}><p className="text-lg font-extrabold">{v}</p><p>{l}</p></div>)}</div>
          <ul className="divide-y divide-line">{inv.alerts.map((x: any) => (
            <li key={x.id}><button type="button" onClick={() => openProduct(x.id)} className="flex w-full items-center gap-3 py-2 text-left hover:bg-cream">
              <img src={x.imageUrl} alt="" className="h-10 w-10 rounded-lg object-cover" />
              <span className="min-w-0 flex-1"><span className="line-clamp-1 text-sm font-semibold">{x.name}</span><span className="text-xs text-ink-mute">Tồn {x.stockQuantity} · bán ~{dec(x.forecastDailyRate)}/ngày · {x.stockQuantity === 0 ? 'đã hết' : `còn ~${dec(x.daysOfCover)} ngày`}</span></span>
              <StockBadge status={x.status} />
            </button></li>))}</ul>
        </section>
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.6fr_1fr]">
        <section className="card overflow-x-auto" aria-labelledby="top"><h2 id="top" className="p-5 pb-2 font-bold">Top sản phẩm {o.periodDays} ngày</h2>
          <table className="w-full min-w-[520px] text-left text-sm"><caption className="sr-only">Top sản phẩm theo doanh thu</caption><thead className="bg-cream text-xs text-ink-mute"><tr><th scope="col" className="p-3">Sản phẩm</th><th scope="col" className="p-3 text-right">Đã bán</th><th scope="col" className="p-3 text-right">Doanh thu</th><th scope="col" className="p-3 text-right">Lãi gộp</th></tr></thead>
            <tbody>{topProducts.map((x: any) => <tr key={x.id} className="cursor-pointer border-t border-line hover:bg-cream" onClick={() => openProduct(x.id)}><td className="p-3"><span className="flex items-center gap-2"><img src={x.imageUrl} alt="" className="h-9 w-9 rounded-lg object-cover" /><span><b className="line-clamp-1">{x.name}</b><span className="text-xs text-ink-mute">{x.code}</span></span></span></td><td className="p-3 text-right tabular-nums">{x.units} <Delta pct={x.growthPct} suffix="" /></td><td className="p-3 text-right tabular-nums">{vnd(x.revenueVnd)}</td><td className="p-3 text-right tabular-nums text-ink-soft">{vnd(x.grossProfitVnd)}</td></tr>)}</tbody></table>
        </section>
        <section className="card p-5" aria-labelledby="rv"><h2 id="rv" className="mb-3 font-bold">Phân bố đánh giá</h2><RatingBars dist={o.reviews.distribution} />
          <Link to="/seller?tab=reviews" className="btn-ghost mt-4 w-full !py-2">Xem & phản hồi đánh giá</Link></section>
      </div>
      <Tickets />
    </div>
  );
}

function Tickets() {
  const d = useAsync(() => api('/seller/tickets'), []);
  const [draft, setDraft] = useState<Record<string, string>>({}); const [err, setErr] = useState<string | null>(null);
  if (!d.data || !d.data.items.length) return null;
  const reply = async (id: string) => { setErr(null); try { await api(`/seller/tickets/${id}/reply`, { method: 'POST', body: { answer: draft[id] } }); d.reload(); } catch (e: any) { setErr(e.message); } };
  return (
    <section className="card p-5" aria-labelledby="tk">
      <h2 id="tk" className="mb-1 flex flex-wrap items-center gap-2 font-bold"><Headset size={18} aria-hidden /> Câu hỏi khách được AI chuyển cho shop {d.data.open > 0 && <span className="chip bg-danger-soft text-danger">{d.data.open} chờ trả lời</span>}</h2>
      <p className="mb-3 text-xs text-ink-mute">Trợ lý CSKH tự trả lời câu hỏi lặp lại bằng dữ liệu thật; câu khó (bảo hành, khiếu nại, ngoại lệ chính sách) được chuyển tới đây. Câu trả lời của bạn được AI dùng lại cho khách sau.</p>
      <ul className="space-y-3">{d.data.items.slice(0, 6).map((t: any) => (
        <li key={t.id} className="rounded-xl border border-line p-3 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2"><b>{t.question}</b><span className="text-xs text-ink-mute">{t.code} · {dateTimeVi(t.createdAt)}</span></div>
          {t.listing && <p className="text-xs text-ink-mute">{t.listing.name} · {t.listing.code}</p>}
          <p className="mt-1 text-xs text-ink-soft">Lý do chuyển: {t.reason}{t.aiSummary ? ` · AI đã tra: ${t.aiSummary}` : ''}</p>
          {t.status === 'OPEN' ? <div className="mt-2 flex gap-2"><input className="input !py-1.5 text-sm" aria-label="Câu trả lời cho khách" value={draft[t.id] || ''} onChange={(e) => setDraft({ ...draft, [t.id]: e.target.value })} placeholder="Nhập câu trả lời cho khách…" /><button type="button" className="btn-primary !py-1.5" disabled={(draft[t.id] || '').trim().length < 2} onClick={() => reply(t.id)}>Trả lời</button></div>
            : <p className="mt-2 rounded-lg bg-brand-soft p-2 text-xs"><b className="text-brand">Shop đã trả lời:</b> {t.answer}</p>}
        </li>))}</ul>
      {err && <p className="mt-2 text-sm text-danger" role="alert">{err}</p>}
    </section>
  );
}

// ---------------------------------------------------------------- products
const FILTERS: [string, string][] = [['all', 'Tất cả'], ['risk', 'Cần nhập / hết'], ['OVERSTOCK', 'Tồn nhiều'], ['OK', 'Đủ hàng']];
function Products({ openProduct }: { openProduct: (id: string) => void }) {
  const [horizon, setHorizon] = useState(30);
  const d = useAsync(() => api('/seller/products', { query: { horizon } }), [horizon]);
  const [filter, setFilter] = useState('all'); const [q, setQ] = useState('');
  const [sort, setSort] = useState<{ k: string; dir: 1 | -1 }>({ k: 'severity', dir: -1 });
  const [adding, setAdding] = useState(false); const [aiAdd, setAiAdd] = useState(false);
  const rows = useMemo(() => {
    let r = d.data?.items || [];
    if (filter === 'risk') r = r.filter((x: any) => ['OUT_OF_STOCK', 'CRITICAL', 'LOW'].includes(x.forecast?.status));
    else if (filter !== 'all') r = r.filter((x: any) => x.forecast?.status === filter || (filter === 'OVERSTOCK' && x.forecast?.status === 'NO_DEMAND'));
    if (q.trim()) { const t = q.trim().toLowerCase(); r = r.filter((x: any) => x.name.toLowerCase().includes(t) || x.code.toLowerCase().includes(t)); }
    const val = (x: any) => ({ severity: x.forecast?.severity * 1000 - (x.forecast?.daysOfCover ?? 999), name: x.name, price: x.priceVnd, stock: x.stockQuantity, sold: x.soldCount, units: x.units, revenue: x.revenueVnd, rating: x.rating, cover: x.forecast?.daysOfCover ?? 1e6, reorder: x.forecast?.recommendedQty }[sort.k]);
    return [...r].sort((a, b) => { const A = val(a); const B = val(b); return (A > B ? 1 : A < B ? -1 : 0) * sort.dir; });
  }, [d.data, filter, q, sort]);
  if (d.loading && !d.data) return <Spinner />;
  if (d.error) return <ErrorBox error={d.error} onRetry={d.reload} />;
  const s = d.data.summary;
  const Th = ({ k, children, right }: { k: string; children: ReactNode; right?: boolean }) => (
    <th scope="col" className={`p-3 ${right ? 'text-right' : ''}`} aria-sort={sort.k === k ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}>
      <button type="button" className="font-semibold hover:text-brand" onClick={() => setSort({ k, dir: sort.k === k ? (sort.dir === 1 ? -1 : 1) : -1 })}>{children}{sort.k === k ? (sort.dir === 1 ? ' ↑' : ' ↓') : ''}</button></th>);
  return (
    <div className="space-y-4">
      <div className="card flex flex-wrap items-center gap-3 p-4">
        <div className="flex rounded-full bg-cream p-1 text-xs" role="group" aria-label="Lọc theo tồn kho">{FILTERS.map(([k, l]) => <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)} className={`rounded-full px-3 py-1.5 font-semibold ${filter === k ? 'bg-white text-brand shadow-sm' : 'text-ink-soft'}`}>{l}{k === 'risk' ? ` (${s.outOfStock + s.critical + s.low})` : ''}</button>)}</div>
        <label className="flex items-center gap-2 text-xs text-ink-soft">Dự báo đủ bán<select className="input !w-auto !py-1.5" value={horizon} onChange={(e) => setHorizon(Number(e.target.value))}>{[14, 30, 60, 90].map((h) => <option key={h} value={h}>{h} ngày</option>)}</select></label>
        <div className="relative ml-auto min-w-[200px]"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-mute" aria-hidden /><input className="input !pl-9 !py-2" aria-label="Tìm sản phẩm" placeholder="Tìm theo tên hoặc mã LST" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <button type="button" className="btn-primary !py-2" onClick={() => { setAiAdd(!aiAdd); setAdding(false); }}><Camera size={15} aria-hidden /> {aiAdd ? 'Đóng' : 'Tạo niêm yết từ ảnh (AI)'}</button>
        <button type="button" className="btn-ghost !py-2" onClick={() => { setAdding(!adding); setAiAdd(false); }}>{adding ? 'Đóng' : '+ Thêm theo SKU'}</button>
      </div>
      {aiAdd && <AiListingCreator onCreated={d.reload} />}
      {adding && <AddListing onDone={d.reload} />}
      <p className="text-xs text-ink-mute">Với {horizon} ngày: nên nhập tổng <b className="text-ink">{s.totalRecommendedUnits}</b> sản phẩm · vốn ước tính <b className="text-ink">{vnd(s.totalRestockCostVnd)}</b> · vốn đang nằm ở hàng tồn nhiều/bán chậm <b className="text-ink">{vnd(s.overstockValueVnd)}</b>. Bấm một dòng để xem chi tiết.</p>
      <div className="card overflow-x-auto">
        <table className="w-full min-w-[980px] text-left text-sm"><caption className="sr-only">Sản phẩm của gian hàng</caption>
          <thead className="bg-cream text-xs text-ink-mute"><tr><Th k="name">Sản phẩm</Th><Th k="price" right>Giá bán</Th><Th k="stock" right>Tồn kho</Th><Th k="severity">Trạng thái</Th><th scope="col" className="p-3">14 ngày</th><Th k="units" right>Bán 30 ngày</Th><Th k="sold" right>Đã bán (tổng)</Th><Th k="revenue" right>Doanh thu 30 ngày</Th><Th k="rating" right>Đánh giá</Th><Th k="cover" right>Còn ~ngày</Th><Th k="reorder" right>Nên nhập</Th></tr></thead>
          <tbody>{rows.map((x: any) => (
            <tr key={x.id} className="cursor-pointer border-t border-line hover:bg-cream" onClick={() => openProduct(x.id)}>
              <td className="p-3"><span className="flex items-center gap-2.5"><img src={x.imageUrl} alt="" className="h-11 w-11 rounded-lg object-cover" loading="lazy" /><span className="min-w-0"><b className="line-clamp-1">{x.name}</b><span className="text-xs text-ink-mute">{x.code} · {x.status === 'ACTIVE' ? 'Đang bán' : 'Tạm dừng'}</span></span></span></td>
              <td className="p-3 text-right tabular-nums">{vnd(x.priceVnd)}{x.marginPct != null && <span className="block text-xs text-ink-mute">biên {x.marginPct}%</span>}</td>
              <td className="p-3 text-right font-semibold tabular-nums">{x.stockQuantity}</td>
              <td className="p-3"><StockBadge status={x.forecast?.status} title={x.forecast?.statusLabel} /></td>
              <td className="p-3"><Spark values={x.forecast?.last14Days || []} /></td>
              <td className="p-3 text-right tabular-nums">{x.units}<span className="block"><Delta pct={x.growthPct} suffix="" /></span></td>
              <td className="p-3 text-right tabular-nums">{x.soldCount.toLocaleString('vi-VN')}</td>
              <td className="p-3 text-right tabular-nums">{vnd(x.revenueVnd)}</td>
              <td className="p-3 text-right">{x.rating}★<span className="block text-xs text-ink-mute">{x.reviewCount} đánh giá</span></td>
              <td className="p-3 text-right tabular-nums">{x.stockQuantity === 0 ? 'đã hết' : dec(x.forecast?.daysOfCover)}</td>
              <td className="p-3 text-right"><b className="tabular-nums text-brand">{x.forecast?.recommendedQty || '—'}</b>{x.forecast?.cautions?.length > 0 && <AlertTriangle size={13} className="ml-1 inline text-warn" aria-label="Có cảnh báo" />}</td>
            </tr>))}
            {!rows.length && <tr><td colSpan={11} className="p-8 text-center text-ink-soft">Không có sản phẩm phù hợp.</td></tr>}</tbody></table>
      </div>
    </div>
  );
}

function AiListingCreator({ onCreated }: { onCreated: () => void }) {
  const [img, setImg] = useState<Img | null>(null); const [hints, setHints] = useState({ name: '', brand: '', priceVnd: '', notes: '' });
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null); const [draft, setDraft] = useState<any>(null);
  const file = useRef<HTMLInputElement>(null);
  const pick = async (f?: File | null) => { if (!f) return; setErr(null); try { setImg(await fileToImage(f, 1024)); setDraft(null); } catch (e: any) { setErr(e.message); } };
  const run = async () => {
    if (!img) return; setBusy(true); setErr(null);
    try { setDraft(await api('/seller/ai/listing-draft', { method: 'POST', body: { image: { mimeType: img.mimeType, data: img.data }, hints: { name: hints.name || undefined, brand: hints.brand || undefined, priceVnd: hints.priceVnd ? Number(hints.priceVnd) : undefined, notes: hints.notes || undefined } } })); }
    catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <div className="card space-y-4 p-4">
      <div className="flex items-start gap-3"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-[#0b74c4] to-[#7a4fa3] text-white"><Sparkles size={18} aria-hidden /></span><div><h2 className="font-bold">Tạo niêm yết từ ảnh</h2><p className="text-xs text-ink-soft">Tải ảnh sản phẩm (chụp rõ nhãn/bao bì càng tốt). AI soạn tiêu đề, mô tả, thuộc tính, hướng dẫn sử dụng và kiểm tra từ dễ bị sàn đánh vi phạm. Bạn chỉ cần sửa vài chi tiết và xác nhận.</p></div></div>
      {!draft && (
        <div className="grid gap-4 md:grid-cols-[200px_1fr]">
          <button type="button" onClick={() => file.current?.click()} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); void pick(e.dataTransfer.files?.[0]); }} className="grid aspect-square place-items-center overflow-hidden rounded-xl border-2 border-dashed border-line bg-cream text-center text-xs text-ink-soft hover:border-brand">
            {img ? <img src={img.preview} alt="Ảnh sản phẩm" className="h-full w-full object-cover" /> : <span><ImagePlus size={28} className="mx-auto mb-1 text-ink-mute" aria-hidden />Bấm hoặc kéo thả ảnh</span>}
          </button>
          <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" aria-label="Chọn ảnh sản phẩm" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ''; }} />
          <div className="grid content-start gap-3 sm:grid-cols-2">
            <div><label className="label" htmlFor="h-name">Tên / loại sản phẩm (tùy chọn)</label><input id="h-name" className="input" value={hints.name} onChange={(e) => setHints({ ...hints, name: e.target.value })} placeholder="VD: bình giữ nhiệt 500ml" /></div>
            <div><label className="label" htmlFor="h-brand">Thương hiệu (tùy chọn)</label><input id="h-brand" className="input" value={hints.brand} onChange={(e) => setHints({ ...hints, brand: e.target.value })} /></div>
            <div><label className="label" htmlFor="h-price">Giá dự kiến (đ)</label><input id="h-price" className="input" inputMode="numeric" value={hints.priceVnd} onChange={(e) => setHints({ ...hints, priceVnd: e.target.value.replace(/\D/g, '') })} /></div>
            <div><label className="label" htmlFor="h-notes">Ghi chú thêm</label><input id="h-notes" className="input" value={hints.notes} onChange={(e) => setHints({ ...hints, notes: e.target.value })} placeholder="VD: có 3 màu, bảo hành 6 tháng" /></div>
            <div className="sm:col-span-2"><button type="button" className="btn-primary" disabled={!img || busy} onClick={run}>{busy ? <><Loader2 size={16} className="animate-spin" aria-hidden /> AI đang xem ảnh và soạn nội dung…</> : <><Sparkles size={16} aria-hidden /> Tạo nội dung bằng AI</>}</button></div>
          </div>
        </div>)}
      {err && <p className="text-sm text-danger" role="alert">{err}</p>}
      {draft && <><ListingDraftEditor data={draft} onCreated={onCreated} /><button type="button" className="text-xs font-semibold text-brand hover:underline" onClick={() => setDraft(null)}>← Dùng ảnh khác</button></>}
    </div>
  );
}

function AddListing({ onDone }: { onDone: () => void }) {
  const [f, setF] = useState({ sku: '', priceVnd: '', stockQuantity: '', costPriceVnd: '' }); const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setMsg(null);
    try { await api('/seller/listings', { method: 'POST', body: { sku: f.sku.trim(), priceVnd: Number(f.priceVnd), stockQuantity: Number(f.stockQuantity), shippingFeeVnd: 15000, ...(f.costPriceVnd ? { costPriceVnd: Number(f.costPriceVnd) } : {}) } }); setMsg({ ok: true, t: 'Đã tạo niêm yết.' }); setF({ sku: '', priceVnd: '', stockQuantity: '', costPriceVnd: '' }); onDone(); } catch (err: any) { setMsg({ ok: false, t: err.message }); }
  };
  const num = (k: keyof typeof f) => ({ value: f[k], inputMode: 'numeric' as const, onChange: (e: any) => setF({ ...f, [k]: e.target.value.replace(/\D/g, '') }) });
  return (
    <form onSubmit={submit} className="card grid gap-3 p-4 md:grid-cols-5">
      <div className="md:col-span-2"><label className="label" htmlFor="sku">SKU sản phẩm trong danh mục</label><input id="sku" className="input" required value={f.sku} onChange={(e) => setF({ ...f, sku: e.target.value })} placeholder="TM-TAING-0044" /></div>
      <div><label className="label" htmlFor="pr">Giá bán (đ)</label><input id="pr" className="input" required {...num('priceVnd')} /></div>
      <div><label className="label" htmlFor="cp">Giá vốn (đ)</label><input id="cp" className="input" {...num('costPriceVnd')} /></div>
      <div><label className="label" htmlFor="st">Tồn kho</label><input id="st" className="input" required {...num('stockQuantity')} /></div>
      <div className="md:col-span-5 flex items-center gap-3"><button className="btn-primary">Tạo niêm yết</button>{msg && <p className={`text-sm ${msg.ok ? 'text-trust' : 'text-danger'}`} role={msg.ok ? 'status' : 'alert'}>{msg.t}</p>}</div>
    </form>
  );
}

// ---------------------------------------------------------------- product drawer
function ProductDrawer({ id, onClose, onAsk }: { id: string; onClose: () => void; onAsk: (q: string) => void }) {
  const d = useAsync(() => api(`/seller/products/${id}`), [id]);
  const [rating, setRating] = useState<number | null>(null); const [page, setPage] = useState(1);
  const rv = useAsync(() => api('/seller/reviews', { query: { listingId: id, rating: rating ?? undefined, page, limit: 6 } }), [id, rating, page]);
  const [edit, setEdit] = useState<{ priceVnd: string; stockQuantity: string; leadTimeDays: string } | null>(null); const [msg, setMsg] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', k); ref.current?.focus(); return () => window.removeEventListener('keydown', k); }, [onClose]);
  useEffect(() => { setPage(1); }, [rating]);
  const save = async () => {
    if (!edit || !d.data) return; setMsg(null);
    try { await api(`/seller/listings/${id}`, { method: 'PATCH', body: { priceVnd: Number(edit.priceVnd), stockQuantity: Number(edit.stockQuantity), leadTimeDays: Number(edit.leadTimeDays) } }); setEdit(null); d.reload(); setMsg('Đã lưu. Dự báo đã cập nhật theo tồn kho mới.'); } catch (e: any) { setMsg(e.message); }
  };
  const x = d.data; const f = x?.forecast;
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/30" onClick={onClose}>
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Chi tiết sản phẩm" className="h-full w-full max-w-3xl overflow-y-auto bg-paper shadow-2xl outline-none" onClick={(e) => e.stopPropagation()}>
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-line bg-white px-5 py-3"><b>Chi tiết sản phẩm</b><button type="button" className="btn-ghost !p-2" onClick={onClose} aria-label="Đóng"><X size={18} /></button></div>
        {d.loading && !x ? <Spinner /> : d.error ? <div className="p-5"><ErrorBox error={d.error} onRetry={d.reload} /></div> : x && (
          <div className="space-y-4 p-5">
            <section className="card flex flex-wrap gap-4 p-4">
              <img src={x.listing.imageUrl} alt={x.product.name} className="h-32 w-32 rounded-xl object-cover" />
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2"><StockBadge status={f.status} title={f.statusLabel} /><span className="text-xs text-ink-mute">{x.listing.code} · SKU {x.product.sku}</span></div>
                <h2 className="text-lg font-bold leading-snug">{x.product.name}</h2>
                <p className="text-sm text-ink-soft">{x.product.brand && `${x.product.brand} · `}Bảo hành {x.product.warrantyMonths || 0} tháng · Lên kệ {dateVi(x.listing.listedAt)}</p>
                {!edit ? (
                  <div className="flex flex-wrap items-end gap-x-6 gap-y-1 pt-1 text-sm"><span>Giá <b className="text-lg text-price">{vnd(x.listing.priceVnd)}</b></span><span>Giá vốn <b>{vnd(x.listing.costPriceVnd)}</b></span><span>Tồn <b className="text-lg">{x.listing.stockQuantity}</b></span><span>Về hàng <b>{x.listing.leadTimeDays} ngày</b></span>
                    <button type="button" className="btn-ghost !px-3 !py-1.5 text-xs" onClick={() => setEdit({ priceVnd: String(x.listing.priceVnd), stockQuantity: String(x.listing.stockQuantity), leadTimeDays: String(x.listing.leadTimeDays) })}>Sửa giá / tồn kho</button></div>
                ) : (
                  <div className="flex flex-wrap items-end gap-2 pt-1">{([['priceVnd', 'Giá bán'], ['stockQuantity', 'Tồn kho'], ['leadTimeDays', 'Ngày về hàng']] as const).map(([k, l]) => <div key={k}><label className="label" htmlFor={`e-${k}`}>{l}</label><input id={`e-${k}`} className="input !w-32 !py-1.5" inputMode="numeric" value={edit[k]} onChange={(e) => setEdit({ ...edit, [k]: e.target.value.replace(/\D/g, '') })} /></div>)}
                    <button type="button" className="btn-primary !py-2" onClick={save}>Lưu</button><button type="button" className="btn-ghost !py-2" onClick={() => setEdit(null)}>Hủy</button></div>)}
                {msg && <p className="text-xs text-brand" role="status">{msg}</p>}
              </div>
            </section>

            <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Kpi label="Đã bán (tổng)" value={x.listing.soldCount.toLocaleString('vi-VN')} sub={<span className="text-xs text-ink-mute">{x.orderCount} đơn hàng</span>} />
              <Kpi label="Bán 30 ngày" value={f.unitsLast30} sub={<Delta pct={f.trendPct} />} />
              <Kpi label="Bán/ngày (dự báo)" value={dec(f.forecastDailyRate)} sub={<span className="text-xs text-ink-mute">{f.stockQuantity === 0 ? 'đã hết hàng' : `còn ~${dec(f.daysOfCover)} ngày · hết ~${dm(f.stockoutDate)}`}</span>} />
              <Kpi label="Nên nhập (30 ngày)" value={<span className="text-brand">{f.recommendedQty}</span>} sub={<span className="text-xs text-ink-mute">{f.restockCostVnd ? `vốn ~${vnd(f.restockCostVnd)}` : 'chưa có giá vốn'}</span>} />
            </section>
            {f.cautions.length > 0 && <div className="rounded-xl border border-warn/30 bg-warn-soft p-3 text-sm text-warn" role="note"><b className="flex items-center gap-1"><AlertTriangle size={15} aria-hidden /> Lưu ý trước khi nhập hàng</b><ul className="mt-1 list-disc pl-5">{f.cautions.map((c: string) => <li key={c}>{c}</li>)}</ul></div>}

            <section className="card p-4"><div className="mb-1 flex items-center justify-between"><h3 className="font-bold">Số lượng bán 90 ngày</h3><button type="button" className="text-xs font-semibold text-brand hover:underline" onClick={() => onAsk(`Phân tích sản phẩm ${x.listing.code}: có nên nhập thêm không, nhập bao nhiêu để bán 1 tháng, và khách đang nhận xét gì?`)}><Bot size={13} className="mr-1 inline" aria-hidden />Hỏi AI về sản phẩm này</button></div>
              <BarSeries data={x.series} value={(s) => s.units} label="Số lượng bán theo ngày" unit=" sp" height={160} />
              <p className="text-xs text-ink-mute">TB 7 ngày {dec(f.avgDailyLast7)} · 30 ngày {dec(f.avgDailyLast30)} · 90 ngày {dec(f.avgDailyLast90)} sp/ngày · tồn an toàn {f.safetyStock} · mức tồn mục tiêu {f.targetStock}</p></section>

            <section className="card p-4"><h3 className="mb-2 font-bold">Mô tả</h3><p className="whitespace-pre-line text-sm text-ink-soft">{x.listing.description}</p>
              {Object.keys(x.product.specifications || {}).length > 0 && <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-sm">{Object.entries(x.product.specifications).slice(0, 10).map(([k, v]) => <div key={k} className="flex justify-between gap-2 border-b border-line py-1"><dt className="text-ink-mute">{specLabel(k)}</dt><dd className="text-right">{specValue(v)}</dd></div>)}</dl>}</section>

            <section className="card p-4"><h3 className="mb-3 font-bold">Đánh giá chi tiết</h3>
              <div className="grid gap-4 sm:grid-cols-[220px_1fr]">
                <div><p className="text-3xl font-extrabold">{x.reviews.avg}<span className="text-base font-normal text-ink-mute"> / 5</span></p><p className="mb-2 text-xs text-ink-mute">{x.reviews.total} đánh giá · bấm để lọc</p><RatingBars dist={x.reviews.distribution} active={rating} onPick={setRating} />
                  {x.reviews.negativeThemes.length > 0 && <div className="mt-3 text-xs"><p className="font-semibold text-danger">Khách chê</p><div className="mt-1 flex flex-wrap gap-1">{x.reviews.negativeThemes.slice(0, 4).map((t: any) => <span key={t.theme} className="chip bg-danger-soft text-danger">{t.theme} · {t.count}</span>)}</div></div>}
                  {x.reviews.positiveThemes.length > 0 && <div className="mt-2 text-xs"><p className="font-semibold text-[#047857]">Khách khen</p><div className="mt-1 flex flex-wrap gap-1">{x.reviews.positiveThemes.slice(0, 4).map((t: any) => <span key={t.theme} className="chip bg-[#e7f8f1] text-[#047857]">{t.theme} · {t.count}</span>)}</div></div>}</div>
                <ReviewList data={rv.data} loading={rv.loading} onReplied={rv.reload} page={page} setPage={setPage} compact />
              </div></section>
          </div>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- reviews
function ReviewList({ data, loading, onReplied, page, setPage, compact = false }: { data: any; loading: boolean; onReplied: () => void; page: number; setPage: (p: number) => void; compact?: boolean }) {
  if (loading && !data) return <Spinner />;
  if (!data) return null;
  const pages = Math.max(1, Math.ceil(data.total / data.limit));
  return (
    <div className="space-y-3">
      {data.items.map((r: any) => <ReviewItem key={r.id} r={r} onReplied={onReplied} showProduct={!compact} />)}
      {!data.items.length && <p className="py-6 text-center text-sm text-ink-soft">Không có đánh giá phù hợp.</p>}
      {pages > 1 && <div className="flex items-center justify-center gap-2 text-sm"><button type="button" className="btn-ghost !p-2" disabled={page <= 1} onClick={() => setPage(page - 1)} aria-label="Trang trước"><ChevronLeft size={16} /></button><span>Trang {page}/{pages}</span><button type="button" className="btn-ghost !p-2" disabled={page >= pages} onClick={() => setPage(page + 1)} aria-label="Trang sau"><ChevronRight size={16} /></button></div>}
    </div>
  );
}

function ReviewItem({ r, onReplied, showProduct }: { r: any; onReplied: () => void; showProduct: boolean }) {
  const [open, setOpen] = useState(false); const [text, setText] = useState(''); const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const send = async () => { setBusy(true); setErr(null); try { await api(`/seller/reviews/${r.id}/reply`, { method: 'POST', body: { text } }); setOpen(false); onReplied(); } catch (e: any) { setErr(e.message); } finally { setBusy(false); } };
  const draft = r.rating <= 2 ? 'Shop thành thật xin lỗi về trải nghiệm chưa tốt. Bạn vui lòng nhắn shop mã đơn trong ứng dụng để được đổi mới hoặc hoàn tiền theo chính sách đổi trả 7 ngày ạ.' : r.rating === 3 ? 'Cảm ơn bạn đã góp ý, shop sẽ cải thiện để phục vụ bạn tốt hơn. Nếu cần hỗ trợ thêm bạn nhắn shop nhé!' : 'Shop cảm ơn bạn đã tin tưởng ủng hộ! Hẹn gặp lại bạn ở những đơn hàng sau ạ.';
  return (
    <article className="rounded-xl border border-line bg-white p-3">
      <div className="flex flex-wrap items-center justify-between gap-2"><span className="flex items-center gap-2 text-sm"><b>{r.author}</b><span className="flex" aria-label={`${r.rating} sao`}>{[1, 2, 3, 4, 5].map((i) => <Star key={i} size={13} className={i <= r.rating ? 'fill-amber-400 text-amber-400' : 'text-line'} aria-hidden />)}</span>{r.verified && <span className="chip bg-[#e7f8f1] !py-0 text-[10px] text-[#047857]"><CheckCircle2 size={10} aria-hidden /> Đã mua</span>}</span><span className="text-xs text-ink-mute">{dateVi(r.date)} · {r.code}</span></div>
      {showProduct && r.listing && <p className="mt-1 flex items-center gap-1.5 text-xs text-ink-mute"><img src={r.listing.imageUrl} alt="" className="h-5 w-5 rounded object-cover" />{r.listing.name} · {r.listing.code}</p>}
      <p className="mt-1.5 text-sm">{r.text}</p>
      {r.reply ? <div className="mt-2 rounded-lg border-l-4 border-brand bg-brand-soft p-2 text-xs"><b className="text-brand">Phản hồi của shop</b> <span className="text-ink-mute">· {dateTimeVi(r.reply.repliedAt)}</span><p className="mt-0.5 text-ink-soft">{r.reply.text}</p></div>
        : !open ? <button type="button" className="mt-2 text-xs font-semibold text-brand hover:underline" onClick={() => { setOpen(true); setText(draft); }}>Phản hồi{r.rating <= 2 ? ' (nên trả lời sớm)' : ''}</button>
          : <div className="mt-2 space-y-2"><label className="sr-only" htmlFor={`rp-${r.id}`}>Nội dung phản hồi</label><textarea id={`rp-${r.id}`} className="input h-20 text-sm" value={text} maxLength={1000} onChange={(e) => setText(e.target.value)} />
            <div className="flex gap-2"><button type="button" className="btn-primary !py-1.5 text-xs" disabled={busy || text.trim().length < 2} onClick={send}>{busy ? 'Đang gửi…' : 'Gửi phản hồi'}</button><button type="button" className="btn-ghost !py-1.5 text-xs" onClick={() => setOpen(false)}>Hủy</button></div>{err && <p className="text-xs text-danger" role="alert">{err}</p>}</div>}
    </article>
  );
}

function Reviews() {
  const [rating, setRating] = useState<number | null>(null); const [listingId, setListingId] = useState(''); const [unreplied, setUnreplied] = useState(false); const [page, setPage] = useState(1);
  const products = useAsync(() => api('/seller/products'), []);
  const d = useAsync(() => api('/seller/reviews', { query: { rating: rating ?? undefined, listingId: listingId || undefined, replied: unreplied ? 'false' : undefined, page, limit: 10 } }), [rating, listingId, unreplied, page]);
  useEffect(() => { setPage(1); }, [rating, listingId, unreplied]);
  return (
    <div className="grid gap-5 lg:grid-cols-[300px_1fr]">
      <aside className="space-y-4 lg:sticky lg:top-36 lg:h-fit">
        <div className="card p-4"><h2 className="mb-2 font-bold">Phân bố sao</h2>{d.data && <RatingBars dist={d.data.distribution} active={rating} onPick={setRating} />}</div>
        <div className="card space-y-3 p-4"><div><label className="label" htmlFor="rv-p">Sản phẩm</label><select id="rv-p" className="input" value={listingId} onChange={(e) => setListingId(e.target.value)}><option value="">Tất cả sản phẩm</option>{products.data?.items.map((p: any) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}</select></div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={unreplied} onChange={(e) => setUnreplied(e.target.checked)} /> Chỉ đánh giá chưa phản hồi</label></div>
        {d.data && <div className="card p-4 text-xs"><p className="font-semibold text-danger">Toàn shop — khách chê</p><div className="mt-1 flex flex-wrap gap-1">{d.data.negativeThemes.slice(0, 5).map((t: any) => <span key={t.theme} className="chip bg-danger-soft text-danger">{t.theme} · {t.count}</span>)}</div>
          <p className="mt-3 font-semibold text-[#047857]">Khách khen</p><div className="mt-1 flex flex-wrap gap-1">{d.data.positiveThemes.slice(0, 5).map((t: any) => <span key={t.theme} className="chip bg-[#e7f8f1] text-[#047857]">{t.theme} · {t.count}</span>)}</div></div>}
      </aside>
      <section aria-label="Danh sách đánh giá">{d.error ? <ErrorBox error={d.error} onRetry={d.reload} /> : <>{d.data && <p className="mb-2 text-sm text-ink-soft">{d.data.total} đánh giá{rating ? ` ${rating}★` : ''} · {d.data.unansweredNegative} đánh giá 1–2★ chưa phản hồi</p>}<ReviewList data={d.data} loading={d.loading} onReplied={d.reload} page={page} setPage={setPage} /></>}</section>
    </div>
  );
}

// ---------------------------------------------------------------- orders
const ORDER_TABS: [string, string][] = [['', 'Tất cả'], ['PAID', 'Chờ giao'], ['PENDING_PAYMENT', 'Chờ thanh toán'], ['COMPLETED', 'Hoàn tất'], ['CANCELLED', 'Đã hủy'], ['REFUNDED', 'Hoàn tiền']];
function Orders() {
  const [status, setStatus] = useState(''); const [page, setPage] = useState(1);
  const d = useAsync(() => api('/seller/orders', { query: { status: status || undefined, page, limit: 15 } }), [status, page]);
  useEffect(() => { setPage(1); }, [status]);
  const counts = d.data?.statusCounts || {}; const all = Object.values(counts).reduce((a: number, b: any) => a + b, 0) as number;
  const pages = d.data ? Math.max(1, Math.ceil(d.data.total / d.data.limit)) : 1;
  const ST: Record<string, string> = { PAID: 'Chờ giao', PENDING_PAYMENT: 'Chờ thanh toán', COMPLETED: 'Hoàn tất', CANCELLED: 'Đã hủy', REFUNDED: 'Hoàn tiền', PAYMENT_FAILED: 'TT thất bại' };
  return (
    <div className="space-y-4">
      {d.data && <div className="grid grid-cols-2 gap-3 md:grid-cols-4"><Kpi label="Cần giao ngay" value={d.data.summary.needsAction.toShip} sub={<span className="text-xs text-danger">{d.data.summary.needsAction.paidOver3DaysNotCompleted} đơn quá 3 ngày</span>} /><Kpi label="Chờ thanh toán" value={d.data.summary.needsAction.waitingPayment} /><Kpi label="Tỷ lệ hủy 30 ngày" value={`${Math.round(d.data.summary.cancelRate * 100)}%`} /><Kpi label="Tỷ lệ hoàn tiền 30 ngày" value={`${Math.round(d.data.summary.refundRate * 100)}%`} /></div>}
      <div className="card overflow-hidden">
        <div className="flex gap-1 overflow-x-auto border-b border-line px-3">{ORDER_TABS.map(([k, l]) => <button key={k} type="button" aria-pressed={status === k} onClick={() => setStatus(k)} className={`whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-semibold ${status === k ? 'border-brand text-brand' : 'border-transparent text-ink-soft'}`}>{l} <span className="text-xs text-ink-mute">({k ? counts[k] || 0 : all})</span></button>)}</div>
        {d.error ? <div className="p-4"><ErrorBox error={d.error} onRetry={d.reload} /></div> : d.loading && !d.data ? <Spinner /> : (
          <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm"><caption className="sr-only">Đơn hàng của gian hàng</caption>
            <thead className="bg-cream text-xs text-ink-mute"><tr><th scope="col" className="p-3">Mã đơn</th><th scope="col" className="p-3">Thời gian</th><th scope="col" className="p-3">Khách hàng</th><th scope="col" className="p-3">Sản phẩm</th><th scope="col" className="p-3 text-right">Tổng tiền</th><th scope="col" className="p-3">Trạng thái</th></tr></thead>
            <tbody>{d.data.items.map((o: any) => <tr key={o.id} className="border-t border-line align-top"><td className="p-3 font-mono text-xs">{o.code}</td><td className="p-3 text-xs">{dateTimeVi(o.placedAt)}</td><td className="p-3"><span className="flex items-center gap-1.5"><User size={13} className="text-ink-mute" aria-hidden />{o.buyer}</span>{o.place && <span className="text-xs text-ink-mute">{o.place}</span>}</td>
              <td className="p-3 text-xs">{o.items.map((it: any) => <p key={it.listingId} className="line-clamp-1">{it.name} <b>× {it.quantity}</b></p>)}</td><td className="p-3 text-right font-semibold tabular-nums">{vnd(o.totalVnd)}</td>
              <td className="p-3"><span className={`chip border ${TONE[ORDER_STATUS[o.status]?.tone || 'ink']}`}>{ST[o.status] || o.status}</span>{!o.isSynthetic && <span className="mt-1 block text-[10px] text-brand">Đơn thật từ khách</span>}</td></tr>)}
              {!d.data.items.length && <tr><td colSpan={6} className="p-8 text-center text-ink-soft">Không có đơn hàng.</td></tr>}</tbody></table></div>)}
        {pages > 1 && <div className="flex items-center justify-center gap-2 border-t border-line p-3 text-sm"><button type="button" className="btn-ghost !p-2" disabled={page <= 1} onClick={() => setPage(page - 1)} aria-label="Trang trước"><ChevronLeft size={16} /></button><span>Trang {page}/{pages}</span><button type="button" className="btn-ghost !p-2" disabled={page >= pages} onClick={() => setPage(page + 1)} aria-label="Trang sau"><ChevronRight size={16} /></button></div>}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- seller AI assistant
interface Msg { id: string; role: 'user' | 'assistant'; content: string; image?: string; cards?: any[]; steps?: { label: string; ok: boolean }[]; mode?: string; fallbackReason?: string; error?: { code: string; retryable?: boolean } }
const SELLER_SUGGESTIONS = [
  '📷 Gửi ảnh sản phẩm — AI tự viết tiêu đề, mô tả, thuộc tính để đăng bán', 'Tại sao tháng này doanh thu lại giảm so với tháng trước? Nên làm gì để tăng doanh thu?', 'Đối soát: tháng này sàn nào trả thiếu tiền cho tôi, vì sao?',
  'Những sản phẩm nào sắp hết hàng và cần nhập số lượng bao nhiêu để bán tiếp trong 1 tháng?', 'Hôm nay shop tôi cần ưu tiên làm gì?', 'Doanh thu 30 ngày qua thế nào, sản phẩm nào kéo doanh thu?',
  'Khách đang chê gì nhiều nhất? Soạn giúp phản hồi cho đánh giá 1 sao.', 'Hàng nào đang tồn nhiều, bán chậm? Nên xử lý thế nào?', 'Có bao nhiêu đơn cần giao, tỷ lệ hủy/hoàn có bất thường không?', 'Giá của tôi có cạnh tranh so với shop khác không?', 'Cần nhập bao nhiêu để đủ bán 2 tuần nếu nhà cung cấp giao trong 10 ngày?',
];
const FALLBACK_NOTE: Record<string, string> = { QUOTA_EXCEEDED: 'Gemini đang hết hạn mức', AI_NOT_CONFIGURED: 'chưa cấu hình khóa Gemini', AI_TIMEOUT: 'Gemini phản hồi quá chậm', UPSTREAM_ERROR: 'dịch vụ Gemini tạm gián đoạn' };

function SellerAssistant({ initialPrompt, clearPrompt, openProduct }: { initialPrompt: string | null; clearPrompt: () => void; openProduct: (id: string) => void }) {
  const [msgs, setMsgs] = useState<Msg[]>([]); const [text, setText] = useState(''); const [busy, setBusy] = useState(false); const [convId, setConvId] = useState<string>();
  const [phase, setPhase] = useState(0); const end = useRef<HTMLDivElement>(null); const sentInitial = useRef(false);
  const [image, setImage] = useState<Img | null>(null); const [imgErr, setImgErr] = useState<string | null>(null); const file = useRef<HTMLInputElement>(null);
  const attach = async (f?: File | null) => { if (!f) return; setImgErr(null); try { setImage(await fileToImage(f, 1024)); } catch (e: any) { setImgErr(e.message); } };
  const convs = useAsync(() => api('/seller/ai/conversations'), [msgs.length]);
  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [msgs, busy]);
  useEffect(() => { if (!busy) return undefined; setPhase(0); const t = setInterval(() => setPhase((p) => p + 1), 1400); return () => clearInterval(t); }, [busy]);
  const send = async (message: string, img: Img | null = image) => {
    if ((!message.trim() && !img) || busy) return;
    const msg = message.trim() || 'Hãy tự tạo thông tin mô tả cho sản phẩm này của tôi';
    setBusy(true); setText(''); setImage(null);
    setMsgs((m) => [...m, { id: `u${Date.now()}`, role: 'user', content: msg, image: img?.preview }]);
    try {
      const r = await api('/seller/ai/chat', { method: 'POST', body: { message: msg, conversationId: convId, image: img ? { mimeType: img.mimeType, data: img.data } : undefined } });
      setConvId(r.conversationId); setMsgs((m) => [...m, { id: r.message.id, role: 'assistant', content: r.message.content, cards: r.message.cards, steps: r.message.steps, mode: r.message.mode, fallbackReason: r.message.fallbackReason }]);
    } catch (e) { const err = e as ApiError; setMsgs((m) => [...m, { id: `e${Date.now()}`, role: 'assistant', content: err.message, error: { code: err.code, retryable: err.retryable } }]); }
    finally { setBusy(false); }
  };
  useEffect(() => { if (initialPrompt && !sentInitial.current) { sentInitial.current = true; clearPrompt(); void send(initialPrompt); } }, [initialPrompt]); // eslint-disable-line react-hooks/exhaustive-deps
  const open = async (id: string) => { const c = await api(`/seller/ai/conversations/${id}`); setConvId(id); setMsgs(c.messages.map((m: any) => ({ id: m.id, role: m.role, content: m.content, cards: m.cards, steps: m.steps, mode: m.mode, error: m.error }))); };
  const PHASES = msgs.at(-1)?.image ? ['Đang tải ảnh lên…', 'Đang nhận diện sản phẩm trong ảnh…', 'Đang soạn tiêu đề, mô tả, thuộc tính…', 'Đang kiểm tra từ ngữ dễ bị sàn đánh vi phạm…'] : ['Đang hiểu câu hỏi…', 'Đang kiểm tra tồn kho & lịch sử bán…', 'Đang tính tốc độ bán, xu hướng, tồn an toàn…', 'Đang đối chiếu đánh giá & đơn hàng…', 'Đang soạn khuyến nghị…'];
  const last = [...msgs].reverse().find((m) => m.role === 'user');
  return (
    <div className="grid gap-4 lg:grid-cols-[260px_1fr]">
      <aside className="space-y-3 lg:sticky lg:top-36 lg:h-fit">
        <button type="button" className="btn-ghost w-full" onClick={() => { setMsgs([]); setConvId(undefined); }}><MessageSquarePlus size={16} aria-hidden /> Cuộc trò chuyện mới</button>
        <div className="card p-4"><h2 className="mb-2 text-sm font-semibold">Lịch sử</h2>{convs.data?.items.length ? <ul className="space-y-1">{convs.data.items.map((c: any) => <li key={c.id}><button type="button" onClick={() => open(c.id)} className={`w-full truncate rounded-lg px-2 py-1.5 text-left text-sm hover:bg-cream ${c.id === convId ? 'bg-brand-soft' : ''}`}>{c.title}</button></li>)}</ul> : <p className="text-xs text-ink-mute">Chưa có cuộc trò chuyện.</p>}</div>
        <div className="card p-4 text-xs text-ink-soft"><b className="flex items-center gap-1 text-ink"><Cpu size={14} aria-hidden /> Trợ lý làm việc thế nào</b><ul className="mt-2 list-disc space-y-1 pl-4"><li>Tự chọn và chạy công cụ phân tích: tồn kho, lịch sử bán 90 ngày, đơn hàng, đánh giá, giá đối thủ, nguyên nhân doanh thu tăng/giảm.</li><li>Gửi ảnh sản phẩm: AI viết tiêu đề, mô tả, thuộc tính và kiểm tra từ ngữ vi phạm — bạn chỉ cần sửa và xác nhận.</li><li>Mọi con số do máy chủ tính; AI chỉ giải thích và đề xuất.</li><li>Không tự đổi giá, tồn kho hay đặt hàng nhà cung cấp.</li><li>Khi AI tạm không khả dụng, hệ thống vẫn trả lời bằng chế độ phân tích tự động.</li></ul></div>
      </aside>
      <section className="card flex min-h-[72vh] flex-col" aria-label="Trò chuyện với Trợ lý AI người bán" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); void attach(e.dataTransfer.files?.[0]); }}>
        <header className="flex items-center gap-3 border-b border-line p-4"><span className="grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br from-[#0b74c4] to-[#7a4fa3] text-white"><Bot size={20} aria-hidden /></span><div><h2 className="text-lg font-bold leading-tight">Trợ lý AI người bán</h2><p className="text-xs text-ink-mute">Phân tích tồn kho · dự báo nhập hàng · doanh thu · đơn hàng · đánh giá</p></div></header>
        <div className="flex-1 space-y-5 overflow-y-auto p-4" role="log" aria-live="polite">
          {!msgs.length && (
            <div className="py-4"><p className="text-xl font-bold">Chào chủ shop! Hôm nay cần phân tích gì?</p><p className="mt-1 text-sm text-ink-soft">Nhập câu hỏi bằng tiếng Việt tự nhiên. Gợi ý:</p>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">{SELLER_SUGGESTIONS.map((s) => <button key={s} type="button" className="rounded-xl border border-line bg-white p-3 text-left text-sm text-ink-soft transition hover:border-brand hover:text-brand" onClick={() => (s.startsWith('📷') ? file.current?.click() : send(s, null))}>{s}</button>)}</div></div>)}
          {msgs.map((m) => m.role === 'user' ? (
            <div key={m.id} className="flex justify-end"><div className="max-w-[80%] space-y-2 rounded-2xl rounded-br-sm bg-brand px-4 py-2.5 text-sm text-white">{m.image && <img src={m.image} alt="Ảnh sản phẩm bạn đã gửi" className="max-h-48 rounded-lg border border-white/30" />}<p>{m.content}</p></div></div>
          ) : m.error ? (
            <div key={m.id} className="rounded-xl border border-danger/30 bg-danger-soft p-3 text-sm text-danger" role="alert"><b>Có lỗi xảy ra.</b> {m.content}{m.error.retryable && last && <button type="button" className="btn-ghost ml-2 !py-1" onClick={() => send(last.content, null)}><RefreshCw size={13} aria-hidden /> Thử lại</button>}</div>
          ) : (
            <div key={m.id} className="space-y-2">
              {m.steps && m.steps.length > 0 && <div className="rounded-xl bg-cream px-3 py-2 text-xs text-ink-soft"><p className="mb-1 font-semibold text-ink">Các bước trợ lý đã làm</p><ol className="space-y-0.5">{m.steps.map((s, i) => <li key={i} className="flex items-start gap-1.5">{s.ok ? <CheckCircle2 size={13} className="mt-px shrink-0 text-[#047857]" aria-hidden /> : <AlertTriangle size={13} className="mt-px shrink-0 text-warn" aria-hidden />}{s.label}</li>)}</ol></div>}
              {m.mode === 'rules' && <p className="text-xs text-warn">Chế độ phân tích tự động{m.fallbackReason ? ` (${FALLBACK_NOTE[m.fallbackReason] || 'AI tạm không khả dụng'})` : ''} — câu trả lời được soạn trực tiếp từ số liệu, không qua mô hình ngôn ngữ.</p>}
              <div className="prose-chat prose-seller rounded-2xl rounded-bl-sm border border-line bg-white px-4 py-3 text-sm leading-relaxed"><ReactMarkdown remarkPlugins={[remarkGfm]}>{m.content}</ReactMarkdown></div>
              {m.cards?.map((c, i) => <SellerChatCard key={i} card={c} onOpenProduct={openProduct} />)}
            </div>))}
          {busy && <div className="flex items-center gap-2 text-sm text-ink-soft" role="status"><Loader2 size={16} className="animate-spin" aria-hidden /> {PHASES[Math.min(phase, PHASES.length - 1)]}</div>}
          <div ref={end} />
        </div>
        {image && <div className="flex items-center gap-3 border-t border-line bg-cream px-3 py-2"><img src={image.preview} alt="Ảnh sẽ gửi" className="h-14 w-14 rounded-lg border border-line object-cover" /><p className="flex-1 text-xs text-ink-soft">Ảnh sản phẩm đã sẵn sàng. Bấm Gửi để AI tự viết nội dung niêm yết (có thể nhắn thêm tên, giá, ghi chú).</p><button type="button" className="btn-ghost !p-1.5" onClick={() => setImage(null)} aria-label="Bỏ ảnh"><X size={16} /></button></div>}
        {imgErr && <p className="border-t border-line bg-danger-soft px-3 py-2 text-sm text-danger" role="alert">{imgErr}</p>}
        <form onSubmit={(e) => { e.preventDefault(); void send(text); }} className="flex gap-2 border-t border-line p-3">
          <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" aria-label="Chọn ảnh sản phẩm" onChange={(e) => { void attach(e.target.files?.[0]); e.target.value = ''; }} />
          <button type="button" className="btn-ghost !px-3" onClick={() => file.current?.click()} aria-label="Đính kèm ảnh sản phẩm" title="Đính kèm ảnh sản phẩm (hoặc dán Ctrl+V)"><ImagePlus size={18} aria-hidden /></button>
          <label className="sr-only" htmlFor="seller-chat">Câu hỏi cho trợ lý</label>
          <input id="seller-chat" className="input" value={text} maxLength={1500} onChange={(e) => setText(e.target.value)} onPaste={(e) => { const f = [...e.clipboardData.files].find((x) => x.type.startsWith('image/')); if (f) { e.preventDefault(); void attach(f); } }} placeholder="Hỏi về tồn kho, doanh thu… hoặc gửi ảnh sản phẩm để AI viết mô tả" autoComplete="off" />
          <button className="btn-primary" disabled={busy || (!text.trim() && !image)} aria-label="Gửi"><Send size={16} aria-hidden /> <span className="hidden sm:inline">Gửi</span></button>
        </form>
      </section>
    </div>
  );
}
