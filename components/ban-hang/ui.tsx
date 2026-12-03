"use client";

import { AlertOctagon, AlertTriangle, CheckCircle2, ChevronDown, ChevronUp, CircleDashed, CircleHelp, ImageOff, Loader2, PackageOpen, PackageX, Warehouse } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";

// Thành phần giao diện dùng chung của Kênh người bán – giữ nguyên kiểu TrustMart (class card / btn-* / chip / input trong .tm).

export const TONE: Record<string, string> = {
  trust: "bg-trust-soft text-trust-dark border-trust/30",
  warn: "bg-warn-soft text-warn border-warn/30",
  danger: "bg-danger-soft text-danger border-danger/30",
  crit: "bg-crit-soft text-crit border-crit/40",
  info: "bg-info-soft text-info border-info/30",
  ink: "bg-cream text-ink-soft border-line",
};

/** Kiểu nút Mở / Thu gọn: viên thuốc nền xanh nhạt, chữ đậm, rê chuột thì đổ màu thương hiệu – dễ thấy hơn chữ xám. */
export const FOLD_BTN = "inline-flex shrink-0 items-center gap-1.5 rounded-full border border-brand/30 bg-brand-soft px-3.5 py-1.5 text-sm font-bold text-brand shadow-sm transition hover:border-brand hover:bg-brand hover:text-white";

/** Nút "Thu gọn" gắn trên mép trên khung (như cái tai), không chiếm thêm dòng, không đè nội dung (nằm trong phần đệm 20px của khung). */
const FOLD_TAB = "absolute right-5 z-10 inline-flex items-center gap-1 rounded-full border border-brand/30 bg-white px-3 py-1 text-xs font-bold text-brand shadow-sm transition hover:border-brand hover:bg-brand hover:text-white";

export const vnd = (n?: number | null) => (n == null ? "—" : `${Math.round(n).toLocaleString("vi-VN")}đ`);
export const vndShort = (n: number) =>
  Math.abs(n) >= 1e9 ? `${(n / 1e9).toFixed(1).replace(".", ",")} tỷ` : Math.abs(n) >= 1e6 ? `${(n / 1e6).toFixed(1).replace(".", ",")} tr` : Math.abs(n) >= 1e3 ? `${Math.round(n / 1e3)}k` : String(n);
export const dm = (iso?: string | null) => (iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : iso || "—");
export const dec = (x?: number | null) => (x == null ? "—" : x.toLocaleString("vi-VN", { maximumFractionDigits: 1 }));
export const dateTimeVi = (d: string | Date) => new Date(d).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", year: "numeric" });

/**
 * Dòng nhắc đặt ngay trong khung cuộn ngang của bảng: chỉ hiện khi bảng rộng hơn khung (thường là trên điện thoại), để người
 * bán biết còn cột bị khuất bên phải (vd. cột "Lãi thật" cuối bảng). Dính mép trái nên không trôi đi khi cuộn ngang.
 */
