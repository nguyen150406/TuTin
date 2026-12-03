"use client";

import { useEffect, useRef, useState } from "react";
import type { OverviewData } from "@/lib/ban-hang/api-types";
import { Delta, dm, vndShort } from "./ui";

/** Chiều rộng thật (px) của khung chứa biểu đồ: vẽ SVG đúng số px này để chữ và chiều cao không phóng to khi khung giãn ra
 *  (vd. đóng trợ lý AI), chỉ có chiều ngang dài thêm. */
export function useWidth<T extends HTMLElement>(fallback: number) {
  const ref = useRef<T>(null);
  const [w, setW] = useState(fallback);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

// Biểu đồ xu hướng kiểu trang phân tích của Seller Center: hàng ô chỉ số (bấm để đổi chỉ số), lọc theo sàn,
// một đường cong màu thương hiệu cho kỳ này + nét đứt xám cho kỳ trước; rê chuột → đường dọc + so sánh hai kỳ.

type Trend = OverviewData["trend"];
type Metric = "revenue" | "orders" | "net" | "profit";
type M = Trend[number]["all"];

const METRICS: { key: Metric; label: string; money: boolean }[] = [
  { key: "revenue", label: "Doanh thu", money: true },
  { key: "orders", label: "Đơn hàng", money: false },
  { key: "net", label: "Thực nhận sau phí", money: true },
  { key: "profit", label: "Lãi gộp", money: true },
];

const BRAND = "#005a9c";
const PREV = "#a9b6c6";
const GRID = "#eef1f5";
const MUTED = "#66727c"; // = --color-ink-mute

const niceMax = (max: number) => {
  const p = 10 ** Math.floor(Math.log10(Math.max(1, max)));
  return ([1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((s) => max / p <= s) ?? 10) * p;
};

/** Đường cong đơn điệu (Fritsch–Carlson): mềm như các sàn vẽ nhưng không vọt quá điểm thật. */
function monotonePath(pts: [number, number][]) {
  const n = pts.length;
  if (n < 2) return n ? `M${pts[0][0]},${pts[0][1]}` : "";
  const dx = pts.slice(1).map((p, i) => p[0] - pts[i][0]);
  const sl = pts.slice(1).map((p, i) => (p[1] - pts[i][1]) / dx[i]);
  const m = pts.map((_, i) => (i === 0 ? sl[0] : i === n - 1 ? sl[n - 2] : sl[i - 1] * sl[i] <= 0 ? 0 : (sl[i - 1] + sl[i]) / 2));
  for (let i = 0; i < n - 1; i++) {
    if (sl[i] === 0) {
      m[i] = m[i + 1] = 0;
      continue;
    }
    const a = m[i] / sl[i];
    const b = m[i + 1] / sl[i];
    const h = a * a + b * b;
    if (h > 9) {
      const t = 3 / Math.sqrt(h);
      m[i] = t * a * sl[i];
      m[i + 1] = t * b * sl[i];
    }
  }
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3;
    d += `C${pts[i][0] + h},${pts[i][1] + m[i] * h} ${pts[i + 1][0] - h},${pts[i + 1][1] - m[i + 1] * h} ${pts[i + 1][0]},${pts[i + 1][1]}`;
  }
  return d;
}

const pick = (t: Trend[number], ch: string, prev: boolean): M | undefined => (ch ? (prev ? t.prev_ch : t.ch)[ch as keyof Trend[number]["ch"]] : prev ? t.prev_all : t.all);
const val = (m: M | undefined, k: Metric) => (m ? m[k] : 0);
const total = (trend: Trend, ch: string, prev: boolean, k: Metric) => {
  let s = 0;
  for (const t of trend) {
    const v = val(pick(t, ch, prev), k);
    if (v == null) return null;
    s += v;
  }
  return s;
};
const changePct = (a: number | null, b: number | null) => (a == null || b == null || !b ? null : Math.round(((a - b) / Math.abs(b)) * 1000) / 10);

export function TrendChart({ trend, channels, days }: { trend: Trend; channels: { channel: string; name: string }[]; days: number }) {
  const [metric, setMetric] = useState<Metric>("revenue");
  const [ch, setCh] = useState("");
  const [hover, setHover] = useState<number | null>(null);
  const fmt = (v: number) => (METRICS.find((x) => x.key === metric)!.money ? vndShort(v) : v.toLocaleString("vi-VN"));

  const [box, W] = useWidth<HTMLElement>(760);
  const H = 260;
  const padL = 50;
  const padR = 12;
  const padT = 14;
  const padB = 26;
  const cur = trend.map((t) => val(pick(t, ch, false), metric));
  const prev = trend.map((t) => val(pick(t, ch, true), metric));
  const nums = [...cur, ...prev].map((v) => v ?? 0);
  const hi = niceMax(Math.max(1, ...nums));
  const lo = Math.min(0, ...nums) < 0 ? -niceMax(-Math.min(...nums)) : 0;
  const n = trend.length;
  const x = (i: number) => padL + (n <= 1 ? 0 : (i / (n - 1)) * (W - padL - padR));
  const y = (v: number) => padT + (H - padT - padB) * (1 - (v - lo) / (hi - lo));
  const ptsCur = cur.map((v, i) => [x(i), y(v ?? 0)] as [number, number]);
  const ptsPrev = prev.map((v, i) => [x(i), y(v ?? 0)] as [number, number]);
  const line = monotonePath(ptsCur);
  const area = n ? `${line}L${x(n - 1)},${y(Math.max(0, lo))}L${x(0)},${y(Math.max(0, lo))}Z` : "";
  const ticks = [lo, ...[0.5, 1].map((t) => lo + (hi - lo) * t)].filter((v, i, a) => a.indexOf(v) === i);
  if (lo < 0 && !ticks.includes(0)) ticks.push(0);
  const step = Math.ceil(n / 7);
  const h = hover != null ? trend[hover] : null;
  const chName = channels.find((c) => c.channel === ch)?.name;
  const slotW = (W - padL - padR) / Math.max(1, n - 1);

  return (
    <section className="card overflow-hidden">
      <div className="grid grid-cols-2 border-b border-line @3xl:grid-cols-4" role="tablist" aria-label="Chọn chỉ số">
        {METRICS.map((m) => {
          const a = total(trend, ch, false, m.key);
          const b = total(trend, ch, true, m.key);
          const on = metric === m.key;
          return (
            <button
              key={m.key}
              type="button"
              role="tab"
              aria-selected={on}
              disabled={a == null}
              onClick={() => setMetric(m.key)}
              className={`relative border-line px-5 py-4 text-left transition not-last:border-r disabled:cursor-not-allowed ${on ? "bg-brand-soft/60" : "hover:bg-cream"}`}
            >
              {on && <span className="absolute inset-x-0 top-0 h-[3px] bg-brand" aria-hidden />}
              <span className={`block text-xs font-semibold ${on ? "text-brand" : "text-ink-mute"}`}>{m.label}</span>
              <span className="mt-1 block text-[22px] leading-tight font-extrabold text-ink">{a == null ? "—" : m.money ? vndShort(a) : a.toLocaleString("vi-VN")}</span>
              <span className="mt-0.5 block text-xs">{a == null ? <span className="text-ink-mute">thiếu giá vốn</span> : <Delta pct={changePct(a, b)} />}</span>
            </button>
          );
        })}
      </div>

      <div className="p-5 pt-4">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Lọc theo sàn">
            {[{ channel: "", name: "Tất cả sàn" }, ...channels].map((c) => (
              <button key={c.channel} type="button" aria-pressed={ch === c.channel} onClick={() => setCh(c.channel)} className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${ch === c.channel ? "border-brand bg-brand text-white" : "border-line bg-white text-ink-soft hover:border-brand/40 hover:text-brand"}`}>
                {c.name}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-4 text-xs text-ink-soft">
            <span className="flex items-center gap-1.5">
              <svg width="18" height="6" aria-hidden>
                <line x1="1" x2="17" y1="3" y2="3" stroke={BRAND} strokeWidth="2.5" strokeLinecap="round" />
              </svg>
              {days} ngày gần nhất
            </span>
            <span className="flex items-center gap-1.5">
              <svg width="18" height="6" aria-hidden>
                <line x1="1" x2="17" y1="3" y2="3" stroke={PREV} strokeWidth="2" strokeDasharray="4 3" />
              </svg>
              {days} ngày trước đó
            </span>
          </div>
        </div>

        <figure ref={box} className="relative" onMouseLeave={() => setHover(null)}>
          <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="block" role="img" aria-label={`${METRICS.find((m) => m.key === metric)!.label} theo ngày${chName ? ` trên ${chName}` : ""}, so với kỳ trước`}>
            <defs>
              <linearGradient id="trend-wash" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0" stopColor={BRAND} stopOpacity="0.16" />
                <stop offset="1" stopColor={BRAND} stopOpacity="0" />
              </linearGradient>
            </defs>
            {ticks.map((t) => (
              <g key={t}>
                <line x1={padL} x2={W - padR} y1={y(t)} y2={y(t)} stroke={t === 0 ? "#d5dbe3" : GRID} />
                <text x={padL - 8} y={y(t) + 4} textAnchor="end" fontSize={11} fill={MUTED}>
                  {fmt(t).replace(/,0(?=\s|$)/, "")}
                </text>
              </g>
            ))}
            {trend.map((t, i) =>
              i % step === 0 ? (
                <text key={t.date} x={x(i)} y={H - 6} textAnchor={i === 0 ? "start" : "middle"} fontSize={11} fill={MUTED}>
                  {dm(t.date)}
                </text>
              ) : null,
            )}
            <path d={area} fill="url(#trend-wash)" />
            <path d={monotonePath(ptsPrev)} fill="none" stroke={PREV} strokeWidth={2} strokeDasharray="5 4" strokeLinecap="round" />
            <path d={line} fill="none" stroke={BRAND} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
            {hover != null && (
              <g pointerEvents="none">
                <line x1={x(hover)} x2={x(hover)} y1={padT} y2={H - padB} stroke="#c3cedb" strokeWidth={1} />
                <circle cx={ptsPrev[hover][0]} cy={ptsPrev[hover][1]} r={4} fill="#fff" stroke={PREV} strokeWidth={2} />
                <circle cx={ptsCur[hover][0]} cy={ptsCur[hover][1]} r={5} fill={BRAND} stroke="#fff" strokeWidth={2} />
              </g>
            )}
            {trend.map((t, i) => (
              <rect key={t.date} x={x(i) - slotW / 2} y={padT} width={slotW} height={H - padT - padB} fill="transparent" onMouseEnter={() => setHover(i)} />
            ))}
          </svg>
          {h && hover != null && (
            <div className={`pointer-events-none absolute top-2 z-10 min-w-52 rounded-xl bg-white px-3 py-2 text-xs shadow-[0_10px_30px_-12px_rgba(16,40,70,.45)] ring-1 ring-black/5 ${x(hover) / W > 0.6 ? "-translate-x-[calc(100%+14px)]" : "translate-x-[14px]"}`} style={{ left: `${(x(hover) / W) * 100}%` }}>
              <p className="mb-1 font-semibold text-ink-mute">
                {METRICS.find((m) => m.key === metric)!.label}
                {chName ? ` · ${chName}` : ""}
              </p>
              <p className="flex items-center justify-between gap-4">
                <span className="flex items-center gap-1.5 text-ink-soft">
                  <span className="h-2 w-2 rounded-full" style={{ background: BRAND }} aria-hidden /> {dm(h.date)}
                </span>
                <b className="text-sm text-ink tabular-nums">{cur[hover] == null ? "—" : fmt(cur[hover]!)}</b>
              </p>
              <p className="mt-0.5 flex items-center justify-between gap-4">
                <span className="flex items-center gap-1.5 text-ink-mute">
                  <span className="h-2 w-2 rounded-full border-2" style={{ borderColor: PREV }} aria-hidden /> {dm(h.prev_date)}
                </span>
                <span className="text-ink-soft tabular-nums">{prev[hover] == null ? "—" : fmt(prev[hover]!)}</span>
              </p>
              <p className="mt-1 border-t border-line pt-1">
                <Delta pct={changePct(cur[hover], prev[hover])} suffix="so với cùng ngày kỳ trước" />
              </p>
            </div>
          )}
        </figure>
      </div>
    </section>
  );
}
