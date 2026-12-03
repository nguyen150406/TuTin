"use client";

import { ArrowRight, BadgeCheck, BellRing, Bot, Boxes, Calculator, ChevronDown, ChevronUp, Coins, FileUp, HandCoins, LayoutDashboard, Package, Pencil, Percent, Plus, QrCode, Receipt, Shuffle, Sparkles, Store, TrendingUp, Wallet, Wand2 } from "lucide-react";
import { useEffect, useRef, useState, type ComponentType } from "react";
import type { InventoryItem, InventoryRes, OverviewRes, ProductsRes } from "@/lib/ban-hang/api-types";
import { AlertsPanel } from "./alerts-panel";
import { ProductCatalog } from "./catalog";
import { useApi } from "./api";
import { SellerAssistant, type AssistantHandle } from "./assistant";
import { FundingPanel } from "./funding-panel";
import { MomoPanel } from "./momo-panel";
import { StockAllocPanel } from "./stock-alloc-panel";
import { ProfitTax } from "./profit";
import { DataGaps, revealLater, type GapPage, type GapTarget } from "./data-gaps";
import { ImportData, ProductForm, type KindKey } from "./import";
import { ListingStudio } from "./listing";
import { Reconcile } from "./reconcile";
import { VideoStudio } from "./video";
import { Sourcing, StockCardView, StockDocs } from "./warehouse";
import { TrendChart } from "./charts";
import type { Account } from "./seller-app";
import { ChannelChip, dateTimeVi, dec, Delta, ErrorBox, Fold, FOLD_BTN, Kpi, ProductThumb, ScrollHint, Spinner, StockBadge, TONE, openFold, useFold, vnd, vndShort } from "./ui";

// Khung Kênh người bán: menu dọc bên trái (3 nhóm), nội dung ở giữa, Trợ lý AI (agent) cố định bên phải mọi trang
// (màn hẹp: ngăn kéo trượt ra từ nút "Trợ lý AI"). Trang đầu "Việc hôm nay": cảnh báo do code quét, mỗi việc giao được
// cho agent làm luôn. Mỗi trang có dải "Giao trợ lý" với các việc hợp ngữ cảnh; agent biết người bán đang xem trang nào.

type Section = "today" | "overview" | "products" | "money" | "inventory" | "momo" | "studio" | "import";
type Task = { text: string; fill?: boolean };
type NavItem = { key: Section; label: string; desc: string; Icon: ComponentType<{ size?: number; "aria-hidden"?: boolean }>; ai?: boolean; tasks?: Task[] };

const NAV: { group: string; items: NavItem[] }[] = [
  {
    group: "Kinh doanh",
    items: [
      { key: "today", label: "Việc hôm nay", desc: "Trợ lý quét số liệu cả 4 sàn và liệt kê việc cần làm. Bấm giao là nó tự làm.", Icon: BellRing, ai: true },
      {
        key: "overview",
        label: "Tổng quan",
        desc: "Doanh thu, phí, lãi gộp từng sàn, món bán chạy và món cần nhập.",
        Icon: LayoutDashboard,
        tasks: [{ text: "Vì sao doanh thu 30 ngày qua thay đổi? Nên tập trung vào đâu?" }, { text: "Sàn nào đang kéo doanh thu xuống?" }],
      },
      {
        key: "products",
        label: "Sản phẩm",
        desc: "Mọi sản phẩm của shop kèm ảnh, giá, tồn kho và kết quả bán trên từng sàn.",
        Icon: Package,
        tasks: [{ text: "Sản phẩm nào bán chạy mà lãi thấp?" }, { text: "Sản phẩm nào không bán được, nên xả hàng thế nào?" }, { text: "Sản phẩm nào bị trả hàng nhiều nhất? Vì sao?" }],
      },
      {
        key: "money",
        label: "Lãi thật & đối soát",
        desc: "Lãi sau phí sàn, quảng cáo, chi phí, thuế, và tiền sàn trả có đủ không.",
        Icon: Calculator,
        tasks: [{ text: "Sàn nào đang trả thiếu tiền cho shop? Soạn thư khiếu nại luôn" }, { text: "Kênh nào đang lỗ sau quảng cáo và chi phí? Tôi nên cắt giảm gì?" }],
      },
    ],
  },
  {
    group: "Hàng & tiền",
    items: [
      {
        key: "inventory",
        label: "Kho & nguồn hàng",
        desc: "Tồn kho, phiếu nhập/xuất, thẻ kho, nhà cung cấp và so sánh giá nhập để quyết định lấy hàng ở đâu.",
        Icon: Boxes,
        ai: true,
        tasks: [
          { text: "So sánh nguồn hàng cho các món sắp hết: nên nhập ở đâu, bao nhiêu, tiết kiệm được bao nhiêu?" },
          { text: "Lập đơn đặt hàng theo đề xuất rẻ nhất cho các món sắp hết" },
          { text: "Nhà cung cấp nào hay giao trễ hoặc hàng vỡ nhiều? Nên đổi không?" },
          { text: "Vừa nhận hàng đơn [mã phiếu], vỡ [số] cái, nhập kho giúp mình", fill: true },
        ],
      },
      {
        key: "momo",
        label: "Thu tiền MoMo",
        desc: "Đơn bán ngoài sàn (Facebook, Zalo, tại chỗ): tạo mã QR, khách trả xong tự vào sổ.",
        Icon: QrCode,
        tasks: [{ text: "Tạo mã QR MoMo cho đơn: 2 cái [tên sản phẩm], khách [tên khách]", fill: true }],
      },
    ],
  },
  {
    group: "Công cụ",
    items: [
      {
        key: "studio",
        label: "Đăng sản phẩm & video",
        desc: "Soạn tiêu đề, mô tả cho từng sàn từ ảnh sản phẩm, làm video quảng cáo ngắn.",
        Icon: Wand2,
        ai: true,
        tasks: [{ text: "Đăng sản phẩm trong ảnh lên Shopee và TikTok, giá 189k, tồn 50, rồi làm video 15 giây vui nhộn", fill: true }, { text: "Làm video TikTok 15 giây sang trọng cho sản phẩm bán chạy nhất" }, { text: "Xuất file đăng hàng loạt Shopee cho mọi sản phẩm đã soạn" }],
      },
      {
        key: "import",
        label: "Nhập dữ liệu",
        desc: "Tải file đơn hàng, quyết toán, tồn kho xuất từ từng sàn. Hoặc thả file vào khung trợ lý để nó tự nhập.",
        Icon: FileUp,
        tasks: [{ text: "Nhập file đơn hàng Shopee này giúp mình", fill: true }],
      },
    ],
  },
];
const ITEMS = NAV.flatMap((g) => g.items);
const QUICK: string[] = ["Tháng này shop bán thế nào trên từng sàn? Sàn nào tăng, sàn nào giảm?", "Món nào sắp hết hàng, cần nhập bao nhiêu?", "Sàn nào đang trả thiếu tiền cho shop? Soạn thư khiếu nại luôn", "Làm video TikTok 15 giây cho sản phẩm bán chạy nhất"];

