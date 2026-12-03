"use client";

import { ArrowRight, CalendarClock, ChevronDown, ChevronUp, ClipboardList, FileUp, Loader2, Megaphone, PackageSearch, Percent, Receipt, Save, Tag, Truck } from "lucide-react";
import { useState, type ComponentType, type ReactNode } from "react";
import type { DataHealth, GapProduct } from "@/lib/ban-hang/api-types";
import { api, useApi } from "./api";
import { ScrollHint, TONE, openFold, useFold, vnd } from "./ui";

// Thẻ "Dữ liệu còn thiếu" đầu các trang: shop thật chỉ có những gì đã nhập, nên nói rõ phần nào còn thiếu làm số liệu chưa đúng
// (tồn kho, giá vốn, phí sàn, chi phí, quyết toán, nhà cung cấp) kèm nút tới đúng chỗ bổ sung. Đơn mới nhất đã cũ → dải báo
// "đang tính tới ngày …" (số liệu tính lùi từ ngày đó, không phải hôm nay).

export type GapPage = "today" | "overview" | "products" | "money" | "inventory";
export type GapTarget = "import_orders" | "import_products" | "import_payouts" | "fees" | "costs" | "suppliers";

type Gap = { key: string; pages: GapPage[]; tone: "warn" | "info"; Icon: ComponentType<{ size?: number; className?: string; "aria-hidden"?: boolean }>; title: string; detail: ReactNode; actions: { label: string; target?: GapTarget; fill?: boolean }[] };

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit", year: "numeric" });
const names = (ps: GapProduct[], n = 3) => ps.slice(0, n).map((p) => p.name).join(", ") + (ps.length > n ? "…" : "");

function gapsOf(h: DataHealth): Gap[] {
  const out: Gap[] = [];
  if (!h.has_orders && h.products > 0)
    out.push({ key: "no_orders", pages: ["today", "overview", "products", "money", "inventory"], tone: "warn", Icon: FileUp, title: "Chưa có đơn hàng nào", detail: "Chưa có đơn thì chưa tính được doanh thu, tốc độ bán, ngày hết hàng và số cần nhập.", actions: [{ label: "Nhập file đơn hàng", target: "import_orders" }] });
  if (h.missing_stock.length)
    out.push({
      key: "stock",
      pages: ["today", "overview", "products", "inventory"],
      tone: "warn",
      Icon: PackageSearch,
      title: `${h.missing_stock.length} sản phẩm đang bán chưa có số tồn kho`,
      detail: <>Chưa biết còn bao nhiêu nên chưa dự báo được ngày hết hàng và số cần nhập ({names(h.missing_stock)}).</>,
      actions: [{ label: "Điền nhanh", fill: true }, { label: "Nhập file tồn kho", target: "import_products" }],
    });
  if (h.missing_cost.length)
    out.push({
      key: "cost",
      pages: ["today", "overview", "products", "money", "inventory"],
      tone: "warn",
      Icon: Tag,
      title: `${h.missing_cost.length} sản phẩm chưa có giá vốn`,
      detail: <>Chưa tính được lãi gộp, lãi thật và tiền vốn cần để nhập hàng ({names(h.missing_cost)}).</>,
      actions: [{ label: "Điền nhanh", fill: true }, { label: "Nhập file sản phẩm", target: "import_products" }],
    });
  if (h.fees_missing.length)
    out.push({
      key: "fees",
      pages: ["today", "overview", "money"],
      tone: "warn",
      Icon: Percent,
      title: `${h.fees_missing.map((f) => f.name).join(", ")} chưa có phí sàn`,
      detail: <>File đơn không có cột phí và chưa khai biểu phí, nên {vnd(h.fees_missing.reduce((s, f) => s + f.revenue_vnd, 0))} doanh thu 30 ngày đang tính như không mất phí, lãi bị tính cao.</>,
      actions: [{ label: "Khai biểu phí", target: "fees" }, { label: "Nhập file quyết toán", target: "import_payouts" }],
    });
  if (h.has_orders && h.costs_recent === 0)
    out.push({ key: "costs", pages: ["today", "money"], tone: "info", Icon: Megaphone, title: "Chưa khai chi phí quảng cáo, vận hành trong 30 ngày", detail: "Lãi thật hiện mới trừ phí sàn và giá vốn. Thêm tiền quảng cáo, nhân viên, đóng gói… để biết sàn nào lỗ thật.", actions: [{ label: "Khai chi phí", target: "costs" }] });
  if (h.has_orders && h.imports.quyet_toan === 0)
    out.push({ key: "payouts", pages: ["money"], tone: "info", Icon: Receipt, title: "Chưa nhập file quyết toán (tiền sàn trả)", detail: "Phần Đối soát cần file quyết toán để so tiền sàn trả với đơn đã giao, tìm khoản trả thiếu.", actions: [{ label: "Nhập file quyết toán", target: "import_payouts" }] });
  if (h.suppliers === 0)
    out.push({ key: "suppliers", pages: ["inventory"], tone: "info", Icon: Truck, title: "Chưa có nhà cung cấp", detail: "Thêm nhà cung cấp và báo giá để trợ lý so sánh nên nhập ở đâu: giá, thời gian giao, tỉ lệ hàng lỗi.", actions: [{ label: "Thêm nhà cung cấp", target: "suppliers" }] });
  else if (h.quotes === 0)
    out.push({ key: "quotes", pages: ["inventory"], tone: "info", Icon: Truck, title: "Nhà cung cấp chưa có báo giá", detail: "Ghi giá nhập từng sản phẩm của mỗi nhà cung cấp để so sánh nguồn hàng.", actions: [{ label: "Ghi báo giá", target: "suppliers" }] });
  return out;
}

