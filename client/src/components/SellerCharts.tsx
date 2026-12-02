import { useState } from 'react';
import { AlertOctagon, AlertTriangle, CheckCircle2, CircleDashed, PackageX, PauseCircle, Warehouse, Star } from 'lucide-react';
import { TONE } from './ui';

export const vndShort = (n: number) => (n >= 1e9 ? `${(n / 1e9).toFixed(1).replace('.', ',')} tỷ` : n >= 1e6 ? `${(n / 1e6).toFixed(1).replace('.', ',')} tr` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : String(n));
export const dm = (iso?: string | null) => (iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : iso || '—');
export const dec = (x?: number | null) => (x == null ? '—' : x.toLocaleString('vi-VN', { maximumFractionDigits: 1 }));

/** Single-series daily bar chart with a recessive grid and a per-bar hover tooltip. */
export function BarSeries({ data, value, label, format = (v) => String(v), height = 180, unit = '' }: {
  data: { date: string }[]; value: (d: any) => number; label: string; format?: (v: number) => string; height?: number; unit?: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 720; const H = height; const padL = 60; const padB = 22; const padT = 10;
  const vals = data.map(value); const max = Math.max(1, ...vals);
  const nice = (() => { const p = 10 ** Math.floor(Math.log10(max)); const m = max / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p; })();
  const n = data.length; const bw = (W - padL) / n; const gap = Math.min(2, bw * 0.25);
  const y = (v: number) => padT + (H - padT - padB) * (1 - v / nice);
  const ticks = [0, 0.5, 1].map((t) => t * nice);
  const step = Math.ceil(n / 6);
  const h = hover != null ? data[hover] : null;
  return (
    <figure className="relative" aria-label={label}>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`${label}: cao nhất ${format(max)}`} onMouseLeave={() => setHover(null)}>
        {ticks.map((t) => <g key={t}><line x1={padL} x2={W} y1={y(t)} y2={y(t)} stroke="#eceef2" strokeWidth={1} /><text x={padL - 6} y={y(t) + 4} textAnchor="end" fontSize={11} fill="#7b8791">{format(t)}</text></g>)}
        {data.map((d, i) => {
          const v = vals[i]; const top = y(v); const x = padL + i * bw + gap / 2; const w = Math.max(1, bw - gap); const bh = H - padB - top;
          return (
            <g key={d.date} onMouseEnter={() => setHover(i)}>
              <rect x={padL + i * bw} y={padT} width={bw} height={H - padT - padB} fill="transparent" />
              {v > 0 && <path d={bh > 4 ? `M${x},${H - padB} V${top + 3} q0,-3 3,-3 h${w - 6 > 0 ? w - 6 : 0} q3,0 3,3 V${H - padB} Z` : `M${x},${H - padB} v${-bh} h${w} v${bh} Z`} fill={hover === i ? '#1B365D' : '#005A9C'} opacity={hover == null || hover === i ? 1 : 0.55} />}
              {i % step === 0 && <text x={padL + i * bw + bw / 2} y={H - 6} textAnchor="middle" fontSize={11} fill="#7b8791">{dm(d.date)}</text>}
            </g>
          );
        })}
        <line x1={padL} x2={W} y1={H - padB} y2={H - padB} stroke="#c9ced6" strokeWidth={1} />
      </svg>
      {h && hover != null && (
        <div className="pointer-events-none absolute top-0 z-10 -translate-x-1/2 rounded-lg bg-ink px-2.5 py-1.5 text-xs text-white shadow-lg" style={{ left: `${((padL + hover * bw + bw / 2) / W) * 100}%` }}>
          <b>{dm(h.date)}</b> · {format(vals[hover])}{unit}
        </div>
      )}
    </figure>
  );
}

/** Tiny 14-day sparkline of units sold (decorative; the table cell next to it carries the number). */
export function Spark({ values }: { values: number[] }) {
  const max = Math.max(1, ...values); const w = 70; const h = 22;
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden className="shrink-0">
      {values.map((v, i) => { const bh = Math.max(v ? 2 : 0, (v / max) * (h - 2)); return <rect key={i} x={i * (w / values.length) + 0.5} y={h - bh} width={w / values.length - 1.5} height={bh} rx={1} fill="#005A9C" opacity={0.75} />; })}
    </svg>
  );
}

/** 5★→1★ distribution as horizontal bars, each row clickable to filter. */
export function RatingBars({ dist, active, onPick }: { dist: Record<string, number>; active?: number | null; onPick?: (r: number | null) => void }) {
  const total = Object.values(dist).reduce((a, b) => a + b, 0) || 1;
  return (
    <div className="space-y-1.5">
      {[5, 4, 3, 2, 1].map((r) => {
        const n = dist[r] || 0; const Row = onPick ? 'button' : 'div';
        return (
          <Row key={r} {...(onPick ? { type: 'button' as const, onClick: () => onPick(active === r ? null : r), 'aria-pressed': active === r } : {})} className={`flex w-full items-center gap-2 rounded-lg px-1.5 py-0.5 text-left text-xs ${onPick ? 'hover:bg-cream' : ''} ${active === r ? 'bg-brand-soft' : ''}`}>
            <span className="flex w-8 items-center gap-0.5 font-semibold text-ink-soft">{r}<Star size={11} className="fill-amber-400 text-amber-400" aria-hidden /></span>
            <span className="h-2 flex-1 rounded-full bg-cream"><span className="block h-2 rounded-full bg-brand" style={{ width: `${(n / total) * 100}%` }} /></span>
            <span className="w-14 text-right tabular-nums text-ink-soft">{n} <span className="text-ink-mute">({Math.round((n / total) * 100)}%)</span></span>
          </Row>
        );
      })}
    </div>
  );
}

const STOCK: Record<string, { label: string; tone: string; Icon: typeof AlertTriangle }> = {
  OUT_OF_STOCK: { label: 'Hết hàng', tone: 'crit', Icon: PackageX }, CRITICAL: { label: 'Sắp hết', tone: 'danger', Icon: AlertOctagon },
  LOW: { label: 'Cần nhập', tone: 'warn', Icon: AlertTriangle }, OK: { label: 'Đủ hàng', tone: 'trust', Icon: CheckCircle2 },
  OVERSTOCK: { label: 'Tồn nhiều', tone: 'info', Icon: Warehouse }, NO_DEMAND: { label: 'Bán chậm', tone: 'ink', Icon: CircleDashed }, PAUSED: { label: 'Tạm dừng', tone: 'ink', Icon: PauseCircle },
};
export function StockBadge({ status, title }: { status: string; title?: string }) {
  const m = STOCK[status] || STOCK.OK;
  return <span className={`chip whitespace-nowrap border ${TONE[m.tone]}`} title={title}><m.Icon size={13} aria-hidden /> {m.label}</span>;
}

export function Delta({ pct, suffix = 'so với kỳ trước' }: { pct: number | null | undefined; suffix?: string }) {
  if (pct == null) return <span className="text-xs text-ink-mute">chưa có kỳ trước</span>;
  const up = pct >= 0;
  return <span className={`text-xs font-semibold ${up ? 'text-[#047857]' : 'text-danger'}`}>{up ? '▲' : '▼'} {Math.abs(pct).toLocaleString('vi-VN')}% <span className="font-normal text-ink-mute">{suffix}</span></span>;
}
