import Link from "next/link";
import type { ReactNode } from "react";
import { IconLogo, IconTextSize } from "./icons";

// Từ vựng giao diện dùng chung (SAA-44): một kiểu nút chính, một kiểu nút phụ, một kiểu ô nhập.
// Màn nào cũng lấy từ đây để nút "Kiểm tra" và nút "Canh giá" trông như cùng một sản phẩm.

const btnBase =
  "inline-flex items-center justify-center gap-2 rounded-xl px-6 text-lg font-semibold transition-[background-color,border-color,color,transform] duration-150 active:translate-y-px disabled:cursor-not-allowed disabled:active:translate-y-0";

export const btn = {
  primary: `${btnBase} min-h-14 bg-brand text-white shadow-button hover:bg-brand-hover disabled:bg-line disabled:text-ink-3 disabled:shadow-none`,
  danger: `${btnBase} min-h-14 bg-stop text-white shadow-button hover:bg-[#8f1c13]`,
  secondary: `${btnBase} min-h-13 border border-line-strong bg-surface text-ink hover:border-ink-3 hover:bg-paper`,
  outline: `${btnBase} min-h-13 border-2 border-brand bg-surface text-brand-ink hover:bg-brand-soft`,
  quiet: "inline-flex min-h-11 items-center gap-1.5 font-semibold text-brand-ink underline decoration-brand/40 decoration-2 underline-offset-4 transition-colors hover:decoration-brand",
};

export const field =
  "w-full rounded-xl border border-line-strong bg-surface px-4 text-lg text-ink placeholder:text-ink-3 transition-[border-color,box-shadow] duration-150 focus:border-brand focus:shadow-[0_0_0_4px_rgb(11_93_71_/_0.14)] focus:outline-none";

/** Thẻ nổi (có bóng) và thẻ phẳng (danh sách, phần chi tiết). Không ghép hai lớp mâu thuẫn như `shadow-card shadow-none`. */
export const card = "rounded-2xl border border-line bg-surface shadow-card";
export const cardFlat = "rounded-2xl border border-line bg-surface";

/** Chữ TuTin + dấu kiểm trong khiên. Bấm về trang chủ. */
export function Wordmark({ onClick, href }: { onClick?: () => void; href?: string }) {
  const inner = (
    <>
      <IconLogo className="size-8 text-brand" />
      <span className="text-[1.375rem] font-extrabold tracking-[-0.02em] text-ink">TuTin</span>
    </>
  );
  const cls = "flex min-h-11 items-center gap-2 rounded-lg";
  return href ? (
    <Link href={href} className={cls} aria-label="TuTin – về trang chủ">
      {inner}
    </Link>
  ) : (
    <button type="button" onClick={onClick} className={cls} aria-label="TuTin – về trang chủ">
      {inner}
    </button>
  );
}

export function TextSizeToggle({ large, onToggle }: { large: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={large}
      className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line-strong bg-surface px-4 text-base font-semibold text-ink-2 transition-colors hover:border-ink-3 aria-pressed:border-brand aria-pressed:bg-brand-soft aria-pressed:text-brand-ink"
    >
      <IconTextSize className="size-5" />
      {large ? "Chữ thường" : "Chữ lớn"}
    </button>
  );
}

/** Khung trang: cột giữa, đầu trang có logo (+ nút chữ lớn nếu có). */
export function Shell({ header, children }: { header: ReactNode; children: ReactNode }) {
  return (
    <div className="mx-auto flex w-full max-w-xl flex-1 flex-col px-5 pb-14 pt-3 sm:px-6 sm:pt-6">
      <header className="mb-7 flex items-center justify-between gap-3">{header}</header>
      {children}
    </div>
  );
}
