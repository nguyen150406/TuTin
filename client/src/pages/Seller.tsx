import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Bot, ShieldAlert } from 'lucide-react';
import { api } from '../lib/api';
import { useAsync } from '../lib/useAsync';
import { dateVi, pct, vnd } from '../lib/format';
import { DemoBadge, ErrorBox, RiskBadge, Spinner, Stars, VerifyBadge } from '../components/ui';
import { RiskReportView } from '../components/RiskReportView';

function Meter({ label, value, good }: { label: string; value: number; good: 'low' | 'high' }) {
  const bad = good === 'low' ? value > 0.1 : value < 0.6;
  return (
    <div><div className="flex justify-between text-sm"><span className="text-ink-soft">{label}</span><b className={bad ? 'text-danger' : ''}>{pct(value)}</b></div>
      <div className="mt-1 h-2 rounded-full bg-cream" role="img" aria-label={`${label}: ${pct(value)}`}><div className={`h-2 rounded-full ${bad ? 'bg-danger' : 'bg-trust'}`} style={{ width: `${Math.min(100, value * 100)}%` }} /></div></div>
  );
}

export default function Seller() {
  const { id } = useParams();
  const s = useAsync(() => api(`/sellers/${id}`), [id]);
  const [report, setReport] = useState<any>(null); const [busy, setBusy] = useState(false); const [err, setErr] = useState<unknown>(null);
  if (s.loading) return <Spinner />;
  if (s.error) return <ErrorBox error={s.error} onRetry={s.reload} />;
  const d = s.data;
  const analyze = async () => { setBusy(true); setErr(null); try { setReport(await api('/risk/analyze', { method: 'POST', body: { targetType: 'SELLER', targetId: id } })); } catch (e) { setErr(e); } finally { setBusy(false); } };
  return (
    <div className="space-y-8">
      <section className="card p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div><div className="flex flex-wrap items-center gap-2"><DemoBadge /><VerifyBadge status={d.verificationStatus} /></div>
            <h1 className="mt-3 font-display text-3xl font-bold">{d.displayName}</h1>
            <p className="mt-1 text-sm text-ink-soft">{d.code} · {d.sellerType === 'INDIVIDUAL' ? 'Cá nhân' : d.sellerType === 'SMALL_SHOP' ? 'Cửa hàng nhỏ' : d.sellerType === 'MALL' ? 'Mall' : 'Cửa hàng chính hãng'} · Tham gia {dateVi(d.joinedAt)} ({d.ageDays} ngày)</p>
            <p className="mt-2 flex items-center gap-3 text-sm"><Stars value={d.avgRating} count={d.reviewCount} /> <span>{d.completedOrderCount.toLocaleString('vi-VN')} đơn hoàn tất</span></p></div>
          <div className="flex flex-wrap gap-2"><button className="btn-primary" onClick={analyze} disabled={busy}><ShieldAlert size={16} aria-hidden /> {busy ? 'Đang phân tích…' : 'Phân tích rủi ro người bán'}</button>
            <Link className="btn-ghost" to={`/assistant?sellerId=${d.id}&prompt=${encodeURIComponent('Người bán này có đáng tin không? Giải thích bằng bằng chứng.')}`}><Bot size={16} aria-hidden /> Hỏi AI</Link></div>
        </div>
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4"><Meter label="Tỷ lệ hủy đơn" value={d.cancelRate} good="low" /><Meter label="Tỷ lệ hoàn tiền" value={d.refundRate} good="low" /><Meter label="Tỷ lệ khiếu nại" value={d.complaintRate} good="low" /><Meter label="Tỷ lệ phản hồi" value={d.responseRate} good="high" /></div>
      </section>
      {err ? <ErrorBox error={err} onRetry={analyze} /> : null}
      {report && <RiskReportView report={report} />}
      <section aria-labelledby="sl"><h2 id="sl" className="mb-3 font-display text-2xl font-bold">Sản phẩm đang bán ({d.listings.length})</h2>
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">{d.listings.slice(0, 24).map((l: any) => (
          <Link key={l.id} to={`/products/${l.product.id}`} className="card overflow-hidden transition hover:border-brand"><img src={l.product.imageUrl} alt="" className="aspect-square w-full object-cover" loading="lazy" /><div className="p-3"><p className="line-clamp-2 text-sm font-semibold">{l.product.name}</p><b className="text-price">{vnd(l.priceVnd)}</b></div></Link>))}</div>
      </section>
    </div>
  );
}
