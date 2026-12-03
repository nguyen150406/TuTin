"use client";

import Link from "next/link";
import { useAccount, type Account } from "@/lib/ui/account";
import { useLargeText } from "@/lib/ui/text-size";
import { IconUser } from "./icons";
import { ModeSwitch } from "./mode-switch";
import { TextSizeToggle, Wordmark } from "./ui";

// Đầu trang chung của mọi trang TuTin (spec khung chung, mục 1): Logo · công tắc Người mua | Người bán · Chữ lớn · Tài khoản.
// Điện thoại: hàng 1 là logo + Chữ lớn + tài khoản, hàng 2 là công tắc. Máy tính: một hàng, công tắc ở giữa.
// tone="dark": đặt trên dải xanh đậm (trang chủ, Kênh người bán); "light": trên nền giấy (kết quả, trang phụ).
// Đầu trang giữ nguyên cỡ khi bật Chữ lớn (khoảng cách / cỡ chữ tính theo px, không theo rem): phóng 125% thì logo +
// Chữ lớn + tài khoản không còn vừa một hàng trên điện thoại, đầu trang nhảy thành 3 hàng và nút vừa bấm chạy chỗ khác.

export function AppHeader({ mode, tone = "light", onHome }: { mode: "mua" | "ban"; tone?: "dark" | "light"; onHome?: () => void }) {
  const [large, toggleLarge] = useLargeText();
  const account = useAccount();
  const onDark = tone === "dark";
  const home = mode === "ban" ? "/ban-hang" : "/";
  return (
    <header className="flex flex-wrap items-center gap-x-2 gap-y-3 [--spacing:4px] [--text-base:16px] [--text-sm:14px]">
      <Wordmark light={onDark} href={onHome ? undefined : home} onClick={onHome} subtitle={mode === "ban" ? "Kênh người bán" : undefined} />
      <div className="order-last w-full sm:order-none sm:mx-auto sm:w-auto">
        <ModeSwitch mode={mode} light={onDark} />
      </div>
      <div className="ml-auto flex items-center gap-2 sm:ml-0">
        <TextSizeToggle light={onDark} large={large} onToggle={toggleLarge} />
        <AccountLink account={account} next={home} onDark={onDark} />
      </div>
    </header>
  );
}

function AccountLink({ account, next, onDark }: { account: Account | null | undefined; next: string; onDark: boolean }) {
  const name = account ? (account.is_demo ? "Shop mẫu" : account.shop_name) : undefined;
  const tone = onDark ? "border border-sky/30 bg-white/10 text-white hover:bg-white/20" : "bg-surface text-ink shadow-card hover:bg-surface-alt";
  return (
    <Link
      href={`/tai-khoan?next=${encodeURIComponent(next)}`}
      aria-label={name ? `Tài khoản: ${name}` : "Đăng nhập"}
      className={`inline-flex min-h-12 min-w-12 shrink-0 items-center justify-center gap-2 rounded-full text-base font-bold transition-colors sm:px-4 ${tone}`}
    >
      {name ? (
        <span aria-hidden className={`flex size-8 items-center justify-center rounded-full text-sm font-extrabold uppercase ${onDark ? "bg-sky text-navy" : "bg-navy text-white"}`}>
          {account?.shop_name.trim().charAt(0) || "T"}
        </span>
      ) : (
        <IconUser className="size-5" />
      )}
      <span className="hidden max-w-[160px] truncate sm:inline">{name ?? "Đăng nhập"}</span>
    </Link>
  );
}
