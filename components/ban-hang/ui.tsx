"use client";

import { AlertOctagon, AlertTriangle, CheckCircle2, CircleDashed, ImageOff, Loader2, PackageOpen, PackageX, Warehouse } from "lucide-react";
import { useState, type ReactNode } from "react";

// Thành phần giao diện dùng chung của Kênh người bán – giữ nguyên kiểu TrustMart (class card / btn-* / chip / input trong .tm).

export const TONE: Record<string, string> = {
  trust: "bg-trust-soft text-trust-dark border-trust/30",
  warn: "bg-warn-soft text-warn border-warn/30",
  danger: "bg-danger-soft text-danger border-danger/30",
  crit: "bg-crit-soft text-crit border-crit/40",
  info: "bg-info-soft text-info border-info/30",
  ink: "bg-cream text-ink-soft border-line",
};

export const vnd = (n?: number | null) => (n == null ? "—" : `${Math.round(n).toLocaleString("vi-VN")}đ`);
export const vndShort = (n: number) =>
  Math.abs(n) >= 1e9 ? `${(n / 1e9).toFixed(1).replace(".", ",")} tỷ` : Math.abs(n) >= 1e6 ? `${(n / 1e6).toFixed(1).replace(".", ",")} tr` : Math.abs(n) >= 1e3 ? `${Math.round(n / 1e3)}k` : String(n);
export const dm = (iso?: string | null) => (iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : iso || "—");
export const dec = (x?: number | null) => (x == null ? "—" : x.toLocaleString("vi-VN", { maximumFractionDigits: 1 }));
export const dateTimeVi = (d: string | Date) => new Date(d).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", year: "numeric" });

export function Spinner({ label = "Đang tải…" }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-16 text-ink-soft" role="status">
      <Loader2 className="animate-spin" size={18} aria-hidden /> {label}
    </div>
  );
}

export function ErrorBox({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const e = error as { message?: string };
  return (
    <div className="rounded-2xl bg-danger-soft p-4 text-sm text-danger ring-1 ring-danger/20" role="alert">
      <b>Có lỗi xảy ra.</b> {e?.message || "Vui lòng thử lại."}
      {onRetry && (
        <button type="button" className="btn-ghost ml-3 !py-1.5" onClick={onRetry}>
          Thử lại
        </button>
      )}
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="card flex flex-col items-center p-10 text-center">
      <span className="mb-3 grid h-16 w-16 place-items-center rounded-3xl bg-brand-soft text-brand">
        <PackageOpen size={30} aria-hidden />
      </span>
      <p className="text-lg font-bold">{title}</p>
      <div className="mt-1 text-sm text-ink-soft">{children}</div>
    </div>
  );
}

export function Delta({ pct, suffix = "so với kỳ trước" }: { pct: number | null | undefined; suffix?: string }) {
  if (pct == null) return <span className="text-xs text-ink-mute">chưa có kỳ trước</span>;
  const up = pct >= 0;
  return (
    <span className={`text-xs font-semibold ${up ? "text-[#047857]" : "text-danger"}`}>
      {up ? "▲" : "▼"} {Math.abs(pct).toLocaleString("vi-VN")}% <span className="font-normal text-ink-mute">{suffix}</span>
    </span>
  );
}

export function Kpi({ label, value, sub, icon }: { label: string; value: ReactNode; sub?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="card p-4">
      <p className="flex items-center gap-1.5 text-xs text-ink-mute">
        {icon}
        {label}
      </p>
      <p className="mt-1 text-2xl font-extrabold tracking-tight tabular-nums">{value}</p>
      {sub && <div className="mt-0.5">{sub}</div>}
    </div>
  );
}

const CH_COLOR: Record<string, string> = { shopee: "#e8562f", tiktok: "#1d2a33", lazada: "#3b3fb6", tiki: "#0b74c4", momo: "#a50064", khac: "#7b8791" };
export const channelColor = (ch: string) => CH_COLOR[ch] ?? "#7b8791";

export function ChannelChip({ channel, name }: { channel: string; name: string }) {
  return (
    <span className="chip border border-line bg-white text-ink">
      <span className="h-2 w-2 rounded-full" style={{ background: channelColor(channel) }} aria-hidden /> {name}
    </span>
  );
}

const STOCK: Record<string, { tone: string; Icon: typeof AlertTriangle }> = {
  het_hang: { tone: "crit", Icon: PackageX },
  sap_het: { tone: "danger", Icon: AlertOctagon },
  can_nhap: { tone: "warn", Icon: AlertTriangle },
  du_hang: { tone: "trust", Icon: CheckCircle2 },
  ton_nhieu: { tone: "info", Icon: Warehouse },
  khong_ban: { tone: "ink", Icon: CircleDashed },
};
export function StockBadge({ status, label }: { status: string; label: string }) {
  const m = STOCK[status] ?? STOCK.du_hang;
  return (
    <span className={`chip border whitespace-nowrap ${TONE[m.tone]}`}>
      <m.Icon size={13} aria-hidden /> {label}
    </span>
  );
}

/** Ảnh nhỏ cạnh tên sản phẩm trong bảng / danh sách; chưa có ảnh (hoặc ảnh lỗi) thì hiện ô trống có biểu tượng. */
export function ProductThumb({ src, size = 40 }: { src?: string | null; size?: number }) {
  const [broken, setBroken] = useState<string | null>(null);
  const ok = src && broken !== src;
  return (
    <span className="grid shrink-0 place-items-center overflow-hidden rounded-lg bg-cream text-ink-mute ring-1 ring-line" style={{ width: size, height: size }} aria-hidden>
      {ok ? (
        // Ảnh qua API riêng (cache theo ?v=), không cần next/image.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" loading="lazy" decoding="async" onError={() => setBroken(src)} className="h-full w-full object-cover" />
      ) : (
        <ImageOff size={Math.round(size * 0.4)} />
      )}
    </span>
  );
}
