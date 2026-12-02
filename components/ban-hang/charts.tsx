"use client";

import { useState } from "react";
import { channelColor, dm } from "./ui";

// Biểu đồ SVG tự vẽ (chuyển từ TrustMart): lưới mờ, nhãn ngày thưa, tooltip khi rê chuột.

const niceMax = (max: number) => {
  const p = 10 ** Math.floor(Math.log10(Math.max(1, max)));
  const m = max / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p;
};

type Row = { date: string; [ch: string]: number | string | undefined };

/** Cột chồng doanh thu theo ngày, mỗi màu một sàn. */
export function StackedBars({ data, channels, label, format, height = 200 }: { data: Row[]; channels: { channel: string; name: string }[]; label: string; format: (v: number) => string; height?: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 720;
  const H = height;
  const padL = 60;
  const padB = 22;
  const padT = 10;
  const totals = data.map((d) => channels.reduce((s, c) => s + (Number(d[c.channel]) || 0), 0));
  const nice = niceMax(Math.max(1, ...totals));
  const n = data.length;
  const bw = (W - padL) / Math.max(1, n);
  const gap = Math.min(3, bw * 0.25);
  const y = (v: number) => padT + (H - padT - padB) * (1 - v / nice);
  const step = Math.ceil(n / 7);
  const h = hover != null ? data[hover] : null;
  return (
    <figure className="relative" aria-label={label}>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`${label}: cao nhất ${format(Math.max(0, ...totals))}`} onMouseLeave={() => setHover(null)}>
        {[0, 0.5, 1].map((t) => (
          <g key={t}>
            <line x1={padL} x2={W} y1={y(t * nice)} y2={y(t * nice)} stroke="#eceef2" strokeWidth={1} />
            <text x={padL - 6} y={y(t * nice) + 4} textAnchor="end" fontSize={11} fill="#7b8791">
              {format(t * nice)}
            </text>
          </g>
        ))}
        {data.map((d, i) => {
          const x = padL + i * bw + gap / 2;
          const w = Math.max(1, bw - gap);
          let acc = 0;
          return (
            <g key={d.date} onMouseEnter={() => setHover(i)} opacity={hover == null || hover === i ? 1 : 0.55}>
              <rect x={padL + i * bw} y={padT} width={bw} height={H - padT - padB} fill="transparent" />
              {channels.map((c) => {
                const v = Number(d[c.channel]) || 0;
                if (!v) return null;
                const top = y(acc + v);
                const bottom = y(acc);
                acc += v;
                return <rect key={c.channel} x={x} y={top} width={w} height={Math.max(0.5, bottom - top)} fill={channelColor(c.channel)} />;
              })}
              {i % step === 0 && (
                <text x={padL + i * bw + bw / 2} y={H - 6} textAnchor="middle" fontSize={11} fill="#7b8791">
                  {dm(d.date)}
                </text>
              )}
            </g>
          );
        })}
        <line x1={padL} x2={W} y1={H - padB} y2={H - padB} stroke="#c9ced6" strokeWidth={1} />
      </svg>
      {h && hover != null && (
        <div className="pointer-events-none absolute top-0 z-10 min-w-36 -translate-x-1/2 rounded-lg bg-ink px-2.5 py-1.5 text-xs text-white shadow-lg" style={{ left: `${Math.min(88, Math.max(12, ((padL + hover * bw + bw / 2) / W) * 100))}%` }}>
          <b>{dm(h.date)}</b> · {format(totals[hover])}
          {channels.map((c) =>
            Number(h[c.channel]) ? (
              <span key={c.channel} className="mt-0.5 flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full" style={{ background: channelColor(c.channel) }} />
                {c.name}: {format(Number(h[c.channel]))}
              </span>
            ) : null,
          )}
        </div>
      )}
      <figcaption className="mt-2 flex flex-wrap gap-3 text-xs text-ink-soft">
        {channels.map((c) => (
          <span key={c.channel} className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm" style={{ background: channelColor(c.channel) }} aria-hidden /> {c.name}
          </span>
        ))}
      </figcaption>
    </figure>
  );
}

/** Thanh ngang tỉ trọng (vd tỉ trọng doanh thu theo sàn). */
export function ShareBar({ parts }: { parts: { key: string; value: number; label: string }[] }) {
  const total = parts.reduce((s, p) => s + p.value, 0) || 1;
  return (
    <div className="flex h-3 w-full overflow-hidden rounded-full bg-cream" role="img" aria-label={parts.map((p) => `${p.label} ${Math.round((p.value / total) * 100)}%`).join(", ")}>
      {parts.map((p) => (
        <span key={p.key} style={{ width: `${(p.value / total) * 100}%`, background: channelColor(p.key) }} title={`${p.label}: ${Math.round((p.value / total) * 100)}%`} />
      ))}
    </div>
  );
}
