"use client";

import { BadgeCheck, BarChart3, Bot, Boxes, Coins, FileUp, LayoutDashboard, Package, Pencil, Percent, Plus, Receipt, Send, Sparkles, Store, TrendingUp, Wallet } from "lucide-react";
import { useState } from "react";
import type { InventoryItem, InventoryRes, OverviewRes, ProductsRes } from "@/lib/ban-hang/api-types";
import { AlertsPanel } from "./alerts-panel";
import { useApi } from "./api";
import { SellerAssistant } from "./assistant";
import { FundingPanel } from "./funding-panel";
import { MomoPanel } from "./momo-panel";
import { StockAllocPanel } from "./stock-alloc-panel";
import { ProfitTax } from "./profit";
import { ImportData, ProductForm } from "./import";
import { ListingStudio } from "./listing";
import { Reconcile } from "./reconcile";
import { VideoStudio } from "./video";
import { ShareBar, StackedBars } from "./charts";
import type { Account } from "./seller-app";
import { ChannelChip, dateTimeVi, dec, Delta, ErrorBox, Kpi, ScrollHint, Spinner, StockBadge, vnd, vndShort } from "./ui";

// Khung Kênh người bán (spec khung chung, mục 4): 10 mục gom thành 5 nhóm Hôm nay · Bán hàng · Tiền · Kho · Trợ lý.
// Điện thoại: thanh dưới 5 nút, mục con là chip trong nhóm. Máy tính: thanh trái liệt kê nhóm và mục con. Mặc định mở Hôm nay.
// Trợ lý (agent nhận lệnh, tự làm việc) là một nhóm riêng; các nhóm số liệu có ô hỏi dẫn sang Trợ lý.

type Tab = "overview" | "products" | "listing" | "video" | "profit" | "reconcile" | "momo" | "inventory" | "import" | "ai";
type Group = { key: string; label: string; Icon: typeof Bot; items: { key: Tab; label: string }[]; ask?: string };

export const GROUPS: Group[] = [
  { key: "hom-nay", label: "Hôm nay", Icon: LayoutDashboard, items: [{ key: "overview", label: "Việc cần làm & số liệu" }] },
  {
    key: "ban-hang",
    label: "Bán hàng",
    Icon: Package,
    items: [
      { key: "products", label: "Sản phẩm theo sàn" },
      { key: "listing", label: "Đăng sản phẩm" },
      { key: "video", label: "Video quảng cáo" },
    ],
    ask: "VD: Đăng sản phẩm trong ảnh lên Shopee và TikTok, giá 189k",
  },
  {
    key: "tien",
    label: "Tiền",
    Icon: Wallet,
    items: [
      { key: "profit", label: "Lãi thật & thuế" },
      { key: "reconcile", label: "Đối soát" },
      { key: "momo", label: "Thu tiền MoMo" },
    ],
    ask: "VD: Sàn nào đang trả thiếu tiền cho shop?",
  },
  {
    key: "kho",
    label: "Kho",
    Icon: Boxes,
    items: [
      { key: "inventory", label: "Tồn kho & nhập hàng" },
      { key: "import", label: "Nhập dữ liệu" },
    ],
    ask: "VD: Món nào sắp hết, cần nhập bao nhiêu?",
  },
  { key: "tro-ly", label: "Trợ lý", Icon: Bot, items: [{ key: "ai", label: "Trợ lý" }] },
];
const groupOf = (t: Tab) => GROUPS.find((g) => g.items.some((i) => i.key === t)) ?? GROUPS[0];

const CH_FILTER = [
  ["", "Tất cả sàn"],
  ["shopee", "Shopee"],
  ["tiktok", "TikTok Shop"],
  ["lazada", "Lazada"],
  ["tiki", "Tiki"],
  ["momo", "QR MoMo"],
] as const;