const CH_FILTER = [
  ["", "Tất cả sàn"],
  ["shopee", "Shopee"],
  ["tiktok", "TikTok Shop"],
  ["lazada", "Lazada"],
  ["tiki", "Tiki"],
  ["momo", "QR MoMo"],
] as const;

const AiBadge = () => <span className="rounded-full bg-gradient-to-r from-[#0b74c4] to-[#7a4fa3] px-1.5 text-[10px] leading-4 font-bold text-white">AI</span>;

export function SellerCenter({ account }: { account: Account }) {
  const [section, setSection] = useState<Section>("today");
  const [moneySub, setMoneySub] = useState<"lai" | "doi_soat">("lai");
  const [studioSub, setStudioSub] = useState<"listing" | "video">("listing");
  const [invSub, setInvSub] = useState<"ton" | "phieu" | "the_kho" | "nguon">("ton");
  const [videoSku, setVideoSku] = useState<string | null>(null);
  const [importKind, setImportKind] = useState<KindKey>("don_hang");
  const [ver, setVer] = useState(0);
  const agent = useRef<AssistantHandle>(null);
  // Màn rộng: trợ lý mở sẵn bên phải. Màn hẹp: đóng, bấm nút "Trợ lý AI" mới trượt ra (khỏi che nội dung).
  const [open, setOpen] = useState(() => typeof window !== "undefined" && window.matchMedia("(min-width: 1280px)").matches);
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 1279px)");
    const sync = () => setNarrow(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);
  // Màn hẹp: trợ lý che trang → Esc để đóng, khóa cuộn trang phía sau.
  useEffect(() => {
    if (!open || !narrow) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, narrow]);
  const give = (text: string, send = true) => {
    setOpen(true);
    agent.current?.run(text, send);
  };
  const ask = (q: string) => give(q);
  const go = (s: Section) => {
    setSection(s);
    window.scrollTo({ top: 0 });
  };
  // Dải tab cuộn ngang (màn hẹp): đưa tab đang chọn vào giữa tầm nhìn.
  const navRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const nav = navRef.current;
    const btn = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !btn || nav.scrollWidth <= nav.clientWidth) return;
    nav.scrollTo({ left: btn.offsetLeft - (nav.clientWidth - btn.offsetWidth) / 2, behavior: "smooth" });
  }, [section]);
  const changed = () => setVer((v) => v + 1);
  // Nút trong thẻ "Dữ liệu còn thiếu" → tới đúng chỗ bổ sung (chọn sẵn loại file / mở khung / cuộn tới form).
  const fixGap = (t: GapTarget) => {
    if (t === "import_orders" || t === "import_products" || t === "import_payouts") {
      setImportKind(t === "import_orders" ? "don_hang" : t === "import_products" ? "san_pham" : "quyet_toan");
      go("import");
    } else if (t === "fees") {
      go("import");
      revealLater(null, "fee-settings", (el) => ((el as HTMLDetailsElement).open = true));
    } else if (t === "costs") {
      setMoneySub("lai");
      go("money");
      revealLater("costs-fees", "cost-panel");
    } else {
      setInvSub("nguon");
      go("inventory");
      revealLater("suppliers", "sup-panel");
    }
  };
  const gapPage: GapPage | null = (["today", "overview", "products", "money", "inventory"] as const).find((k) => k === section) ?? null;
  const cur = ITEMS.find((i) => i.key === section)!;
  const INV_SUB = { ton: "Tồn kho & dự báo", phieu: "Phiếu nhập/xuất", the_kho: "Thẻ kho", nguon: "Nhà cung cấp & so sánh giá" } as const;
  const page = section === "money" ? (moneySub === "lai" ? "Lãi thật & thuế" : "Đối soát tiền sàn") : section === "studio" ? (studioSub === "listing" ? "Đăng sản phẩm" : "Video quảng cáo") : section === "inventory" ? `Kho – ${INV_SUB[invSub]}` : cur.label;

  return (
    <>
      <div className={`grid grid-cols-[minmax(0,1fr)] gap-4 sm:gap-5 lg:grid-cols-[250px_minmax(0,1fr)] ${open ? "xl:grid-cols-[250px_minmax(0,1fr)_400px]" : "mx-auto max-w-[1080px]"}`}>
        {/* Đóng trợ lý: menu + nội dung gói trong 1080px, canh giữa, để trang không bị kéo dài ra hết màn hình. */}
        {/* Điện thoại / máy tính bảng: dải tab cuộn ngang dính dưới thanh đầu trang. Màn rộng: menu dọc bên trái. */}
        <aside className="sticky top-16 z-20 -mx-4 min-w-0 bg-paper/95 px-4 py-2 backdrop-blur lg:top-[84px] lg:z-auto lg:mx-0 lg:self-start lg:bg-transparent lg:p-0 lg:backdrop-blur-none">
          <div className="lg:rounded-2xl lg:bg-white lg:p-3 lg:shadow-card">
            <div className="hidden items-center gap-3 rounded-xl bg-cream p-3 lg:flex">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-[#123a6b] to-[#0b74c4] text-white">
                <Store size={20} aria-hidden />
              </span>
              <div className="min-w-0">
                <p className="line-clamp-2 text-sm leading-snug font-bold" title={account.shop_name}>
                  {account.shop_name}
                </p>
                <p className="flex items-center gap-1 text-[11px] text-ink-mute">
                  {account.is_demo ? (
                    "Shop mẫu · dữ liệu mô phỏng"
                  ) : (
                    <>
                      <BadgeCheck size={11} aria-hidden /> Dữ liệu từ file của shop
                    </>
                  )}
                </p>
              </div>
            </div>
            <nav ref={navRef} className="no-scrollbar relative flex gap-1.5 overflow-x-auto lg:mt-2 lg:block lg:overflow-visible" aria-label="Các mục quản lý">
              {NAV.map((g) => (
                <div key={g.group} className="contents lg:mt-3 lg:block">
                  <p className="hidden px-3 pb-1 text-[11px] font-bold tracking-wider text-ink-mute uppercase lg:block">{g.group}</p>
                  {g.items.map(({ key, label, Icon, ai }) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => {
                        if (key === "import") setImportKind("don_hang");
                        go(key);
                      }}
                      aria-current={section === key ? "page" : undefined}
                      className={`flex shrink-0 items-center gap-2 rounded-full border px-3.5 py-2 text-left text-sm font-semibold whitespace-nowrap transition lg:w-full lg:gap-2.5 lg:rounded-xl lg:border-0 lg:px-3 lg:py-2.5 lg:whitespace-normal ${section === key ? "border-brand bg-brand text-white lg:bg-brand-soft lg:text-brand" : "border-line bg-white text-ink-soft hover:text-ink lg:bg-transparent lg:hover:bg-cream"}`}
                    >
                      <Icon size={17} aria-hidden />
                      <span className="min-w-0 leading-tight lg:flex-1">{label}</span>
                      {ai && <AiBadge />}
                    </button>
                  ))}
                </div>
              ))}
            </nav>
          </div>
        </aside>

        <div className="@container min-w-0 space-y-5">
          <div className="space-y-3">
            <div>
              <h1 className="text-xl font-extrabold tracking-tight sm:text-2xl">{cur.label}</h1>
              <p className="mt-0.5 text-sm text-ink-soft">{cur.desc}</p>
            </div>
            {section === "money" && (
              <SubTabs
                value={moneySub}
                onChange={setMoneySub}
                options={[
                  ["lai", "Lãi thật & thuế"],
                  ["doi_soat", "Đối soát tiền sàn"],
                ]}
              />
            )}
            {section === "studio" && (
              <SubTabs
                value={studioSub}
                onChange={setStudioSub}
                options={[
                  ["listing", "Đăng sản phẩm"],
                  ["video", "Video quảng cáo"],
                ]}
              />
            )}
            {section === "inventory" && <SubTabs value={invSub} onChange={setInvSub} options={Object.entries(INV_SUB) as [keyof typeof INV_SUB, string][]} />}
            {cur.tasks && <AgentTasks tasks={cur.tasks} give={give} />}
          </div>

          {gapPage && <DataGaps key={`g${ver}`} page={gapPage} onNav={fixGap} onSaved={changed} />}
          {section === "today" && <Today key={`t${ver}`} ask={ask} go={go} />}
          {section === "overview" && <Overview key={`o${ver}`} goImport={() => go("import")} goProducts={() => go("products")} />}
          {section === "products" && (
            <div key={`p${ver}`} className="space-y-5">
              <Fold id="catalog" title="Tất cả sản phẩm" defaultOpen>
              <ProductCatalog />
              </Fold>
              <Fold id="products-table" title="Hiệu quả sản phẩm theo sàn" defaultOpen>
              <Products />
              </Fold>
            </div>
          )}
          {section === "money" && (moneySub === "lai" ? <ProfitTax key={`l${ver}`} ask={ask} /> : <Reconcile key={`r${ver}`} ask={ask} goImport={() => go("import")} />)}
          {section === "inventory" && (invSub === "ton" ? <Inventory key={`i${ver}`} /> : invSub === "phieu" ? <StockDocs key={`k${ver}`} /> : invSub === "the_kho" ? <StockCardView key={`c${ver}`} /> : <Sourcing key={`n${ver}`} ask={ask} />)}
          {section === "momo" && <MomoPanel onChanged={changed} />}
          {section === "studio" &&
            (studioSub === "listing" ? (
              <ListingStudio
                onMakeVideo={(sku) => {
                  setVideoSku(sku);
                  setStudioSub("video");
                }}
              />
            ) : (
              <VideoStudio shopName={account.shop_name} initialSku={videoSku} />
            ))}
          {section === "import" && <ImportData key={importKind} initialKind={importKind} onSaved={changed} />}
        </div>

        {open && <div className="fixed inset-0 z-30 hidden bg-[#0b1f3a]/40 sm:block xl:hidden" onClick={() => setOpen(false)} aria-hidden />}
        {/* Điện thoại: toàn màn hình. Máy tính bảng: ngăn kéo bên phải. Màn rộng: cột cố định cạnh nội dung. */}
        <div
          role={narrow && open ? "dialog" : undefined}
          aria-modal={narrow && open ? true : undefined}
          aria-label={narrow && open ? "Trợ lý AI" : undefined}
          className={open ? "fixed inset-0 z-40 sm:left-auto sm:w-[26rem] sm:p-2 xl:sticky xl:top-[84px] xl:bottom-auto xl:z-auto xl:h-[calc(100dvh-104px)] xl:w-auto xl:self-start xl:p-0" : "hidden"}
        >
          <SellerAssistant
            accountId={account.id}
            shopName={account.shop_name}
            page={page}
            handle={agent}
            onChanged={changed}
            onClose={() => setOpen(false)}
            goTab={() => {
              setStudioSub("listing");
              go("studio");
            }}
          />
        </div>
      </div>
      {!open && (
        <button type="button" onClick={() => setOpen(true)} className="fixed right-5 bottom-5 z-30 inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-[#0b74c4] to-[#7a4fa3] px-5 py-3 text-sm font-bold text-white shadow-[0_10px_30px_-10px_rgba(11,116,196,.8)] transition hover:brightness-110">
          <Bot size={18} aria-hidden /> Trợ lý AI
        </button>
      )}
    </>
  );
}

