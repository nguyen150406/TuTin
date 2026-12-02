"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { openTuTin } from "@/lib/ui/assistant-bus";
import { IconBox, IconHome, IconLogo, IconUser, IconWallet } from "../icons";

// Thanh điều hướng dưới đáy trên điện thoại (như app sàn thật); nút giữa mở trợ lý TuTin.

const TABS = [
  { href: "/", label: "Trang chủ", icon: IconHome },
  { href: "/ngan-sach", label: "Ngân sách", icon: IconWallet },
  { href: "#tutin", label: "Hỏi TuTin", icon: IconLogo },
  { href: "/don", label: "Đơn mua", icon: IconBox },
  { href: "/ho-so", label: "Tôi", icon: IconUser },
] as const;

export function TabBar() {
  const path = usePathname();
  return (
    <nav aria-label="Điều hướng chính" className="fixed inset-x-0 bottom-0 z-30 border-t border-[#dfe7e4] bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
      <ul className="mx-auto grid max-w-md grid-cols-5">
        {TABS.map((t) => {
          const Icon = t.icon;
          if (t.href === "#tutin")
            return (
              <li key={t.href} className="flex justify-center">
                <button type="button" onClick={openTuTin} className="-mt-5 flex flex-col items-center gap-0.5 text-xs font-bold text-[#1c4d8d]">
                  <span className="flex size-13 items-center justify-center rounded-full bg-[#0f2854] text-white shadow-[0_8px_20px_-8px_rgba(15,40,84,0.7)] ring-4 ring-white">
                    <IconLogo className="size-7 [--logo-check:#0f2854]" />
                  </span>
                  {t.label}
                </button>
              </li>
            );
          const on = t.href === "/" ? path === "/" : path.startsWith(t.href);
          return (
            <li key={t.href}>
              <Link href={t.href} aria-current={on ? "page" : undefined} className={`flex min-h-15 flex-col items-center justify-center gap-0.5 text-xs font-semibold ${on ? "text-[#0f766e]" : "text-[#55625f]"}`}>
                <Icon className="size-6" />
                {t.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
