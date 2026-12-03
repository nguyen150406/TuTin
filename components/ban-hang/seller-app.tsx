"use client";

import { ArrowLeft, BarChart3, Bot, ChevronDown, FileSpreadsheet, Loader2, LogOut, Play, Scale, ShieldCheck, Sparkles, Store, UserRound, Warehouse } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { api } from "./api";
import { SellerCenter } from "./center";
import { ErrorBox, Spinner } from "./ui";

// Kênh người bán (/ban-hang): một shop bán trên nhiều sàn. Chưa đăng nhập → màn chào (dùng thử / đăng nhập / đăng ký).

export type Account = { id: string; email: string; shop_name: string; is_demo: boolean };

export function Logo({ light = false }: { light?: boolean }) {
  return (
    <span className="flex items-center gap-2">
      <span className={`grid h-10 w-10 place-items-center rounded-xl shadow-sm ${light ? "bg-white text-brand" : "bg-gradient-to-br from-[#0b74c4] to-[#1B365D] text-white"}`}>
        <ShieldCheck size={22} strokeWidth={2.4} aria-hidden />
      </span>
      <span className={`text-[22px] font-extrabold tracking-tight ${light ? "text-white" : "text-ink"}`}>
        Tu<span className={light ? "text-aqua" : "text-brand"}>Tin</span>
      </span>
    </span>
  );
}

export function SellerApp() {
  const [account, setAccount] = useState<Account | null | undefined>(undefined);
  const [error, setError] = useState<unknown>(null);
  const [menu, setMenu] = useState(false);
  const load = () => {
    api<{ account: Account | null }>("/toi")
      .then((d) => setAccount(d.account))
      .catch((e) => {
        setError(e);
        setAccount(null);
      });
  };
  useEffect(load, []);
  const logout = async () => {
    await api("/dang-xuat", { method: "POST" }).catch(() => {});
    setAccount(null);
  };
  const top = "flex items-center gap-1.5 px-1 py-1 text-sm whitespace-nowrap text-white/95 hover:text-white";
  // Đã đăng nhập: khung 3 cột (menu – nội dung – trợ lý) cần rộng hơn màn chào, nhưng vẫn chừa lề hai bên trên màn lớn.
  const wide = account ? "max-w-[1536px] sm:px-6 lg:px-8" : "max-w-7xl";
  return (
    <div className="tm flex min-h-dvh flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded focus:bg-white focus:p-2">
        Bỏ qua điều hướng
      </a>
      <header className="sticky top-0 z-30 bg-gradient-to-r from-[#123a6b] via-[#005A9C] to-[#0b74c4] text-white shadow-[0_6px_20px_-12px_rgba(0,40,90,.6)]">
        <div className={`mx-auto flex h-16 items-center gap-3 px-4 sm:gap-4 ${wide}`}>
          <Link href="/ban-hang" aria-label="Kênh người bán TuTin" className="shrink-0">
            <Logo light />
          </Link>
          <span className="hidden h-6 w-px bg-white/30 sm:block" aria-hidden />
          <p className="hidden font-semibold text-white/95 sm:block">Kênh người bán</p>
          <nav className="ml-auto flex min-w-0 items-center gap-2 sm:gap-4" aria-label="Liên kết phụ">
            {/* Điện thoại: chỉ mũi tên (đủ chỗ cho tên shop); từ sm hiện cả chữ. */}
            <Link href="/" className={`${top} shrink-0`} aria-label="Về trang người mua" title="Về trang người mua">
              <ArrowLeft size={16} aria-hidden /> <span className="hidden sm:inline">Trang người mua</span>
            </Link>
            {account && (
              <div className="relative min-w-0">
                <button type="button" className={`${top} max-w-full rounded-full bg-white/15 !px-3 !py-1.5`} onClick={() => setMenu(!menu)} aria-expanded={menu} aria-haspopup="menu">
                  <UserRound size={14} aria-hidden /> <span className="max-w-[130px] truncate sm:max-w-[180px]">{account.shop_name}</span> <ChevronDown size={12} aria-hidden />
                </button>
                {menu && (
                  <div role="menu" className="absolute top-full right-0 z-40 mt-2 w-60 overflow-hidden rounded-2xl bg-white p-1.5 text-sm text-ink shadow-xl ring-1 ring-black/5">
                    <p className="px-3 py-2 text-xs text-ink-mute">{account.is_demo ? "Tài khoản dùng thử (tự xóa sau 7 ngày)" : account.email}</p>
                    <button type="button" role="menuitem" className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left hover:bg-danger-soft hover:text-danger" onClick={() => { setMenu(false); void logout(); }}>
                      <LogOut size={14} aria-hidden /> Đăng xuất
                    </button>
                  </div>
                )}
              </div>
            )}
          </nav>
        </div>
      </header>
      <main id="main" className={`mx-auto w-full flex-1 px-4 pt-4 sm:pt-5 ${account ? "pb-24 xl:pb-6" : "pb-5"} ${wide}`}>
        {account === undefined ? <Spinner /> : error && !account ? <ErrorBox
            error={error}
            onRetry={() => {
              setError(null);
              setAccount(undefined);
              load();
            }}
          /> : account ? <SellerCenter account={account} /> : <Welcome onAuthed={setAccount} />}
      </main>
      <footer className={`border-t border-line bg-white ${account ? "pb-20 xl:pb-0" : ""}`}>
        <p className={`mx-auto px-4 py-4 text-xs text-ink-mute ${wide}`}>
          TuTin Kênh người bán · Dữ liệu của shop bạn chỉ dùng để phân tích cho chính bạn. Tên sàn (Shopee, TikTok Shop, Lazada, Tiki) chỉ dùng để bạn gắn nhãn dữ liệu của chính mình; TuTin không liên kết với các sàn này.
        </p>
      </footer>
    </div>
  );
}

