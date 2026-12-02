import { Link } from 'react-router-dom';
import { AlertOctagon, AlertTriangle, BadgeCheck, CircleHelp, FlaskConical, Loader2, PackageOpen, ShieldAlert, ShieldCheck, ShieldQuestion, Star, Store, Truck } from 'lucide-react';
import type { ReactNode } from 'react';
import { BAND_META, VERIFY_LABEL, vnd, discountPct } from '../lib/format';

export const TONE: Record<string, string> = {
  trust: 'bg-trust-soft text-trust-dark border-trust/30', warn: 'bg-warn-soft text-warn border-warn/30', danger: 'bg-danger-soft text-danger border-danger/30',
  crit: 'bg-crit-soft text-crit border-crit/40', info: 'bg-info-soft text-info border-info/30', ink: 'bg-cream text-ink-soft border-line',
};
const BAND_ICON: Record<string, typeof ShieldCheck> = { LOW: ShieldCheck, MEDIUM: AlertTriangle, HIGH: ShieldAlert, CRITICAL: AlertOctagon, INSUFFICIENT_EVIDENCE: CircleHelp };

export function RiskBadge({ band, score, size = 'md' }: { band: string; score?: number; size?: 'sm' | 'md' }) {
  const m = BAND_META[band] || BAND_META.INSUFFICIENT_EVIDENCE; const Icon = BAND_ICON[band] || CircleHelp;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-semibold ${size === 'sm' ? 'text-xs' : 'text-sm'} ${TONE[m.tone]}`} title={m.desc}>
      <Icon size={size === 'sm' ? 14 : 16} aria-hidden /> {m.label}{score != null && <span className="font-normal opacity-80">· chỉ số {score}/100</span>}
    </span>
  );
}

export function VerifyBadge({ status }: { status?: string }) {
  if (!status) return null;
  const tone = status === 'VERIFIED' ? 'info' : status === 'PENDING' ? 'warn' : 'ink';
  const Icon = status === 'VERIFIED' ? BadgeCheck : status === 'PENDING' ? ShieldQuestion : CircleHelp;
  return <span className={`chip border ${TONE[tone]}`}><Icon size={13} aria-hidden /> {VERIFY_LABEL[status] || status}</span>;
}

export function DemoBadge({ className = '' }: { className?: string }) {
  return <span className={`chip border border-info/30 bg-info-soft text-info ${className}`} title="Dữ liệu mô phỏng — không phải sản phẩm, người bán hay đánh giá thật"><FlaskConical size={12} aria-hidden /> Dữ liệu mô phỏng</span>;
}

export function Stars({ value, count }: { value: number; count?: number }) {
  return (
    <span className="inline-flex items-center gap-1 text-sm" aria-label={`${value} trên 5 sao`}>
      <Star size={13} className="fill-amber-400 text-amber-400" aria-hidden /> <b className="font-semibold text-ink-soft">{value ? value.toFixed(1) : '—'}</b>
      {count != null && <span className="text-ink-mute">({count})</span>}
    </span>
  );
}

export const fmtSold = (n: number) => (n >= 10000 ? `${Math.round(n / 1000)}k` : n >= 1000 ? `${(n / 1000).toFixed(1).replace('.', ',')}k` : String(n));
export const vndS = (n?: number | null) => (n == null ? '—' : `₫${Math.round(n).toLocaleString('vi-VN')}`);

export function Price({ price, original, size = 'md' }: { price: number; original?: number; size?: 'md' | 'lg' }) {
  const d = discountPct(price, original);
  return (
    <span className="inline-flex flex-wrap items-baseline gap-2">
      {d > 0 && <s className="text-sm text-ink-mute">{vnd(original)}</s>}
      <b className={`${size === 'lg' ? 'text-3xl' : 'text-lg'} font-bold text-price`}>{vnd(price)}</b>
      {d > 0 && <span className="rounded-full bg-gradient-to-r from-[#ff7a59] to-[#f43f5e] px-2 py-0.5 text-xs font-bold text-white">-{d}%</span>}
    </span>
  );
}

export function Spinner({ label = 'Đang tải…' }: { label?: string }) {
  return <div className="flex items-center justify-center gap-2 py-16 text-ink-soft" role="status"><Loader2 className="animate-spin" size={18} aria-hidden /> {label}</div>;
}

export function ErrorBox({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const e = error as { message?: string; retryable?: boolean };
  return (
    <div className="rounded-2xl bg-danger-soft p-4 text-sm text-danger ring-1 ring-danger/20" role="alert">
      <b>Có lỗi xảy ra.</b> {e?.message || 'Vui lòng thử lại.'}
      {onRetry && <button className="btn-ghost ml-3 !py-1.5" onClick={onRetry}>Thử lại</button>}
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="card flex flex-col items-center p-10 text-center"><span className="mb-3 grid h-16 w-16 place-items-center rounded-3xl bg-brand-soft text-brand"><PackageOpen size={30} aria-hidden /></span><p className="text-lg font-bold">{title}</p><div className="mt-1 text-sm text-ink-soft">{children}</div></div>;
}

export function PageTitle({ children, sub }: { children: ReactNode; sub?: ReactNode }) {
  return <div className="mb-5"><h1 className="text-2xl font-extrabold tracking-tight md:text-[28px]">{children}</h1>{sub && <p className="mt-1 text-sm text-ink-soft">{sub}</p>}</div>;
}

export function ProductCard({ p }: { p: any }) {
  // one card = ONE seller's offer of ONE product (own price, sold count, rating)
  const verified = p.seller?.verificationStatus === 'VERIFIED';
  return (
    <Link to={`/item/${p.id}`} className="group flex flex-col overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-black/[.04] transition duration-200 hover:-translate-y-1 hover:shadow-lift hover:ring-brand/30">
      <div className="relative aspect-square overflow-hidden bg-cream">
        <img src={p.imageUrl} alt={p.name} loading="lazy" className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.04]" onError={(e) => { (e.target as HTMLImageElement).src = `/api/v1/img/${p.sku}.svg`; }} />
        {p.discountPct > 0 && <span className="absolute right-2 top-2 rounded-full bg-gradient-to-r from-[#ff7a59] to-[#f43f5e] px-2 py-0.5 text-[11px] font-bold text-white shadow-sm">-{p.discountPct}%</span>}
        {verified && <span className="absolute left-2 top-2 flex items-center gap-1 rounded-full bg-white/90 px-2 py-0.5 text-[10px] font-semibold text-brand shadow-sm backdrop-blur"><BadgeCheck size={12} aria-hidden /> Xác minh</span>}
        <span className="absolute bottom-2 left-2 rounded-full bg-black/45 px-1.5 py-px text-[10px] text-white backdrop-blur" title="Dữ liệu mô phỏng — không phải sản phẩm, người bán hay đánh giá thật">Mô phỏng</span>
      </div>
      <div className="flex flex-1 flex-col gap-1.5 p-3">
        <h3 className="line-clamp-2 min-h-[2.5rem] text-[13px] leading-snug text-ink">{p.name}</h3>
        <div className="flex flex-wrap gap-1">{p.shippingFeeVnd === 0 && <span className="inline-flex items-center gap-0.5 rounded-md bg-[#e7f8f1] px-1.5 py-px text-[10px] font-semibold text-[#047857]"><Truck size={10} aria-hidden /> Freeship</span>}{p.discountPct >= 20 && <span className="rounded-md bg-[#fff1ec] px-1.5 py-px text-[10px] font-semibold text-[#c2410c]">Giá sốc</span>}</div>
        <b className="truncate text-[17px] font-bold text-price">{vndS(p.priceVnd)}</b>
        <div className="flex items-center justify-between gap-1 text-[11px] text-ink-mute"><Stars value={p.avgRating} count={p.reviewCount} /><span className="whitespace-nowrap">Đã bán {fmtSold(p.soldCount || 0)}</span></div>
        <div className="mt-auto flex min-w-0 items-center gap-1 pt-1 text-[11px] text-ink-mute"><Store size={11} className="shrink-0" aria-hidden /><span className="truncate">{p.seller?.name}</span></div>
      </div>
    </Link>
  );
}

export function SourceNotice() {
  return <p className="text-xs text-ink-mute">Sản phẩm, người bán, đánh giá và đơn hàng trong TrustMart là <b>dữ liệu mô phỏng</b> với thương hiệu hư cấu; không liên kết với bất kỳ sàn thương mại điện tử nào.</p>;
}