export function ScrollHint({ pad = "px-3" }: { pad?: string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [show, setShow] = useState(false);
  useEffect(() => {
    const box = ref.current?.parentElement;
    if (!box || typeof ResizeObserver === "undefined") return;
    const check = () => setShow(box.scrollWidth > box.clientWidth + 1);
    const ro = new ResizeObserver(check);
    ro.observe(box);
    for (const child of Array.from(box.children)) ro.observe(child);
    check();
    return () => ro.disconnect();
  }, []);
  return (
    <p ref={ref} aria-hidden className={`sticky left-0 ${pad} py-1.5 text-xs text-ink-mute ${show ? "" : "hidden"}`}>
      Cuộn ngang bảng để xem đủ các cột →
    </p>
  );
}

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
    <span className={`whitespace-nowrap text-xs font-semibold ${up ? "text-[#047857]" : "text-danger"}`}>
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

const CH_COLOR: Record<string, string> = { shopee: "#e8562f", tiktok: "#1d2a33", lazada: "#3b3fb6", tiki: "#0b74c4", momo: "#5b6b7f", khac: "#7b8791" };
export const channelColor = (ch: string) => CH_COLOR[ch] ?? "#7b8791";

export function ChannelChip({ channel, name }: { channel: string; name: string }) {
  return (
    <span className="chip border border-line bg-white whitespace-nowrap text-ink">
      <span className="h-2 w-2 rounded-full" style={{ background: channelColor(channel) }} aria-hidden /> {name}
    </span>
  );
}

const STOCK: Record<string, { tone: string; Icon: typeof AlertTriangle }> = {
  het_hang: { tone: "crit", Icon: PackageX },
  sap_het: { tone: "danger", Icon: AlertOctagon },
  can_nhap: { tone: "warn", Icon: AlertTriangle },
  chua_co_ton: { tone: "ink", Icon: CircleHelp },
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

/** Nhớ trạng thái mở/gập của khung theo trình duyệt (localStorage), để lần sau vào lại vẫn như cũ. */
export function useFold(id: string, defaultOpen = false): [boolean, (v: boolean) => void] {
  const key = `tutin:fold:${id}`;
  const [open, setOpen] = useState(() => {
    if (typeof window === "undefined") return defaultOpen;
    const v = window.localStorage.getItem(key);
    return v == null ? defaultOpen : v === "1";
  });
  const set = (v: boolean) => {
    setOpen(v);
    try {
      window.localStorage.setItem(key, v ? "1" : "0");
    } catch {}
  };
  // Nơi khác (vd. nút "Kiểm tra vốn nhập") gọi openFold(id) để mở khung đang gập.
  useEffect(() => {
    const on = (e: Event) => (e as CustomEvent<string>).detail === id && set(true);
    window.addEventListener("tutin:fold-open", on);
    return () => window.removeEventListener("tutin:fold-open", on);
  });
  return [open, set];
}

/** Mở khung đang gập rồi cuộn tới phần tử elId bên trong nó. */
export function openFold(id: string, elId?: string) {
  window.dispatchEvent(new CustomEvent("tutin:fold-open", { detail: id }));
  if (elId) setTimeout(() => document.getElementById(elId)?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
}

/** Khung gập được: gập thì còn một dòng (tên + mô tả ngắn) và nút Mở; mở thì có nút "Thu gọn" gắn trên mép khung. */
/** bare: nội dung không có khung viền (vd. tiêu đề + hàng số liệu) → nút nằm ngang hàng tiêu đề, sát phải, thay vì gắn trên mép khung. */
export function Fold({ id, title, hint, icon, defaultOpen = false, bare = false, children }: { id: string; title: string; hint?: string; icon?: ReactNode; defaultOpen?: boolean; bare?: boolean; children: ReactNode }) {
  const [open, setOpen] = useFold(id, defaultOpen);
  if (!open)
    return (
      <button type="button" aria-expanded={false} onClick={() => setOpen(true)} className="group card flex h-fit w-full items-center gap-3 self-start p-4 text-left transition hover:ring-1 hover:ring-brand/40">
        {icon && <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-cream text-ink-soft">{icon}</span>}
        <span className="min-w-0 flex-1">
          <b className="block">{title}</b>
          {hint && <span className="block text-xs text-ink-mute">{hint}</span>}
        </span>
        <span className={`${FOLD_BTN} group-hover:border-brand group-hover:bg-brand group-hover:text-white`}>
          Mở <ChevronDown size={16} aria-hidden />
        </span>
      </button>
    );
  return (
    // grid 1 cột: khung bên trong vẫn kéo cao bằng khung kế bên khi nằm trong lưới 2 cột (như trước khi bọc).
    <div className="relative grid grid-cols-[minmax(0,1fr)]">
      <button type="button" aria-expanded onClick={() => setOpen(false)} className={`${FOLD_TAB} ${bare ? "top-0 !right-0" : "-top-3.5"}`} title={`Thu gọn “${title}”`}>
        <ChevronUp size={14} aria-hidden /> Thu gọn
      </button>
      {children}
    </div>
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