export function DataGaps({ page, onNav, onSaved }: { page: GapPage; onNav: (t: GapTarget) => void; onSaved: () => void }) {
  const q = useApi<DataHealth>("/du-lieu");
  const [open, setOpen] = useFold("data-gaps", true);
  const [fill, setFill] = useState(false);
  const h = q.data;
  if (!h) return null;
  // Shop chưa nhập gì: trang Việc hôm nay đã có hướng dẫn 3 bước, khỏi lặp lại.
  if (!h.has_orders && h.products === 0) return null;
  const gaps = gapsOf(h).filter((g) => g.pages.includes(page));
  const stale = h.as_of.anchored && h.as_of.latest_order_at;
  if (!gaps.length && !stale) return null;
  const warn = gaps.filter((g) => g.tone === "warn").length;
  return (
    <div className="space-y-3">
      {stale && (
        <div className={`flex flex-wrap items-center gap-3 rounded-2xl border p-3.5 text-sm ${TONE.info}`} role="status">
          <CalendarClock size={18} className="shrink-0" aria-hidden />
          <p className="min-w-[220px] flex-1 text-ink">
            <b>Số liệu đang tính tới ngày {fmtDate(h.as_of.latest_order_at!)}</b>, ngày có đơn mới nhất ({h.as_of.days_behind} ngày trước). Các mục “30 ngày qua”, tốc độ bán và dự báo nhập hàng tính lùi từ ngày đó, không phải từ hôm nay.
          </p>
          <button type="button" className="btn-outline shrink-0 !py-1.5 text-sm" onClick={() => onNav("import_orders")}>
            <FileUp size={14} aria-hidden /> Nhập file đơn mới
          </button>
        </div>
      )}
      {gaps.length > 0 && (
        <section className="card overflow-hidden" aria-labelledby="gaps-title">
          <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex w-full items-center gap-3 p-4 text-left">
            <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${warn ? "bg-warn-soft text-warn" : "bg-info-soft text-info"}`}>
              <ClipboardList size={18} aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <b id="gaps-title" className="block">
                Dữ liệu còn thiếu · {gaps.length} mục
              </b>
              <span className="block text-xs text-ink-mute">Bổ sung để các con số trên trang này tính đủ và đúng như shop mẫu.</span>
            </span>
            <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-ink-mute">
              {open ? "Thu gọn" : "Xem"} {open ? <ChevronUp size={14} aria-hidden /> : <ChevronDown size={14} aria-hidden />}
            </span>
          </button>
          {open && (
            <ul className="space-y-2 px-4 pb-4">
              {gaps.map((g) => (
                <li key={g.key} className={`flex flex-wrap items-start gap-3 rounded-2xl border p-3.5 ${TONE[g.tone]}`}>
                  <g.Icon size={18} className="mt-0.5 shrink-0" aria-hidden />
                  <div className="min-w-[220px] flex-1 text-sm text-ink">
                    <b>{g.title}</b>
                    <p className="mt-0.5 text-[13px] text-ink-soft">{g.detail}</p>
                  </div>
                  <div className="flex shrink-0 flex-wrap gap-2">
                    {g.actions.map((a) => (
                      <button key={a.label} type="button" className={`${a.fill ? "btn-primary" : "btn-outline"} !py-1.5 text-sm`} onClick={() => (a.fill ? setFill(true) : a.target && onNav(a.target))}>
                        {a.label} {!a.fill && <ArrowRight size={14} aria-hidden />}
                      </button>
                    ))}
                  </div>
                </li>
              ))}
              {fill && (
                <li>
                  <QuickFill
                    health={h}
                    onClose={() => setFill(false)}
                    onSaved={() => {
                      setFill(false);
                      q.reload();
                      onSaved();
                    }}
                  />
                </li>
              )}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}

const QUICK_MAX = 40;

/** Bảng điền nhanh tồn kho + giá vốn cho các sản phẩm đang thiếu (bán nhiều xếp trước). Lưu từng dòng có thay đổi. */
function QuickFill({ health, onClose, onSaved }: { health: DataHealth; onClose: () => void; onSaved: () => void }) {
  const rows = new Map<string, GapProduct>();
  for (const p of [...health.missing_stock, ...health.missing_cost]) rows.set(p.sku, p);
  const list = [...rows.values()].sort((a, b) => b.units - a.units).slice(0, QUICK_MAX);
  const [vals, setVals] = useState<Record<string, { stock: string; cost: string }>>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const set = (sku: string, k: "stock" | "cost", v: string) => setVals((x) => ({ ...x, [sku]: { stock: x[sku]?.stock ?? "", cost: x[sku]?.cost ?? "", [k]: v.replace(/\D/g, "") } }));
  const changed = list.filter((p) => vals[p.sku]?.stock || vals[p.sku]?.cost);
  const save = async () => {
    setBusy(true);
    setErr(null);
    try {
      for (const p of changed) {
        const v = vals[p.sku];
        await api("/san-pham", { body: { sku: p.sku, name: p.name, category: p.category, price_vnd: p.price_vnd, stock: v.stock ? Number(v.stock) : p.stock, cost_vnd: v.cost ? Number(v.cost) : p.cost_vnd } });
      }
      onSaved();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="rounded-2xl border border-brand/20 bg-brand-soft/50 p-4">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <b className="mr-auto text-sm">Điền nhanh tồn kho và giá vốn</b>
        <span className="text-xs text-ink-mute">Ô để trống thì giữ nguyên. Bán nhiều xếp trước.</span>
      </div>
      <div className="relative overflow-x-auto rounded-xl bg-white ring-1 ring-line">
        <ScrollHint />
        <table className="w-full min-w-[560px] text-left text-sm">
          <caption className="sr-only">Sản phẩm thiếu tồn kho hoặc giá vốn</caption>
          <thead className="bg-cream text-xs text-ink-mute">
            <tr>
              <th scope="col" className="p-2.5">Sản phẩm</th>
              <th scope="col" className="p-2.5 text-right">Đã bán 8 tuần</th>
              <th scope="col" className="p-2.5 text-right">Tồn kho hiện có</th>
              <th scope="col" className="p-2.5 text-right">Giá vốn (đ/món)</th>
            </tr>
          </thead>
          <tbody>
            {list.map((p) => (
              <tr key={p.sku} className="border-t border-line">
                <td className="p-2.5">
                  <b className="line-clamp-1">{p.name}</b>
                  <span className="block font-mono text-xs text-ink-mute">{p.sku}</span>
                </td>
                <td className="p-2.5 text-right tabular-nums">{p.units}</td>
                <td className="p-2.5 text-right">
                  {p.stock == null ? (
                    <input aria-label={`Tồn kho ${p.name}`} className="input !w-24 !py-1 text-right" inputMode="numeric" placeholder="VD: 40" value={vals[p.sku]?.stock ?? ""} onChange={(e) => set(p.sku, "stock", e.target.value)} />
                  ) : (
                    <span className="tabular-nums">{p.stock}</span>
                  )}
                </td>
                <td className="p-2.5 text-right">
                  {p.cost_vnd == null ? (
                    <input aria-label={`Giá vốn ${p.name}`} className="input !w-32 !py-1 text-right" inputMode="numeric" placeholder={p.price_vnd ? `bán ${p.price_vnd.toLocaleString("vi-VN")}` : "VD: 85000"} value={vals[p.sku]?.cost ? Number(vals[p.sku].cost).toLocaleString("vi-VN") : ""} onChange={(e) => set(p.sku, "cost", e.target.value)} />
                  ) : (
                    <span className="tabular-nums">{vnd(p.cost_vnd)}</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.size > QUICK_MAX && <p className="mt-2 text-xs text-ink-mute">Còn {rows.size - QUICK_MAX} sản phẩm nữa. Nhiều sản phẩm thì nhập file Sản phẩm & tồn kho cho nhanh.</p>}
      {err && (
        <p className="mt-2 text-sm text-danger" role="alert">
          {err}
        </p>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className="btn-primary !py-2 text-sm" disabled={busy || !changed.length} onClick={save}>
          {busy ? <Loader2 size={15} className="animate-spin" aria-hidden /> : <Save size={15} aria-hidden />} Lưu {changed.length ? `${changed.length} sản phẩm` : ""}
        </button>
        <button type="button" className="btn-ghost !py-2 text-sm" onClick={onClose} disabled={busy}>
          Đóng
        </button>
      </div>
    </div>
  );
}

/** Đi tới trang khác rồi mở khung đang gập + cuộn tới phần tử: chờ trang mới hiện (và tải xong dữ liệu) tối đa ~3 giây. */
export function revealLater(foldId: string | null, elId: string, after?: (el: HTMLElement) => void) {
  let tries = 0;
  const tick = () => {
    if (foldId) openFold(foldId);
    const el = document.getElementById(elId);
    if (el) {
      setTimeout(() => {
        el.scrollIntoView({ behavior: "smooth", block: "start" });
        after?.(el);
      }, 60);
      return;
    }
    if (++tries < 20) setTimeout(tick, 150);
  };
  setTimeout(tick, 80);
}
