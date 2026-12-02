import { api } from '../lib/api';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { Bot, PackageX, ChevronDown, LogOut, PiggyBank, Receipt, Search, ShieldCheck, ShoppingCart, Store, UserRound, Wrench } from 'lucide-react';
import { useApp, roleHome } from '../lib/store';
import { SourceNotice } from './ui';
import AssistantWidget from './AssistantWidget';

export function Logo({ light = false }: { light?: boolean }) {
  return (
    <span className="flex items-center gap-2">
      <span className={`grid h-10 w-10 place-items-center rounded-xl shadow-sm ${light ? 'bg-white text-brand' : 'bg-gradient-to-br from-[#0b74c4] to-[#1B365D] text-white'}`}><ShieldCheck size={22} strokeWidth={2.4} aria-hidden /></span>
      <span className={`text-[22px] font-extrabold tracking-tight ${light ? 'text-white' : 'text-ink'}`}>Trust<span className={light ? 'text-aqua' : 'text-brand'}>Mart</span></span>
    </span>
  );
}

const HOT = ['tai nghe bluetooth', 'máy lọc không khí', 'bàn phím cơ', 'robot hút bụi', 'giày', 'nước hoa', 'đồng hồ'];

export default function Layout() {
  const { user, cartCount, logout } = useApp();
  const [dbDown, setDbDown] = useState(false);
  const [trustBadge, setTrustBadge] = useState(0);
  const staff = Boolean(user && user.role !== 'buyer'); // seller/admin: own workspace only, no shopping UI
  useEffect(() => { if (user?.role === 'admin') api('/admin/trust/badge').then((d: any) => setTrustBadge(d.newCases)).catch(() => setTrustBadge(0)); }, [user?.role]);
  useEffect(() => { fetch('/api/v1/ready').then((r) => setDbDown(r.status === 503)).catch(() => setDbDown(false)); }, []);
  const nav = useNavigate(); const [q, setQ] = useState(''); const [menu, setMenu] = useState(false);
  const submit = (e: FormEvent) => { e.preventDefault(); nav(`/products?q=${encodeURIComponent(q)}`); };
  const top = 'flex items-center gap-1 px-1 py-1 text-xs text-white/95 hover:text-white';
  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-white focus:p-2">Bỏ qua điều hướng</a>
      {dbDown && <div className="bg-amber-100 px-4 py-2 text-center text-sm text-amber-900" role="alert"><b>Hệ thống đang tạm ngưng:</b> máy chủ chưa kết nối được cơ sở dữ liệu nên chưa hiển thị được sản phẩm. Vui lòng quay lại sau.</div>}
      <header className="sticky top-0 z-30 bg-gradient-to-r from-[#123a6b] via-[#005A9C] to-[#0b74c4] text-white shadow-[0_6px_20px_-12px_rgba(0,40,90,.6)]">
        <div className="mx-auto max-w-7xl px-4">
          <div className="flex flex-wrap items-center justify-between gap-x-4 pt-1.5">
            <nav className="flex flex-wrap items-center gap-x-3" aria-label="Liên kết phụ">
              {user?.role === 'seller' && <NavLink to="/seller" className={top}><Store size={13} aria-hidden /> Kênh người bán</NavLink>}
              {user?.role === 'admin' && <NavLink to="/admin" className={top}><Wrench size={13} aria-hidden /> Quản trị{trustBadge > 0 && <span className="ml-0.5 rounded-full bg-red-500 px-1.5 text-[10px] font-bold leading-4 text-white" title={`${trustBadge} ca gian lận mới cần xem`}>{trustBadge}</span>}</NavLink>}
              {!staff && <NavLink to="/assistant" className={top}><Bot size={13} aria-hidden /> Trợ lý AI</NavLink>}
              {user?.role === 'buyer' && <NavLink to="/budget" className={top}><PiggyBank size={13} aria-hidden /> Ngân sách</NavLink>}
              <span className="hidden text-xs text-white/90 md:inline">· Dữ liệu mô phỏng — không phát sinh giao dịch ngân hàng thật</span>
            </nav>
            <div className="flex items-center gap-3">
              {user ? (
                <div className="relative">
                  <button className={top} onClick={() => setMenu(!menu)} aria-expanded={menu} aria-haspopup="menu"><UserRound size={14} aria-hidden /> {user.name} <ChevronDown size={12} aria-hidden /></button>
                  {menu && (
                    <div role="menu" className="absolute right-0 top-full z-40 mt-2 w-52 overflow-hidden rounded-2xl bg-white p-1.5 text-sm text-ink shadow-xl ring-1 ring-black/5" onClick={() => setMenu(false)}>
                      {staff ? <Link role="menuitem" to={roleHome(user.role)} className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 hover:bg-brand-soft hover:text-brand">{user.role === 'seller' ? <><Store size={14} aria-hidden /> Kênh người bán</> : <><Wrench size={14} aria-hidden /> Trang quản trị</>}</Link> : <>
                      <Link role="menuitem" to="/orders" className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 hover:bg-brand-soft hover:text-brand"><Receipt size={14} aria-hidden /> Đơn mua</Link>
                      <Link role="menuitem" to="/returns" className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 hover:bg-brand-soft hover:text-brand"><PackageX size={14} aria-hidden /> Trả hàng / Hoàn tiền</Link>
                      <Link role="menuitem" to="/budget" className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 hover:bg-brand-soft hover:text-brand"><PiggyBank size={14} aria-hidden /> Ngân sách</Link></>}
                      <button role="menuitem" className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left hover:bg-danger-soft hover:text-danger" onClick={() => { logout(); nav(staff ? '/login' : '/'); }}><LogOut size={14} aria-hidden /> Đăng xuất</button>
                    </div>
                  )}
                </div>
              ) : (<><Link to="/register" className={top}>Đăng ký</Link><span className="h-3 w-px bg-white/50" aria-hidden /><Link to="/login" className={top}>Đăng nhập</Link></>)}
            </div>
          </div>
          <div className="flex items-center gap-4 pb-3 pt-2 md:gap-8">
            <Link to={roleHome(user?.role)} aria-label="TrustMart trang chủ" className="shrink-0"><Logo light /></Link>
            {staff ? <p className="text-lg font-semibold text-white/95">{user?.role === 'seller' ? 'Kênh người bán' : 'Trang quản trị sàn'}</p> : <>
            <div className="min-w-0 flex-1">
              <form onSubmit={submit} role="search" className="flex items-center rounded-full bg-white p-1 pl-4 shadow-sm ring-2 ring-white/30 focus-within:ring-aqua/70">
                <Search size={18} className="shrink-0 text-ink-mute" aria-hidden />
                <input className="min-w-0 flex-1 bg-transparent px-3 py-2 text-sm text-ink outline-none placeholder:text-ink-mute" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm tai nghe, máy lọc không khí, bàn phím…" aria-label="Tìm sản phẩm" />
                <button className="rounded-full bg-gradient-to-r from-[#0b74c4] to-[#005A9C] px-6 py-2 text-sm font-semibold text-white hover:brightness-110" aria-label="Tìm kiếm">Tìm</button>
              </form>
              <p className="mt-2 hidden gap-2 overflow-hidden text-xs text-white/90 sm:flex">{HOT.map((h) => <Link key={h} to={`/products?q=${encodeURIComponent(h)}`} className="whitespace-nowrap rounded-full bg-white/10 px-2.5 py-0.5 hover:bg-white/20">{h}</Link>)}</p>
            </div>
            <Link to="/cart" className="relative grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-white/10 transition hover:bg-white/20" aria-label={`Giỏ hàng, ${cartCount} sản phẩm`}>
              <ShoppingCart size={24} strokeWidth={2.2} aria-hidden />
              {cartCount > 0 && <span className="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-[#ff5a4e] px-1 text-[11px] font-bold text-white ring-2 ring-[#0b74c4]">{cartCount}</span>}
            </Link></>}
          </div>
        </div>
      </header>
      <main id="main" className="mx-auto w-full max-w-7xl flex-1 px-4 py-5"><Outlet /></main>
      <AssistantWidget />
      <footer className="mt-6 bg-white px-4 py-10 shadow-[0_-1px_0_#eceef2]">
        <div className="mx-auto grid max-w-7xl gap-6 md:grid-cols-3">
          <div><Logo /><p className="mt-2 text-sm text-ink-soft">Trợ lý mua sắm AI giúp bạn chọn hàng an toàn, sáng suốt hơn.</p></div>
          <div className="text-sm text-ink-soft"><b className="text-ink">Cam kết minh bạch</b><ul className="mt-2 space-y-1"><li>Chỉ số rủi ro là chỉ báo kinh nghiệm, không phải xác suất gian lận.</li><li>AI không tự đặt hàng hay thanh toán thay bạn.</li></ul></div>
          <SourceNotice />
        </div>
      </footer>
    </div>
  );
}
