"use client";

import { Camera, ImagePlus, LayoutGrid, Loader2, Package, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import type { CatalogItem, CatalogRes } from "@/lib/ban-hang/api-types";
import { api, useApi } from "./api";
import { ProductForm } from "./import";
import { shrink } from "./listing";
import { channelColor, dec, Delta, ErrorBox, Kpi, Spinner, StockBadge, vnd, vndShort } from "./ui";

// Trang "Sản phẩm": mọi sản phẩm của shop dạng lưới thẻ có ảnh. Ảnh: người bán tải lên ngay trên thẻ, lấy từ link ảnh
// trong file sản phẩm của sàn, hoặc mượn ảnh của bản niêm yết cùng SKU (tab Đăng sản phẩm).

type Filter = "all" | "can_nhap" | "khong_ban" | "no_image";
const FILTERS: [Filter, string][] = [
  ["all", "Tất cả"],
  ["can_nhap", "Hết / sắp hết"],
  ["khong_ban", "Chưa bán được"],
  ["no_image", "Chưa có ảnh"],
];
const NEED_STOCK = new Set(["het_hang", "sap_het", "can_nhap"]);
const SORTS = [
  ["revenue", "Doanh thu cao nhất"],
  ["units", "Bán nhiều nhất"],
  ["profit", "Lãi cao nhất"],
  ["stock", "Tồn kho nhiều nhất"],
  ["name", "Tên A → Z"],
] as const;
type Sort = (typeof SORTS)[number][0];

export function ProductCatalog({ onChanged }: { onChanged?: () => void }) {
  const q = useApi<CatalogRes>("/san-pham/danh-muc?days=30");
  const [text, setText] = useState("");
  const [cat, setCat] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<Sort>("revenue");
  const [edit, setEdit] = useState<CatalogItem | null | undefined>(undefined);
  const formRef = useRef<HTMLDivElement>(null);

  const items = useMemo(() => {
    if (!q.data) return [];
    const t = fold(text.trim());
    const list = q.data.items.filter(
      (p) =>
        (!t || fold(p.name).includes(t) || fold(p.sku).includes(t)) &&
        (!cat || p.category === cat) &&
        (filter === "all" || (filter === "can_nhap" ? NEED_STOCK.has(p.status) : filter === "khong_ban" ? p.units === 0 : !p.image)),
    );
    const v = (p: CatalogItem) => (sort === "units" ? p.units : sort === "profit" ? (p.profit_vnd ?? -Infinity) : sort === "stock" ? (p.stock ?? 0) : p.revenue_vnd);
    return [...list].sort((a, b) => (sort === "name" ? a.name.localeCompare(b.name, "vi") : v(b) - v(a) || a.name.localeCompare(b.name, "vi")));
  }, [q.data, text, cat, filter, sort]);

  const openForm = (p: CatalogItem | null) => {
    setEdit(p);
    requestAnimationFrame(() => formRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }));
  };
  const saved = () => {
    setEdit(undefined);
    q.reload();
    onChanged?.();
  };

  if (q.error) return <ErrorBox error={q.error} onRetry={q.reload} />;
  if (!q.data) return <Spinner />;
  const all = q.data.items;
  const count = (f: Filter) => (f === "all" ? all.length : all.filter((p) => (f === "can_nhap" ? NEED_STOCK.has(p.status) : f === "khong_ban" ? p.units === 0 : !p.image)).length);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 @3xl:grid-cols-4">
        <Kpi label="Sản phẩm" icon={<Package size={13} aria-hidden />} value={all.length} sub={<span className="text-xs text-ink-mute">{q.data.categories.length} danh mục</span>} />
        <Kpi label="Có đơn 30 ngày qua" value={all.length - count("khong_ban")} sub={<span className="text-xs text-ink-mute">{vndShort(all.reduce((s, p) => s + p.revenue_vnd, 0))} doanh thu</span>} />
        <Kpi label="Hết / sắp hết hàng" value={count("can_nhap")} sub={<span className="text-xs text-ink-mute">cần nhập thêm</span>} />
        <Kpi label="Chưa có ảnh" icon={<ImagePlus size={13} aria-hidden />} value={count("no_image")} sub={<span className="text-xs text-ink-mute">bấm vào ô ảnh để thêm</span>} />
      </div>

      <section className="card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 font-bold">
            <LayoutGrid size={17} aria-hidden /> Tất cả sản phẩm
          </h2>
          <button type="button" className="btn-primary !py-2" onClick={() => openForm(null)}>
            <Plus size={15} aria-hidden /> Thêm sản phẩm
          </button>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <label className="relative min-w-[200px] flex-1">
            <span className="sr-only">Tìm sản phẩm</span>
            <Search size={15} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-mute" aria-hidden />
            <input className="input !py-1.5 !pl-9 text-sm" placeholder="Tìm tên hoặc SKU" value={text} onChange={(e) => setText(e.target.value)} />
          </label>
          {q.data.categories.length > 0 && (
            <select className="input !w-auto !py-1.5 text-xs" aria-label="Danh mục" value={cat} onChange={(e) => setCat(e.target.value)}>
              <option value="">Mọi danh mục</option>
              {q.data.categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          )}
          <select className="input !w-auto !py-1.5 text-xs" aria-label="Sắp xếp" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
            {SORTS.map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Lọc sản phẩm">
          {FILTERS.map(([k, l]) => (
            <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)} className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${filter === k ? "border-brand bg-brand text-white" : "border-line bg-white text-ink-soft hover:border-brand/40 hover:text-brand"}`}>
              {l} <span className="opacity-70">{count(k)}</span>
            </button>
          ))}
        </div>

        {edit !== undefined && (
          <div ref={formRef} className="mt-4">
            <ProductForm key={edit?.sku ?? "new"} initial={edit} onDone={saved} />
          </div>
        )}

        {!all.length ? (
          <p className="mt-6 text-sm text-ink-soft">Chưa có sản phẩm. Bấm “Thêm sản phẩm”, hoặc nhập file Sản phẩm & tồn kho (có cột link ảnh thì ảnh tự hiện) ở mục Nhập dữ liệu.</p>
        ) : !items.length ? (
          <p className="mt-6 text-sm text-ink-soft">Không có sản phẩm nào khớp bộ lọc.</p>
        ) : (
          <ul className="mt-4 grid grid-cols-1 gap-3 min-[460px]:grid-cols-2 @2xl:grid-cols-3 @6xl:grid-cols-4">
            {items.map((p) => (
              <ProductCard key={p.sku} p={p} onEdit={() => openForm(p)} onImage={q.reload} />
            ))}
          </ul>
        )}
        <p className="mt-4 text-xs text-ink-mute">Số liệu bán là 30 ngày gần nhất, gộp mọi sàn. Lãi = thực nhận sau phí sàn − giá vốn. Ảnh lấy theo thứ tự: ảnh bạn tải lên → link ảnh trong file sản phẩm → ảnh của bản niêm yết cùng SKU.</p>
      </section>
    </div>
  );
}

function ProductCard({ p, onEdit, onImage }: { p: CatalogItem; onEdit: () => void; onImage: () => void }) {
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [broken, setBroken] = useState(false);
  const setImage = async (image: string | null) => {
    setBusy(true);
    setErr(null);
    try {
      await api("/san-pham/anh", { body: { sku: p.sku, image } });
      setBroken(false);
      onImage();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const pick = async (f?: File) => {
    if (!f) return;
    if (!/^image\/(jpeg|png|webp)$/.test(f.type)) return setErr("Chỉ nhận ảnh JPG, PNG hoặc WebP.");
    try {
      await setImage(await shrink(f, 640, 0.82));
    } catch (e) {
      setErr((e as Error).message);
    }
  };
  const img = p.image && !broken ? p.image : null;
  const margin = p.margin_pct;
  return (
    <li className="group flex flex-col overflow-hidden rounded-2xl border border-line bg-white transition hover:border-brand/30 hover:shadow-[0_8px_24px_-16px_rgba(0,60,120,.45)]">
      <div className="relative aspect-[4/3] bg-cream min-[460px]:aspect-square">
        <button type="button" className="block h-full w-full" onClick={() => file.current?.click()} disabled={busy} aria-label={img ? `Đổi ảnh ${p.name}` : `Thêm ảnh cho ${p.name}`}>
          {img ? (
            // Ảnh của chính shop (qua API có cookie phiên) – không qua bộ tối ưu ảnh của Next.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={img} alt={p.name} loading="lazy" decoding="async" onError={() => setBroken(true)} className="h-full w-full object-cover" />
          ) : (
            <span className="flex h-full w-full flex-col items-center justify-center gap-1.5 text-ink-mute transition group-hover:text-brand">
              <ImagePlus size={30} strokeWidth={1.6} aria-hidden />
              <span className="text-xs font-semibold">Thêm ảnh</span>
            </span>
          )}
        </button>
        <span className="pointer-events-none absolute top-2 left-2">
          <StockBadge status={p.status} label={p.status_label} />
        </span>
        {img && (
          <span className="absolute right-2 bottom-2 flex gap-1 opacity-0 transition group-focus-within:opacity-100 group-hover:opacity-100">
            <button type="button" className="grid h-8 w-8 place-items-center rounded-full bg-white/95 text-ink shadow-sm hover:text-brand" onClick={() => file.current?.click()} disabled={busy} aria-label={`Đổi ảnh ${p.name}`} title="Đổi ảnh">
              <Camera size={15} aria-hidden />
            </button>
            {p.own_image && (
              <button type="button" className="grid h-8 w-8 place-items-center rounded-full bg-white/95 text-ink shadow-sm hover:text-danger" onClick={() => void setImage(null)} disabled={busy} aria-label={`Xóa ảnh ${p.name}`} title="Xóa ảnh">
                <Trash2 size={15} aria-hidden />
              </button>
            )}
          </span>
        )}
        {busy && (
          <span className="absolute inset-0 grid place-items-center bg-white/70" role="status">
            <Loader2 size={22} className="animate-spin text-brand" aria-label="Đang lưu ảnh" />
          </span>
        )}
        <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" tabIndex={-1} onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} />
      </div>

      <div className="flex flex-1 flex-col gap-2 p-3">
        <div className="min-w-0">
          <h3 className="line-clamp-2 text-sm leading-snug font-bold" title={p.name}>
            {p.name}
          </h3>
          <p className="mt-0.5 truncate font-mono text-[11px] text-ink-mute">
            {p.sku}
            {p.category ? <span className="font-sans"> · {p.category}</span> : null}
          </p>
        </div>
        <div className="flex flex-wrap items-baseline justify-between gap-x-2">
          <b className="text-base text-brand tabular-nums">{vnd(p.price_vnd)}</b>
          <span className="text-[11px] text-ink-mute tabular-nums">vốn {vnd(p.cost_vnd)}</span>
        </div>
        <dl className="grid grid-cols-2 gap-x-2 gap-y-1 rounded-xl bg-cream px-2.5 py-2 text-xs">
          <dt className="text-ink-mute">Tồn kho</dt>
          <dd className="text-right font-semibold tabular-nums">
            {p.stock ?? "—"}
            {p.days_of_cover != null && <span className="font-normal text-ink-mute"> · {p.days_of_cover}n</span>}
          </dd>
          <dt className="text-ink-mute">Bán 30 ngày</dt>
          <dd className="text-right font-semibold tabular-nums">
            {p.units}
            {p.units > 0 && (
              <span className="ml-1 inline-block">
                <Delta pct={p.growth_pct} suffix="" />
              </span>
            )}
          </dd>
          <dt className="text-ink-mute">Doanh thu</dt>
          <dd className="text-right font-semibold tabular-nums">{p.units ? vndShort(p.revenue_vnd) : "—"}</dd>
          <dt className="text-ink-mute">Lãi gộp</dt>
          <dd className={`text-right font-semibold tabular-nums ${(p.profit_vnd ?? 0) < 0 ? "text-danger" : ""}`}>
            {p.profit_vnd == null || !p.units ? "—" : vndShort(p.profit_vnd)}
            {margin != null && p.units > 0 && <span className="font-normal text-ink-mute"> · {dec(margin)}%</span>}
          </dd>
        </dl>
        <div className="mt-auto flex items-center justify-between gap-2 pt-1">
          <span className="flex min-w-0 flex-wrap gap-1" aria-label="Bán trên các sàn">
            {p.channels.length ? (
              p.channels.map((c) => (
                <span key={c.channel} className="inline-flex items-center gap-1 rounded-full border border-line px-1.5 py-0.5 text-[10px] font-semibold text-ink-soft" title={`${c.name}: ${c.units} món`}>
                  <span className="h-1.5 w-1.5 rounded-full" style={{ background: channelColor(c.channel) }} aria-hidden />
                  {c.name.replace(" Shop", "")} {c.units}
                </span>
              ))
            ) : (
              <span className="text-[11px] text-ink-mute">Chưa có đơn</span>
            )}
          </span>
          <button type="button" className="btn-ghost shrink-0 !p-2" onClick={onEdit} aria-label={`Sửa ${p.name}`} title="Sửa giá, tồn kho">
            <Pencil size={14} aria-hidden />
          </button>
        </div>
        {err && (
          <p className="text-xs text-danger" role="alert">
            {err}
          </p>
        )}
      </div>
    </li>
  );
}

/** Bỏ dấu tiếng Việt + chữ thường để tìm "binh giu nhiet" ra "Bình giữ nhiệt". */
const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .toLowerCase();