function SubTabs<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: [T, string][] }) {
  return (
    <div className="no-scrollbar relative inline-flex max-w-full gap-1 overflow-x-auto rounded-full bg-white p-1 text-sm font-semibold whitespace-nowrap shadow-sm" role="group">
      {options.map(([k, l]) => (
        <button key={k} type="button" aria-pressed={value === k} onClick={() => onChange(k)} className={`rounded-full px-4 py-1.5 transition ${value === k ? "bg-brand text-white" : "text-ink-soft hover:text-brand"}`}>
          {l}
        </button>
      ))}
    </div>
  );
}

/** Dải "Giao trợ lý" đầu mỗi trang: việc hợp ngữ cảnh, bấm là gửi cho agent (việc cần ảnh/tên cụ thể thì chỉ điền sẵn). */
function AgentTasks({ tasks, give }: { tasks: Task[]; give: (text: string, send?: boolean) => void }) {
  // Mặc định gập (trợ lý đã mở sẵn bên phải); bấm để xem các việc gợi ý. Nhớ lựa chọn cho mọi trang.
  const [open, setOpen] = useFold("agent-tasks");
  if (!open)
    return (
      <button type="button" aria-expanded={false} onClick={() => setOpen(true)} className={FOLD_BTN}>
        <Bot size={15} aria-hidden /> Giao trợ lý · {tasks.length} việc gợi ý <ChevronDown size={16} aria-hidden />
      </button>
    );
  return (
    // Điện thoại: một hàng vuốt ngang (khỏi chiếm nửa màn hình). Màn rộng: xuống dòng bình thường.
    <div className="no-scrollbar relative -mx-4 flex items-center gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
      <span className="flex shrink-0 items-center gap-1.5 text-xs font-bold text-ink-soft">
        <Bot size={14} className="text-brand" aria-hidden /> Giao trợ lý:
      </span>
      {tasks.map((t) => (
        <button key={t.text} type="button" onClick={() => give(t.text, !t.fill)} title={t.fill ? "Điền sẵn vào ô lệnh của trợ lý để bạn sửa / kèm ảnh, file rồi gửi" : "Gửi ngay cho trợ lý"} className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-line bg-white px-3 py-1.5 text-left text-xs font-semibold whitespace-nowrap text-ink shadow-sm transition hover:border-brand/50 hover:text-brand sm:shrink sm:whitespace-normal">
          {t.fill ? <Pencil size={12} className="shrink-0 text-brand" aria-hidden /> : <Sparkles size={12} className="shrink-0 text-brand" aria-hidden />} {t.text}
        </button>
      ))}
      <button type="button" aria-expanded onClick={() => setOpen(false)} className={FOLD_BTN}>
        <ChevronUp size={16} aria-hidden /> Thu gọn
      </button>
    </div>
  );
}