const FEATURES = [
  { Icon: FileSpreadsheet, title: "Gom số liệu mọi sàn", text: "Tải file đơn hàng, quyết toán xuất từ Seller Center của từng sàn. AI tự nhận ra các cột, dù mỗi sàn một kiểu." },
  { Icon: BarChart3, title: "Doanh thu, phí, lãi từng sàn", text: "Sàn nào bán nhiều, sàn nào thu phí cao, sản phẩm nào lãi thật sau phí và giá vốn." },
  { Icon: Bot, title: "Trợ lý AI phân tích", text: "Hỏi “vì sao tháng này giảm”, “cần nhập bao nhiêu” – trợ lý tra số liệu của shop rồi mới trả lời." },
  { Icon: Scale, title: "Nhập hàng & tồn kho", text: "Dự báo theo tốc độ bán gộp mọi sàn: món nào sắp hết, nhập bao nhiêu, tiền vốn cần chuẩn bị." },
];

// Shop mẫu chính (đủ mọi tính năng) hiện thành thẻ lớn cho ban giám khảo vào xem.
const DEMO_SHOPS = [
  { key: "gom", name: "Gốm Lam Hà – Bát Tràng", Icon: Warehouse, text: "Chuyên gốm sứ: 18 sản phẩm có ảnh, đơn hàng 4 sàn + QR MoMo, kho xuất nhập, 5 xưởng / lò cung cấp để trợ lý so sánh giá nhập, đối soát tiền sàn, lãi thật." },
] as const;
// Tài khoản mẫu khác: chỉ là một dòng nhỏ bên dưới, ai muốn xem thêm ngành khác thì bấm vào.
const OTHER_DEMOS = [{ key: "minh_chau", name: "Minh Châu Home", note: "đồ gia dụng" }] as const;
type DemoKey = (typeof DEMO_SHOPS)[number]["key"] | (typeof OTHER_DEMOS)[number]["key"];