export function SellerCenter({ account }: { account: Account }) {
  const [tab, setTab] = useState<Tab>("overview");
  const [prompt, setPrompt] = useState<string | null>(null);
  const [ver, setVer] = useState(0);
  const [videoSku, setVideoSku] = useState<string | null>(null);
  const ask = (q: string) => {
    setPrompt(q);
    setTab("ai");
  };
  const go = (t: Tab) => {
    setTab(t);
    window.scrollTo({ top: 0 });
  };
  const group = groupOf(tab);
  return (
    <div className="lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:items-start lg:gap-8">
      <SideNav tab={tab} go={go} />
      <div className="min-w-0 space-y-5">
        <div className="flex flex-col gap-3">
          <div>
            <h1 className="text-[1.75rem] font-extrabold leading-tight tracking-[-0.03em]">{group.label}</h1>
            <p className="mt-1 flex flex-wrap items-center gap-2 text-base text-ink-soft">
              <Store size={16} aria-hidden /> {account.shop_name}
              {account.is_demo ? (
                <span className="chip bg-brand-soft text-brand">Shop mẫu · dữ liệu mô phỏng</span>
              ) : (
                <span className="chip bg-go-soft text-go">
                  <BadgeCheck size={14} aria-hidden /> Dữ liệu từ file của shop
                </span>
              )}
            </p>
          </div>
          {group.items.length > 1 && (
            <nav aria-label={`Các mục trong ${group.label}`} className="relative -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 lg:hidden">
              {group.items.map((i) => (
                <button
                  key={i.key}
                  type="button"
                  onClick={() => go(i.key)}
                  aria-current={tab === i.key ? "page" : undefined}
                  className={`min-h-12 shrink-0 rounded-full px-4 text-base font-bold transition-colors ${tab === i.key ? "bg-navy text-white" : "bg-white text-ink-soft shadow-card hover:text-ink"}`}
                >
                  {i.label}
                </button>
              ))}
            </nav>
          )}
        </div>
        {group.ask && <AskBar ask={ask} placeholder={group.ask} id={`ask-${group.key}`} />}
        {tab === "overview" && <Overview key={`o${ver}`} ask={ask} goImport={() => go("import")} />}
        {tab === "profit" && <ProfitTax key={`l${ver}`} ask={ask} />}
        {tab === "products" && <Products key={`p${ver}`} />}
        {tab === "inventory" && <Inventory key={`i${ver}`} />}
        {tab === "momo" && <MomoPanel onChanged={() => setVer((v) => v + 1)} />}
        {tab === "import" && <ImportData onSaved={() => setVer((v) => v + 1)} />}
        {tab === "listing" && (
          <ListingStudio
            onMakeVideo={(sku) => {
              setVideoSku(sku);
              go("video");
            }}
          />
        )}
        {tab === "video" && <VideoStudio shopName={account.shop_name} initialSku={videoSku} />}
        {tab === "reconcile" && <Reconcile ask={ask} goImport={() => go("import")} />}
        {tab === "ai" && <SellerAssistant accountId={account.id} shopName={account.shop_name} initialPrompt={prompt} clearPrompt={() => setPrompt(null)} onChanged={() => setVer((v) => v + 1)} goTab={go} />}
      </div>
      <BottomNav tab={tab} go={go} />
    </div>
  );
}

