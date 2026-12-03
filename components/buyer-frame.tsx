"use client";

import Link from "next/link";
import { useEffect, useRef, type ComponentType, type ReactNode } from "react";
import { buyerNav, isHomeSection, navItem, stripScroll, type BuyerNavItem, type BuyerSection, type HomeSection } from "@/lib/ui/buyer-nav";
import { AppHeader } from "./app-header";
import { IconBox, IconClock, IconSearch, IconSend, IconSparkle, IconUser, IconUsers, IconWallet } from "./icons";

// Khung chung các trang Người mua (spec 03/12, phương án A): dải đầu trang xanh + menu trái chia nhóm + vùng nội dung.
// Máy tính: menu dọc trong thẻ trắng, dính khi cuộn. Điện thoại / máy tính bảng: dải nút cuộn ngang dính sát mép trên
// (đầu trang không dính để khỏi chiếm nửa màn hình nhỏ khi bật Chữ lớn).

const ICON: Record<BuyerSection, ComponentType<{ className?: string }>> = {
  kiem: IconSearch,
  tu_van: IconSparkle,
  chuyen_tien: IconSend,
  doi_tra: IconBox,
  nguoi_than: IconUsers,
  ho_so: IconUser,
  ngan_sach: IconWallet,
  da_kiem: IconClock,
};

export function BuyerFrame({
  active,
  family,
  showTitle = true,
  onHome,
  onSection,
  children,
}: {
  active: BuyerSection;
  family: boolean;
  /** Tiêu đề + mô tả của mục; tắt khi đang hiện tiến trình / kết quả. */
  showTitle?: boolean;
  onHome?: () => void;
  /** Có thì bấm 4 mục của trang chủ đổi nội dung tại chỗ (không tải lại trang). */
  onSection?: (s: HomeSection) => void;
  children: ReactNode;
}) {
  const cur = navItem(active);
  const navRef = useRef<HTMLElement>(null);
  // Điện thoại: dải menu cuộn ngang tới mục đang mở (vd Hồ sơ nằm cuối dải), để người dùng thấy mình đang ở đâu.
  useEffect(() => {
    const nav = navRef.current;
    const el = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !el || nav.scrollWidth <= nav.clientWidth) return;
    const left = el.getBoundingClientRect().left - nav.getBoundingClientRect().left + nav.scrollLeft;
    nav.scrollLeft = stripScroll(nav.scrollLeft, nav.clientWidth, left, el.offsetWidth);
  }, [active]);
  return (
    <div className="flex flex-1 flex-col">
      <div className="bg-hero relative overflow-hidden">
        <span aria-hidden className="rings -right-28 -top-28 w-[22rem] lg:-top-48 lg:right-[8%] lg:w-[36rem]" />
        <div className="relative mx-auto w-full max-w-6xl px-4 py-3 sm:px-6 sm:py-4">
          <AppHeader mode="mua" tone="dark" onHome={onHome} />
        </div>
      </div>

      <div className="mx-auto grid w-full max-w-6xl flex-1 grid-cols-[minmax(0,1fr)] content-start gap-4 px-4 pb-16 sm:px-6 lg:grid-cols-[250px_minmax(0,1fr)] lg:gap-8 lg:pt-8">
        <aside className="sticky top-0 z-20 -mx-4 min-w-0 border-b border-line bg-paper/95 px-4 py-2.5 backdrop-blur sm:-mx-6 sm:px-6 lg:top-6 lg:z-auto lg:mx-0 lg:self-start lg:border-0 lg:bg-transparent lg:p-0 lg:backdrop-blur-none">
          <nav
            ref={navRef}
            aria-label="Các mục của người mua"
            className="flex gap-2 overflow-x-auto [scrollbar-width:none] lg:block lg:overflow-visible lg:rounded-lg lg:bg-surface lg:p-3 lg:shadow-card [&::-webkit-scrollbar]:hidden"
          >
            {buyerNav({ family }).map((g) => (
              <div key={g.group} className="contents lg:block lg:not-first:mt-4">
                <p className="hidden px-3 pb-1.5 text-sm font-bold uppercase tracking-[0.08em] text-ink-3 lg:block">{g.group}</p>
                {g.items.map((item) => (
                  <NavLink key={item.key} item={item} current={item.key === active} onSection={onSection} />
                ))}
              </div>
            ))}
          </nav>
        </aside>

        <div className="@container flex min-w-0 flex-col gap-5">
          {showTitle && (
            <div className="flex flex-col gap-1.5">
              <h1 className="text-[1.75rem] font-extrabold leading-tight tracking-[-0.03em] text-ink sm:text-[2rem]">{cur.label}</h1>
              <p className="max-w-[62ch] text-lg leading-relaxed text-ink-2">{cur.desc}</p>
            </div>
          )}
          {children}
        </div>
      </div>
    </div>
  );
}

function NavLink({ item, current, onSection }: { item: BuyerNavItem; current: boolean; onSection?: (s: HomeSection) => void }) {
  const Icon = ICON[item.key];
  const key = item.key;
  return (
    <Link
      href={item.href}
      aria-current={current ? "page" : undefined}
      onClick={
        onSection && isHomeSection(key)
          ? (e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return; // mở tab mới vẫn theo link
              e.preventDefault();
              onSection(key);
            }
          : undefined
      }
      className={`flex min-h-12 shrink-0 items-center gap-2 whitespace-nowrap rounded-full border px-4 text-base font-semibold transition-colors lg:w-full lg:gap-3 lg:rounded-xl lg:border-0 lg:px-3 lg:whitespace-normal ${
        current ? "border-brand bg-brand text-white lg:bg-brand-soft lg:text-brand-ink" : "border-line bg-surface text-ink-2 hover:text-ink lg:bg-transparent lg:hover:bg-surface-alt"
      }`}
    >
      <Icon className="size-5 shrink-0" />
      <span className="min-w-0 leading-tight lg:flex-1">{item.label}</span>
      {item.ai && (
        <span className={`rounded-full px-2 text-xs font-bold leading-5 ${current ? "bg-white/20 text-white lg:bg-brand lg:text-white" : "bg-brand text-white"}`}>AI</span>
      )}
    </Link>
  );
}