function Welcome({ onAuthed }: { onAuthed: (a: Account) => void }) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [form, setForm] = useState({ email: "", password: "", shop_name: "" });
  const [busy, setBusy] = useState<DemoKey | "form" | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const demo = async (shop: DemoKey) => {
    setBusy(shop);
    setErr(null);
    try {
      onAuthed((await api<{ account: Account }>("/dung-thu", { body: { shop } })).account);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy("form");
    setErr(null);
    try {
      const body = mode === "login" ? { email: form.email, password: form.password } : form;
      onAuthed((await api<{ account: Account }>(mode === "login" ? "/dang-nhap" : "/dang-ky", { body })).account);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
      <section className="card overflow-hidden">
        <div className="bg-gradient-to-r from-[#123a6b] to-[#0b74c4] p-6 text-white">
          <p className="text-xs tracking-wider text-white/80 uppercase">Cho người bán trên nhiều sàn</p>
          <h1 className="mt-1 text-2xl font-extrabold !text-white md:text-3xl">Một nơi xem hết Shopee, TikTok Shop, Lazada, Tiki – có trợ lý AI phân tích giúp</h1>
          <p className="mt-2 max-w-2xl text-sm text-white/90">Không phải mở 4 trang quản lý rồi chép số ra Excel. Tải file các sàn cho xuất sẵn, TuTin gom lại, tính doanh thu, phí, lãi, tồn kho cho từng sàn và gợi ý việc nên làm.</p>
          <p className="mt-4 text-sm font-bold">Dùng thử ngay với shop mẫu:</p>
          <div className="mt-2 grid gap-2">
            {DEMO_SHOPS.map((d) => (
              <button key={d.key} type="button" onClick={() => demo(d.key)} disabled={busy !== null} className="group flex items-start gap-3 rounded-2xl bg-white p-3.5 text-left text-ink shadow-sm transition hover:ring-2 hover:ring-white/70 disabled:opacity-60">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand">{busy === d.key ? <Loader2 size={18} className="animate-spin" aria-hidden /> : <d.Icon size={19} aria-hidden />}</span>
                <span className="min-w-0">
                  <span className="flex items-center gap-1.5 text-sm font-bold">
                    {d.name}
                  </span>
                  <span className="mt-0.5 block text-xs text-ink-soft">{d.text}</span>
                  <span className="mt-1.5 inline-flex items-center gap-1 text-xs font-bold text-brand">
                    <Play size={12} aria-hidden /> Vào shop này
                  </span>
                </span>
              </button>
            ))}
          </div>
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-xs text-white/85">
            <span>Tài khoản mẫu khác:</span>
            {OTHER_DEMOS.map((d) => (
              <button key={d.key} type="button" onClick={() => demo(d.key)} disabled={busy !== null} className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-1 font-semibold text-white transition hover:bg-white/25 disabled:opacity-60">
                {busy === d.key ? <Loader2 size={12} className="animate-spin" aria-hidden /> : <Store size={12} aria-hidden />} {d.name} <span className="font-normal text-white/75">· {d.note}</span>
              </button>
            ))}
          </div>
          <p className="mt-2 text-xs text-white/80">Không cần đăng ký. Shop mẫu có 90 ngày đơn hàng trên 4 sàn – dữ liệu riêng cho bạn, thao tác thoải mái.</p>
        </div>
        <ul className="grid gap-3 p-5 sm:grid-cols-2">
          {FEATURES.map(({ Icon, title, text }) => (
            <li key={title} className="flex gap-3 rounded-2xl bg-cream p-3.5">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand text-white">
                <Icon size={19} aria-hidden />
              </span>
              <span>
                <b className="text-sm">{title}</b>
                <span className="mt-0.5 block text-xs text-ink-soft">{text}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>
      <section className="card p-5" aria-labelledby="auth-title">
        <div className="mb-4 flex items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-2xl bg-brand-soft text-brand">
            <Store size={22} aria-hidden />
          </span>
          <div>
            <h2 id="auth-title" className="text-lg font-bold">
              {mode === "login" ? "Đăng nhập shop của bạn" : "Tạo tài khoản shop"}
            </h2>
            <p className="text-xs text-ink-soft">Dùng dữ liệu thật của shop: tải file từ các sàn sau khi đăng nhập.</p>
          </div>
        </div>
        <div className="mb-4 grid grid-cols-2 rounded-full bg-cream p-1 text-sm font-semibold" role="tablist">
          {(["login", "register"] as const).map((m) => (
            <button key={m} type="button" role="tab" aria-selected={mode === m} className={`rounded-full py-2 transition ${mode === m ? "bg-white text-brand shadow-sm" : "text-ink-soft"}`} onClick={() => { setMode(m); setErr(null); }}>
              {m === "login" ? "Đăng nhập" : "Đăng ký"}
            </button>
          ))}
        </div>
        <form onSubmit={submit} className="space-y-3">
          {mode === "register" && (
            <div>
              <label className="label" htmlFor="bh-shop">
                Tên shop
              </label>
              <input id="bh-shop" className="input" required minLength={2} maxLength={80} value={form.shop_name} onChange={(e) => setForm({ ...form, shop_name: e.target.value })} placeholder="VD: Nhà Gốm Bát Tràng" />
            </div>
          )}
          <div>
            <label className="label" htmlFor="bh-email">
              Email
            </label>
            <input id="bh-email" type="email" autoComplete="email" className="input" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </div>
          <div>
            <label className="label" htmlFor="bh-pw">
              Mật khẩu {mode === "register" && <span className="font-normal text-ink-mute">(ít nhất 8 ký tự)</span>}
            </label>
            <input id="bh-pw" type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} className="input" required minLength={mode === "register" ? 8 : 1} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
          </div>
          {err && (
            <p className="text-sm text-danger" role="alert">
              {err}
            </p>
          )}
          <button className="btn-primary w-full" disabled={busy !== null}>
            {busy === "form" ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <Sparkles size={16} aria-hidden />} {mode === "login" ? "Đăng nhập" : "Tạo tài khoản"}
          </button>
        </form>
      </section>
    </div>
  );
}