/** Máy tính: thanh trái, nhóm + mục con luôn hiện (chia khúc, không phải 10 tab ngang). */
function SideNav({ tab, go }: { tab: Tab; go: (t: Tab) => void }) {
  return (
    <nav aria-label="Các mục quản lý" className="sticky top-24 hidden rounded-lg bg-white p-2 shadow-card lg:block">
      <ul className="flex flex-col gap-0.5">
        {GROUPS.map((g) => {
          const active = groupOf(tab).key === g.key;
          return (
            <li key={g.key}>
              <button
                type="button"
                onClick={() => go(g.items[0].key)}
                aria-current={active && g.items.length === 1 ? "page" : undefined}
                className={`flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left text-base font-bold transition-colors ${active ? "text-brand" : "text-ink hover:bg-cream"} ${active && g.items.length === 1 ? "bg-brand-soft" : ""}`}
              >
                <g.Icon size={20} aria-hidden /> {g.label}
              </button>
              {g.items.length > 1 && (
                <ul className="mb-1 ml-[1.375rem] flex flex-col gap-0.5 border-l border-line pl-3">
                  {g.items.map((i) => (
                    <li key={i.key}>
                      <button
                        type="button"
                        onClick={() => go(i.key)}
                        aria-current={tab === i.key ? "page" : undefined}
                        className={`flex min-h-11 w-full items-center rounded-lg px-3 text-left text-[0.95rem] font-semibold transition-colors ${tab === i.key ? "bg-brand-soft text-brand" : "text-ink-soft hover:bg-cream hover:text-ink"}`}
                      >
                        {i.label}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Điện thoại: thanh dưới 5 nút trong tầm ngón cái. */
function BottomNav({ tab, go }: { tab: Tab; go: (t: Tab) => void }) {
  return (
    <nav aria-label="Các mục quản lý" className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-8px_24px_-16px_rgba(15,40,84,.35)] backdrop-blur lg:hidden">
      <ul className="mx-auto grid max-w-xl grid-cols-5">
        {GROUPS.map((g) => {
          const active = groupOf(tab).key === g.key;
          return (
            <li key={g.key}>
              <button
                type="button"
                onClick={() => go(g.items[0].key)}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-16 w-full flex-col items-center justify-center gap-1 text-sm font-bold transition-colors ${active ? "text-brand" : "text-ink-soft"}`}
              >
                <span className={`flex h-8 w-12 items-center justify-center rounded-full transition-colors ${active ? "bg-brand-soft" : ""}`}>
                  <g.Icon size={20} aria-hidden />
                </span>
                {g.label}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Ô hỏi nhanh dẫn sang Trợ lý, có ở các nhóm số liệu. */
function AskBar({ ask, placeholder, id }: { ask: (q: string) => void; placeholder: string; id: string }) {
  const [q, setQ] = useState("");
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (q.trim()) ask(q.trim());
      }}
      className="card flex items-end gap-2 p-3 sm:p-4"
    >
      <div className="min-w-0 flex-1">
        <label htmlFor={id} className="label">
          <span className="inline-flex items-center gap-1.5">
            <Sparkles size={15} aria-hidden /> Giao việc hoặc hỏi Trợ lý
          </span>
        </label>
        <input id={id} className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} />
      </div>
      <button className="btn-primary shrink-0">
        <Send size={16} aria-hidden /> Hỏi
      </button>
    </form>
  );
}

// ---------------------------------------------------------------- tổng quan
function Overview({ ask, goImport }: { ask: (q: string) => void; goImport: () => void }) {
  const [days, setDays] = useState(30);
  const q = useApi<OverviewRes>(`/tong-quan?days=${days}`);
  if (q.error) return <ErrorBox error={q.error} onRetry={q.reload} />;
  if (!q.data) return <Spinner />;
  const d = q.data;
  if (!d.has_data)
    return (
      <section className="card p-6">
        <h2 className="text-lg font-bold">Bắt đầu với shop của bạn – 3 bước</h2>
        <ol className="mt-4 grid gap-3 md:grid-cols-3">
          {[
            ["Xuất file từ từng sàn", "Trong trang quản lý người bán của Shopee, TikTok Shop, Lazada, Tiki: mục Đơn hàng → Xuất file (CSV hoặc Excel)."],
            ["Tải lên TuTin", "Tab Nhập dữ liệu: chọn sàn, chọn loại file, kéo thả. AI tự nhận ra các cột, bạn xem trước rồi lưu."],
            ["Xem & hỏi Trợ lý AI", "Doanh thu, phí, lãi từng sàn hiện ở Tổng quan. Thêm giá vốn, tồn kho để có lãi gộp và gợi ý nhập hàng."],
          ].map(([t, x], i) => (
            <li key={t} className="flex gap-3 rounded-2xl bg-cream p-4">
              <b className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-brand text-base text-white">{i + 1}</b>
              <span>
                <b className="text-base">{t}</b>
                <span className="mt-0.5 block text-sm text-ink-soft">{x}</span>
              </span>
            </li>
          ))}
        </ol>
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" className="btn-primary" onClick={goImport}>
            <FileUp size={16} aria-hidden /> Nhập dữ liệu ngay
          </button>
          <p className="self-center text-sm text-ink-mute">Muốn xem thử trước? Đăng xuất rồi bấm “Dùng thử với shop mẫu”.</p>
        </div>
      </section>
    );
  const o = d.overview;
  const c = o.current;
  return (
    <div className="space-y-5">
      <AskBar ask={ask} placeholder="VD: Sàn nào đang kéo doanh thu xuống? Tuần sau cần nhập gì?" id="quick-ask" />
      <AlertsPanel ask={ask} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold">Kết quả {days} ngày gần nhất · gộp {o.channels.length} sàn</h2>
        <div className="flex gap-1 rounded-full bg-white p-1 text-sm font-semibold shadow-sm" role="group" aria-label="Chọn kỳ">
          {[7, 30, 90].map((n) => (
            <button key={n} type="button" aria-pressed={days === n} onClick={() => setDays(n)} className={`rounded-full px-3 py-1.5 ${days === n ? "bg-brand text-white" : "text-ink-soft hover:text-brand"}`}>
              {n} ngày
            </button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Doanh thu (tiền hàng)" icon={<Coins size={13} aria-hidden />} value={vndShort(c.revenue_vnd)} sub={<Delta pct={o.change.revenue_pct} />} />
        <Kpi label="Đơn hàng" icon={<Receipt size={13} aria-hidden />} value={c.orders.toLocaleString("vi-VN")} sub={<Delta pct={o.change.orders_pct} />} />
        <Kpi label="Thực nhận sau phí sàn" icon={<Wallet size={13} aria-hidden />} value={vndShort(c.net_vnd)} sub={<span className="text-sm text-ink-mute">phí sàn {dec(c.fee_rate_pct)}% doanh thu{c.fees_estimated ? " (có phần ước tính)" : ""}</span>} />
        <Kpi label="Lãi gộp (sau phí, giá vốn)" icon={<TrendingUp size={13} aria-hidden />} value={c.profit_vnd == null ? "—" : vndShort(c.profit_vnd)} sub={c.profit_vnd == null ? <span className="text-sm text-ink-mute">thiếu giá vốn</span> : <Delta pct={o.change.profit_pct} />} />
      </div>
      <section className="card p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 font-bold">
            <BarChart3 size={17} aria-hidden /> Doanh thu theo ngày, từng sàn
          </h3>
          <ShareBar parts={o.channels.map((x) => ({ key: x.channel, value: x.revenue_vnd, label: x.name }))} />
        </div>
        <StackedBars data={o.daily} channels={o.channels} label="Doanh thu theo ngày" format={vndShort} />
      </section>
      <section className="relative card overflow-x-auto">
        <h3 className="flex items-center gap-2 p-5 pb-2 font-bold">
          <Percent size={16} aria-hidden /> So sánh các sàn
        </h3>
        <ScrollHint pad="px-5" />
        {/* Điện thoại: mỗi sàn một thẻ (bảng 9 cột phải vuốt ngang). */}
        <ul className="divide-y divide-line px-5 pb-3 md:hidden">
          {o.channels.map((x) => (
            <li key={x.channel} className="py-3">
              <div className="flex items-center justify-between gap-2">
                <ChannelChip channel={x.channel} name={x.name} />
                <Delta pct={x.revenue_change_pct} suffix="" />
              </div>
              <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1.5 text-base">
                <div>
                  <dt className="text-sm text-ink-mute">Doanh thu</dt>
                  <dd className="font-semibold tabular-nums">{vndShort(x.revenue_vnd)}</dd>
                </div>
                <div>
                  <dt className="text-sm text-ink-mute">Thực nhận</dt>
                  <dd className="tabular-nums">{vndShort(x.net_vnd)}</dd>
                </div>
                <div>
                  <dt className="text-sm text-ink-mute">Phí sàn</dt>
                  <dd className="tabular-nums">
                    {vndShort(x.fees_vnd)} <span className="text-sm text-ink-mute">({dec(x.fee_rate_pct)}%)</span>
                  </dd>
                </div>
                <div>
                  <dt className="text-sm text-ink-mute">Lãi gộp</dt>
                  <dd className="tabular-nums">
                    {x.profit_vnd == null ? "—" : vndShort(x.profit_vnd)} {x.margin_pct != null && <span className="text-sm text-ink-mute">(biên {dec(x.margin_pct)}%)</span>}
                  </dd>
                </div>
                <div>
                  <dt className="text-sm text-ink-mute">Đơn · tỉ trọng</dt>
                  <dd className="tabular-nums">
                    {x.orders} · {dec(x.revenue_share_pct)}%
                  </dd>
                </div>
                <div>
                  <dt className="text-sm text-ink-mute">Trả hàng</dt>
                  <dd className={`tabular-nums ${(x.return_rate_pct ?? 0) >= 5 ? "font-semibold text-danger" : ""}`}>{dec(x.return_rate_pct)}%</dd>
                </div>
              </dl>
            </li>
          ))}
        </ul>
        <table className="hidden w-full min-w-[860px] text-left text-base md:table">
          <caption className="sr-only">Kết quả theo sàn</caption>
          <thead className="bg-cream text-sm text-ink-mute">
            <tr>
              {["Sàn", "Doanh thu", "Tỉ trọng", "So kỳ trước", "Đơn", "Phí sàn", "Thực nhận", "Lãi gộp", "Trả hàng"].map((h, i) => (
                <th key={h} scope="col" className={`p-3 ${i ? "text-right" : ""}`}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {o.channels.map((x) => (
              <tr key={x.channel} className="border-t border-line">
                <td className="p-3">
                  <ChannelChip channel={x.channel} name={x.name} />
                </td>
                <td className="p-3 text-right font-semibold tabular-nums">{vnd(x.revenue_vnd)}</td>
                <td className="p-3 text-right tabular-nums">{dec(x.revenue_share_pct)}%</td>
                <td className="p-3 text-right">
                  <Delta pct={x.revenue_change_pct} suffix="" />
                </td>
                <td className="p-3 text-right tabular-nums">{x.orders}</td>
                <td className="p-3 text-right tabular-nums">
                  {vnd(x.fees_vnd)}
                  <span className="block text-sm text-ink-mute">{dec(x.fee_rate_pct)}%</span>
                </td>
                <td className="p-3 text-right tabular-nums">{vnd(x.net_vnd)}</td>
                <td className="p-3 text-right tabular-nums">
                  {vnd(x.profit_vnd)}
                  <span className="block text-sm text-ink-mute">{x.margin_pct == null ? "" : `biên ${dec(x.margin_pct)}%`}</span>
                </td>
                <td className={`p-3 text-right tabular-nums ${(x.return_rate_pct ?? 0) >= 5 ? "font-semibold text-danger" : ""}`}>{dec(x.return_rate_pct)}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <div className="grid gap-5 lg:grid-cols-2">
        <section className="card p-5">
          <h3 className="mb-3 font-bold">Cần nhập hàng / sắp hết</h3>
          {d.inventory.items.length ? (
            <ul className="divide-y divide-line text-base">
              {d.inventory.items.map((i) => (
                <li key={i.sku} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <span>
                    <b>{i.name}</b>
                    <span className="block text-sm text-ink-mute">
                      Tồn {i.stock} · bán {dec(i.velocity_per_day)}/ngày{i.main_channel ? ` · chủ yếu ${i.main_channel.name} (${dec(i.main_channel.units_share_pct)}%)` : ""}
                    </span>
                  </span>
                  <span className="flex items-center gap-2">
                    <StockBadge status={i.status} label={i.status_label} />
                    <span className="text-sm font-semibold tabular-nums">nhập {i.reorder_qty}</span>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-base text-ink-soft">Không có sản phẩm nào cần nhập gấp.</p>
          )}
        </section>
        <section className="card p-5">
          <h3 className="mb-3 font-bold">Bán chạy nhất</h3>
          <ul className="divide-y divide-line text-base">
            {d.top_products.map((p) => (
              <li key={p.sku} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <span>
                  <b>{p.name}</b>
                  <span className="block text-sm text-ink-mute">{p.by_channel.map((b) => `${b.name} ${b.units}`).join(" · ")}</span>
                </span>
                <span className="text-right">
                  <b className="tabular-nums">{vnd(p.revenue_vnd)}</b>
                  <span className="block text-sm text-ink-mute">{p.units} món</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>
      {d.last_import && <p className="text-sm text-ink-mute">Dữ liệu cập nhật lần cuối: {dateTimeVi(d.last_import.created_at)} ({d.last_import.file_name}).</p>}
    </div>
  );
}

// ---------------------------------------------------------------- sản phẩm
function Products() {
  const [channel, setChannel] = useState("");
  const [sort, setSort] = useState("revenue");
  const [days, setDays] = useState(30);
  const q = useApi<ProductsRes>(`/san-pham?days=${days}&sort=${sort}${channel ? `&channel=${channel}` : ""}`);
  return (
    <section className="card overflow-hidden">
      <div className="flex flex-wrap items-center gap-2 p-5 pb-3">
        <h2 className="mr-auto font-bold">Hiệu quả sản phẩm</h2>
        <select className="input !w-auto !py-1.5 text-sm" aria-label="Lọc sàn" value={channel} onChange={(e) => setChannel(e.target.value)}>
          {CH_FILTER.map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </select>
        <select className="input !w-auto !py-1.5 text-sm" aria-label="Sắp xếp" value={sort} onChange={(e) => setSort(e.target.value)}>
          <option value="revenue">Doanh thu cao nhất</option>
          <option value="profit">Lãi cao nhất</option>
          <option value="units">Bán nhiều nhất</option>
          <option value="growth">Tăng nhanh nhất</option>
          <option value="return_rate">Trả hàng nhiều nhất</option>
        </select>
        <select className="input !w-auto !py-1.5 text-sm" aria-label="Kỳ" value={days} onChange={(e) => setDays(Number(e.target.value))}>
          {[7, 30, 60, 90].map((n) => (
            <option key={n} value={n}>
              {n} ngày
            </option>
          ))}
        </select>
      </div>
      {q.error ? (
        <div className="p-5">
          <ErrorBox error={q.error} onRetry={q.reload} />
        </div>
      ) : !q.data ? (
        <Spinner />
      ) : (
        <div className="relative overflow-x-auto">
          <ScrollHint />
          <table className="w-full min-w-[900px] text-left text-base">
            <caption className="sr-only">Sản phẩm</caption>
            <thead className="bg-cream text-sm text-ink-mute">
              <tr>
                {["Sản phẩm", "Bán", "Doanh thu", "Lãi gộp", "Xu hướng", "Trả hàng", "Theo sàn"].map((h, i) => (
                  <th key={h} scope="col" className={`p-3 ${i && i < 6 ? "text-right" : ""}`}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {q.data.items.map((p) => (
                <tr key={p.sku} className="border-t border-line align-top">
                  <td className="p-3">
                    <b>{p.name}</b>
                    <span className="block font-mono text-sm text-ink-mute">{p.sku}</span>
                  </td>
                  <td className="p-3 text-right tabular-nums">{p.units}</td>
                  <td className="p-3 text-right font-semibold tabular-nums">{vnd(p.revenue_vnd)}</td>
                  <td className="p-3 text-right tabular-nums">
                    {vnd(p.profit_vnd)}
                    <span className="block text-sm text-ink-mute">{p.margin_pct == null ? "" : `biên ${dec(p.margin_pct)}%`}</span>
                  </td>
                  <td className="p-3 text-right">
                    <Delta pct={p.growth_pct} suffix="" />
                  </td>
                  <td className={`p-3 text-right tabular-nums ${(p.return_rate_pct ?? 0) >= 8 ? "font-semibold text-danger" : ""}`}>{dec(p.return_rate_pct)}%</td>
                  <td className="p-3 text-sm text-ink-soft">
                    {p.by_channel.map((b) => (
                      <span key={b.channel} className="mr-2 inline-block">
                        {b.name}: <b className="text-ink">{b.units}</b>
                        {(b.return_rate_pct ?? 0) >= 8 && <span className="text-danger"> (trả {dec(b.return_rate_pct)}%)</span>}
                      </span>
                    ))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="border-t border-line px-5 py-2 text-sm text-ink-mute">Xu hướng = số món bán nửa sau so với nửa đầu kỳ. Lãi gộp = thực nhận sau phí sàn − giá vốn.</p>
        </div>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- tồn kho
function Inventory() {
  const [horizon, setHorizon] = useState(30);
  const [lead, setLead] = useState(7);
  return (
    <div className="space-y-5">
      <InventoryTable horizon={horizon} lead={lead} setHorizon={setHorizon} setLead={setLead} />
      <StockAllocPanel />
      <FundingPanel horizon={horizon} lead={lead} />
    </div>
  );
}

function InventoryTable({ horizon, lead, setHorizon, setLead }: { horizon: number; lead: number; setHorizon: (n: number) => void; setLead: (n: number) => void }) {
  const q = useApi<InventoryRes>(`/ton-kho?horizon=${horizon}&lead=${lead}`);
  const [edit, setEdit] = useState<Pick<InventoryItem, "sku" | "name" | "stock" | "cost_vnd" | "price_vnd"> | null | undefined>(undefined);
  const done = () => {
    setEdit(undefined);
    q.reload();
  };
  return (
    <section className="card overflow-hidden">
      <div className="flex flex-wrap items-end gap-3 p-5 pb-3">
        <div className="mr-auto">
          <h2 className="font-bold">Dự báo nhập hàng (gộp mọi sàn)</h2>
          {q.data && <p className="mt-1 max-w-2xl text-sm text-ink-soft">{q.data.method}</p>}
        </div>
        <button type="button" className="btn-outline !py-2" onClick={() => setEdit(null)}>
          <Plus size={15} aria-hidden /> Thêm sản phẩm
        </button>
        <div>
          <label className="label" htmlFor="inv-h">
            Muốn đủ hàng bán trong
          </label>
          <select id="inv-h" className="input !w-auto !py-1.5" value={horizon} onChange={(e) => setHorizon(Number(e.target.value))}>
            {[14, 30, 60, 90].map((n) => (
              <option key={n} value={n}>
                {n} ngày
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="inv-l">
            Thời gian chờ hàng về
          </label>
          <select id="inv-l" className="input !w-auto !py-1.5" value={lead} onChange={(e) => setLead(Number(e.target.value))}>
            {[3, 7, 14, 21, 30].map((n) => (
              <option key={n} value={n}>
                {n} ngày
              </option>
            ))}
          </select>
        </div>
      </div>
      {q.error ? (
        <div className="p-5">
          <ErrorBox error={q.error} onRetry={q.reload} />
        </div>
      ) : !q.data ? (
        <Spinner />
      ) : (
        <>
          {edit !== undefined && (
            <div className="px-5 pb-3">
              <ProductForm key={edit?.sku ?? "new"} initial={edit} onDone={done} />
            </div>
          )}
          {!q.data.items.length && <p className="px-5 pb-4 text-base text-ink-soft">Chưa có sản phẩm. Bấm “Thêm sản phẩm” hoặc nhập file Sản phẩm & tồn kho ở tab Nhập dữ liệu.</p>}
          <div className="grid grid-cols-2 gap-3 px-5 pb-3 md:grid-cols-4">
            <Kpi label="Hết hàng" value={q.data.totals.counts.het_hang} />
            <Kpi label="Sắp hết / nên nhập" value={q.data.totals.counts.sap_het + q.data.totals.counts.can_nhap} />
            <Kpi label="Vốn cần để nhập" value={vndShort(q.data.totals.reorder_cost_vnd)} />
            <Kpi label="Giá trị hàng tồn" value={vndShort(q.data.totals.stock_value_vnd)} />
          </div>
          <div className="relative overflow-x-auto">
            <ScrollHint />
            <table className="w-full min-w-[900px] text-left text-base">
              <caption className="sr-only">Dự báo nhập hàng</caption>
              <thead className="bg-cream text-sm text-ink-mute">
                <tr>
                  {["Sản phẩm", "Tình trạng", "Tồn kho", "Bán/ngày", "Đủ bán", "28 ngày qua", "Sàn bán chính", "Cần nhập", "Vốn nhập", ""].map((h, i) => (
                    <th key={h} scope="col" className={`p-3 ${[2, 3, 4, 5, 7, 8].includes(i) ? "text-right" : ""}`}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {q.data.items.map((i) => (
                  <tr key={i.sku} className="border-t border-line">
                    <td className="p-3">
                      <b>{i.name}</b>
                      <span className="block font-mono text-sm text-ink-mute">{i.sku}</span>
                    </td>
                    <td className="p-3">
                      <StockBadge status={i.status} label={i.status_label} />
                    </td>
                    <td className="p-3 text-right tabular-nums">{i.stock}</td>
                    <td className="p-3 text-right tabular-nums">{dec(i.velocity_per_day)}</td>
                    <td className="p-3 text-right tabular-nums">{i.days_of_cover == null ? "—" : `${i.days_of_cover} ngày`}</td>
                    <td className="p-3 text-right tabular-nums">
                      {i.units_28d}
                      <span className="block">
                        <Delta pct={i.trend_pct} suffix="" />
                      </span>
                    </td>
                    <td className="p-3 text-sm">{i.main_channel ? `${i.main_channel.name} (${dec(i.main_channel.units_share_pct)}%)` : "—"}</td>
                    <td className="p-3 text-right font-bold tabular-nums">{i.reorder_qty || "—"}</td>
                    <td className="p-3 text-right tabular-nums">{i.reorder_cost_vnd ? vnd(i.reorder_cost_vnd) : "—"}</td>
                    <td className="p-3 text-right">
                      <button type="button" className="btn-ghost !p-2" aria-label={`Sửa ${i.name}`} onClick={() => setEdit({ sku: i.sku, name: i.name, stock: i.stock, cost_vnd: i.cost_vnd, price_vnd: i.price_vnd })}>
                        <Pencil size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