function Onboarding({ goImport }: { goImport: () => void }) {
  return (
    <section className="card p-6">
      <h2 className="text-lg font-bold">Bắt đầu với shop của bạn – 3 bước</h2>
      <ol className="mt-4 grid gap-3 @2xl:grid-cols-3">
        {[
          ["Xuất file từ từng sàn", "Trong trang quản lý người bán của Shopee, TikTok Shop, Lazada, Tiki: mục Đơn hàng → Xuất file (CSV hoặc Excel)."],
          ["Tải lên TuTin", "Mục Nhập dữ liệu, hoặc thả thẳng file vào khung Trợ lý AI. AI tự nhận ra các cột, bạn xem trước rồi lưu."],
          ["Giao việc cho trợ lý", "Trợ lý quét doanh thu, phí, tồn kho rồi báo việc cần làm. Thêm giá vốn để có lãi gộp và gợi ý nhập hàng."],
        ].map(([t, x], i) => (
          <li key={t} className="flex gap-3 rounded-2xl bg-cream p-4">
            <b className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-brand text-sm text-white">{i + 1}</b>
            <span>
              <b className="text-sm">{t}</b>
              <span className="mt-0.5 block text-xs text-ink-soft">{x}</span>
            </span>
          </li>
        ))}
      </ol>
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" className="btn-primary" onClick={goImport}>
          <FileUp size={16} aria-hidden /> Nhập dữ liệu ngay
        </button>
        <p className="self-center text-xs text-ink-mute">Muốn xem thử trước? Đăng xuất rồi bấm “Dùng thử ngay với shop mẫu”.</p>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- việc hôm nay
function Today({ ask, go }: { ask: (q: string) => void; go: (s: Section) => void }) {
  const q = useApi<OverviewRes>("/tong-quan?days=30");
  if (q.data && !q.data.has_data) return <Onboarding goImport={() => go("import")} />;
  const o = q.data?.has_data ? q.data.overview : null;
  return (
    <div className="space-y-5">
      <Fold id="today-hero" title="Trợ lý AI đang trông shop giúp bạn" defaultOpen>
      <section className="card overflow-hidden">
        <div className="flex flex-wrap items-center gap-4 bg-gradient-to-r from-[#123a6b] to-[#0b74c4] p-5 text-white">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-white/15">
            <Bot size={26} aria-hidden />
          </span>
          <div className="min-w-[240px] flex-1">
            <h2 className="text-lg font-extrabold !text-white">Trợ lý AI đang trông shop giúp bạn</h2>
            <p className="mt-0.5 text-sm text-white/85">Nó đọc đơn hàng, phí, tồn kho của cả 4 sàn, tìm việc cần làm ở dưới. Bấm “Giao trợ lý xử lý” là nó tự làm: soạn thư khiếu nại, chia lại tồn kho, sửa giá… Thay đổi nào cũng hoàn tác được.</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 p-4">
          <span className="text-xs font-bold text-ink-mute">Hoặc giao nhanh:</span>
          {QUICK.map((t) => (
            <button key={t} type="button" onClick={() => ask(t)} className="inline-flex items-center gap-1.5 rounded-full border border-brand/25 bg-white px-3 py-1.5 text-left text-xs font-semibold text-brand transition hover:bg-brand-soft">
              <Sparkles size={12} aria-hidden /> {t}
            </button>
          ))}
        </div>
      </section>
      </Fold>
      <Fold id="alerts" title="Việc cần làm hôm nay" defaultOpen>
      <AlertsPanel ask={ask} />
      </Fold>
      {q.error ? (
        <ErrorBox error={q.error} onRetry={q.reload} />
      ) : o ? (
        <Fold id="today-kpi" title="30 ngày qua" defaultOpen bare>
        <section>
          {/* Chừa chỗ bên phải cho nút Thu gọn (Fold bare); link nằm ngay sau tiêu đề. */}
          <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 pr-28">
            <h2 className="font-bold">30 ngày qua · gộp {o.channels.length} sàn</h2>
            <button type="button" className="inline-flex items-center gap-1 text-sm font-semibold text-brand hover:underline" onClick={() => go("overview")}>
              Xem tổng quan <ArrowRight size={14} aria-hidden />
            </button>
          </div>
          <div className="grid grid-cols-2 gap-3 @3xl:grid-cols-4">
            <Kpi label="Doanh thu (tiền hàng)" icon={<Coins size={13} aria-hidden />} value={vndShort(o.current.revenue_vnd)} sub={<Delta pct={o.change.revenue_pct} />} />
            <Kpi label="Đơn hàng" icon={<Receipt size={13} aria-hidden />} value={o.current.orders.toLocaleString("vi-VN")} sub={<Delta pct={o.change.orders_pct} />} />
            <Kpi label="Thực nhận sau phí sàn" icon={<Wallet size={13} aria-hidden />} value={vndShort(o.current.net_vnd)} sub={<span className="text-xs text-ink-mute">phí sàn {dec(o.current.fee_rate_pct)}%</span>} />
            <Kpi label="Lãi gộp" icon={<TrendingUp size={13} aria-hidden />} value={o.current.profit_vnd == null ? "—" : vndShort(o.current.profit_vnd)} sub={o.current.profit_vnd == null ? <span className="text-xs text-ink-mute">thiếu giá vốn</span> : <Delta pct={o.change.profit_pct} />} />
          </div>
        </section>
        </Fold>
      ) : (
        <Spinner />
      )}
    </div>
  );
}

// ---------------------------------------------------------------- tổng quan
function Overview({ goImport, goProducts }: { goImport: () => void; goProducts: () => void }) {
  const [days, setDays] = useState(30);
  const q = useApi<OverviewRes>(`/tong-quan?days=${days}`);
  if (q.error) return <ErrorBox error={q.error} onRetry={q.reload} />;
  if (!q.data) return <Spinner />;
  const d = q.data;
  if (!d.has_data) return <Onboarding goImport={goImport} />;
  const o = d.overview;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold">Kết quả {days} ngày gần nhất · gộp {o.channels.length} sàn</h2>
        <div className="flex gap-1 rounded-full bg-white p-1 text-xs font-semibold shadow-sm" role="group" aria-label="Chọn kỳ">
          {[7, 30, 90].map((n) => (
            <button key={n} type="button" aria-pressed={days === n} onClick={() => setDays(n)} className={`rounded-full px-3 py-1.5 ${days === n ? "bg-brand text-white" : "text-ink-soft hover:text-brand"}`}>
              {n} ngày
            </button>
          ))}
        </div>
      </div>
      <Fold id="trend" title="Biểu đồ doanh thu, đơn, lãi theo ngày" defaultOpen>
      <TrendChart trend={o.trend} channels={o.channels} days={days} />
      </Fold>
      <Fold id="channels-compare" title="So sánh các sàn" defaultOpen>
      <section className="relative card overflow-x-auto">
        <h3 className="flex items-center gap-2 p-5 pb-2 font-bold">
          <Percent size={16} aria-hidden /> So sánh các sàn
        </h3>
        <ScrollHint pad="px-5" />
        <table className="w-full min-w-[860px] text-left text-sm">
          <caption className="sr-only">Kết quả theo sàn</caption>
          <thead className="bg-cream text-xs text-ink-mute">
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
                  <span className="block text-xs text-ink-mute">{dec(x.fee_rate_pct)}%</span>
                </td>
                <td className="p-3 text-right tabular-nums">{vnd(x.net_vnd)}</td>
                <td className="p-3 text-right tabular-nums">
                  {vnd(x.profit_vnd)}
                  <span className="block text-xs text-ink-mute">{x.margin_pct == null ? "" : `biên ${dec(x.margin_pct)}%`}</span>
                </td>
                <td className={`p-3 text-right tabular-nums ${(x.return_rate_pct ?? 0) >= 5 ? "font-semibold text-danger" : ""}`}>{dec(x.return_rate_pct)}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      </Fold>
      <div className="grid gap-5 @3xl:grid-cols-2">
        <Fold id="need-reorder" title="Cần nhập hàng / sắp hết" defaultOpen>
        <section className="card p-5">
          <h3 className="mb-3 font-bold">Cần nhập hàng / sắp hết</h3>
          {d.inventory.items.length ? (
            <ul className="divide-y divide-line text-sm">
              {d.inventory.items.map((i) => (
                <li key={i.sku} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <span className="flex min-w-0 items-start gap-3">
                    <ProductThumb src={d.images[i.sku]} />
                    <span className="min-w-0">
                      <b>{i.name}</b>
                      <span className="block text-xs text-ink-mute">
                        Tồn {i.stock} · bán {dec(i.velocity_per_day)}/ngày{i.main_channel ? ` · chủ yếu ${i.main_channel.name} (${dec(i.main_channel.units_share_pct)}%)` : ""}
                      </span>
                    </span>
                  </span>
                  {/* Khi rớt xuống dòng dưới thì thẳng hàng với tên (ảnh 40px + khoảng cách 12px). */}
                  <span className="flex items-center gap-2 pl-[52px]">
                    <StockBadge status={i.status} label={i.status_label} />
                    <span className="text-xs font-semibold tabular-nums">nhập {i.reorder_qty}</span>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-ink-soft">Không có sản phẩm nào cần nhập gấp.</p>
          )}
        </section>
        </Fold>
        <Fold id="top-products" title="Bán chạy nhất" defaultOpen>
        <section className="card p-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h3 className="whitespace-nowrap font-bold">Bán chạy nhất</h3>
            <button type="button" className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-sm font-semibold text-brand hover:underline" onClick={goProducts}>
              Xem tất cả <ArrowRight size={14} aria-hidden />
            </button>
          </div>
          <ul className="divide-y divide-line text-sm">
            {d.top_products.map((p) => (
              <li key={p.sku} className="flex items-center justify-between gap-3 py-2.5">
                <span className="flex min-w-0 flex-1 items-start gap-3">
                  <ProductThumb src={d.images[p.sku]} />
                  <span className="min-w-0">
                    <b>{p.name}</b>
                    <span className="block text-xs text-ink-mute">{p.by_channel.map((b) => `${b.name} ${b.units}`).join(" · ")}</span>
                  </span>
                </span>
                <span className="shrink-0 whitespace-nowrap text-right">
                  <b className="tabular-nums">{vnd(p.revenue_vnd)}</b>
                  <span className="block text-xs text-ink-mute">{p.units} món</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
        </Fold>
      </div>
      {d.last_import && <p className="text-xs text-ink-mute">Dữ liệu cập nhật lần cuối: {dateTimeVi(d.last_import.created_at)} ({d.last_import.file_name}).</p>}
    </div>
  );
}

// ---------------------------------------------------------------- sản phẩm
function Products() {
  const [channel, setChannel] = useState("");
  const [sort, setSort] = useState("revenue");
  const [days, setDays] = useState(30);
  const q = useApi<ProductsRes>(`/san-pham?days=${days}&sort=${sort}${channel ? `&channel=${channel}` : ""}`);
  const images = q.data?.images ?? {};
  return (
    <section className="card overflow-hidden">
      <div className="flex flex-wrap items-center gap-2 p-5 pb-3">
        <h2 className="mr-auto font-bold">Hiệu quả sản phẩm theo sàn</h2>
        <select className="input !w-auto !py-1.5 text-xs" aria-label="Lọc sàn" value={channel} onChange={(e) => setChannel(e.target.value)}>
          {CH_FILTER.map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </select>
        <select className="input !w-auto !py-1.5 text-xs" aria-label="Sắp xếp" value={sort} onChange={(e) => setSort(e.target.value)}>
          <option value="revenue">Doanh thu cao nhất</option>
          <option value="profit">Lãi cao nhất</option>
          <option value="units">Bán nhiều nhất</option>
          <option value="growth">Tăng nhanh nhất</option>
          <option value="return_rate">Trả hàng nhiều nhất</option>
        </select>
        <select className="input !w-auto !py-1.5 text-xs" aria-label="Kỳ" value={days} onChange={(e) => setDays(Number(e.target.value))}>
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
          <table className="w-full min-w-[900px] text-left text-sm">
            <caption className="sr-only">Sản phẩm</caption>
            <thead className="bg-cream text-xs text-ink-mute">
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
                  <td className="min-w-[240px] p-3">
                    <span className="flex items-start gap-3">
                      <ProductThumb src={images[p.sku]} />
                      <span className="min-w-0">
                        <b>{p.name}</b>
                        <span className="block font-mono text-xs text-ink-mute">{p.sku}</span>
                      </span>
                    </span>
                  </td>
                  <td className="p-3 text-right tabular-nums">{p.units}</td>
                  <td className="p-3 text-right font-semibold tabular-nums">{vnd(p.revenue_vnd)}</td>
                  <td className="p-3 text-right tabular-nums">
                    {vnd(p.profit_vnd)}
                    <span className="block text-xs text-ink-mute">{p.margin_pct == null ? "" : `biên ${dec(p.margin_pct)}%`}</span>
                  </td>
                  <td className="p-3 text-right">
                    <Delta pct={p.growth_pct} suffix="" />
                  </td>
                  <td className={`p-3 text-right tabular-nums ${(p.return_rate_pct ?? 0) >= 8 ? "font-semibold text-danger" : ""}`}>{dec(p.return_rate_pct)}%</td>
                  <td className="p-3 text-xs text-ink-soft">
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
          <p className="border-t border-line px-5 py-2 text-xs text-ink-mute">Xu hướng = số món bán nửa sau so với nửa đầu kỳ. Lãi gộp = thực nhận sau phí sàn − giá vốn.</p>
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
      <Fold id="forecast" title="Dự báo nhập hàng (gộp mọi sàn)" defaultOpen>
      <InventoryTable horizon={horizon} lead={lead} setHorizon={setHorizon} setLead={setLead} />
      </Fold>
      <Fold id="funding" title="Vốn nhập hàng: đủ không, vay có lời không?" defaultOpen>
      <FundingPanel horizon={horizon} lead={lead} />
      </Fold>
      <Fold id="alloc" title="Chia tồn kho giữa các sàn" hint="Hạn mức bán của từng sàn, trợ lý chuyển từ sàn bán chậm sang sàn bán chạy" icon={<Shuffle size={18} aria-hidden />}>
        <StockAllocPanel />
      </Fold>
    </div>
  );
}

function InventoryTable({ horizon, lead, setHorizon, setLead }: { horizon: number; lead: number; setHorizon: (n: number) => void; setLead: (n: number) => void }) {
  const q = useApi<InventoryRes>(`/ton-kho?horizon=${horizon}&lead=${lead}`);
  const images = q.data?.images ?? {};
  const [edit, setEdit] = useState<(Pick<InventoryItem, "sku" | "name" | "cost_vnd" | "price_vnd"> & { stock: number | null }) | null | undefined>(undefined);
  const done = () => {
    setEdit(undefined);
    q.reload();
  };
  return (
    <section className="card overflow-hidden">
      <div className="flex flex-wrap items-end gap-3 p-5 pb-3">
        <div className="mr-auto">
          <h2 className="font-bold">Dự báo nhập hàng (gộp mọi sàn)</h2>
          {q.data && <p className="mt-1 max-w-2xl text-[13px] leading-relaxed text-ink-soft">{q.data.method}</p>}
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
          {!q.data.items.length && <p className="px-5 pb-4 text-sm text-ink-soft">Chưa có sản phẩm. Bấm “Thêm sản phẩm” hoặc nhập file Sản phẩm & tồn kho ở tab Nhập dữ liệu.</p>}
          <div className="grid grid-cols-2 gap-3 px-5 pb-3 @2xl:grid-cols-4">
            <Kpi label="Hết hàng" value={q.data.totals.counts.het_hang} />
            <Kpi label="Sắp hết / nên nhập" value={q.data.totals.counts.sap_het + q.data.totals.counts.can_nhap} />
            <Kpi label="Vốn cần để nhập" value={vndShort(q.data.totals.reorder_cost_vnd)} />
            <Kpi label="Giá trị hàng tồn" value={vndShort(q.data.totals.stock_value_vnd)} />
          </div>
          {q.data.totals.reorder_cost_vnd > 0 && (
            <div className={`mx-5 mb-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 text-sm ${TONE.info}`}>
              <p className="flex items-start gap-2 text-ink">
                <HandCoins size={18} className="mt-0.5 shrink-0 text-info" aria-hidden />
                <span>
                  <b>Cần {vndShort(q.data.totals.reorder_cost_vnd)} để nhập hàng.</b> Shop đủ vốn chưa? Nếu thiếu, vay để nhập có còn lời không?
                </span>
              </p>
              <button
                type="button"
                className="btn-primary !py-2 text-sm"
                onClick={() => {
                  openFold("funding", "fund-panel");
                  setTimeout(() => document.getElementById("fund-cash")?.focus({ preventScroll: true }), 400);
                }}
              >
                Kiểm tra vốn nhập <ArrowRight size={14} aria-hidden />
              </button>
            </div>
          )}
          <div className="relative overflow-x-auto">
            <ScrollHint />
            <table className="w-full min-w-[900px] text-left text-sm">
              <caption className="sr-only">Dự báo nhập hàng</caption>
              <thead className="bg-cream text-xs text-ink-mute">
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
                    <td className="min-w-[240px] p-3">
                      <span className="flex items-center gap-3">
                        <ProductThumb src={images[i.sku]} />
                        <span className="min-w-0">
                          <b>{i.name}</b>
                          <span className="block font-mono text-xs text-ink-mute">{i.sku}</span>
                        </span>
                      </span>
                    </td>
                    <td className="p-3">
                      <StockBadge status={i.status} label={i.status_label} />
                    </td>
                    <td className="p-3 text-right tabular-nums">{i.stock_known ? i.stock : "—"}</td>
                    <td className="p-3 text-right tabular-nums">{dec(i.velocity_per_day)}</td>
                    <td className="p-3 text-right tabular-nums">{i.days_of_cover == null ? "—" : `${i.days_of_cover} ngày`}</td>
                    <td className="p-3 text-right tabular-nums">
                      {i.units_28d}
                      <span className="block">
                        <Delta pct={i.trend_pct} suffix="" />
                      </span>
                    </td>
                    <td className="p-3 text-xs">{i.main_channel ? `${i.main_channel.name} (${dec(i.main_channel.units_share_pct)}%)` : "—"}</td>
                    <td className="p-3 text-right font-bold tabular-nums">{i.reorder_qty || "—"}</td>
                    <td className="p-3 text-right tabular-nums">{i.reorder_cost_vnd ? vnd(i.reorder_cost_vnd) : "—"}</td>
                    <td className="p-3 text-right">
                      <button type="button" className="btn-ghost !p-2" aria-label={`Sửa ${i.name}`} onClick={() => setEdit({ sku: i.sku, name: i.name, stock: i.stock_known ? i.stock : null, cost_vnd: i.cost_vnd, price_vnd: i.price_vnd })}>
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
