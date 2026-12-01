import Link from "next/link";
import type { ReactNode } from "react";
import { IconLogo, IconTextSize } from "./icons";

// Từ vựng giao diện dùng chung (Báo Tiêu Dùng, DESIGN.md):
// Đường nét gọn (rounded-md / rounded-lg), ranh giới 1px rõ nét, vùng chạm ≥ 48px, chữ thân bài ≥ 18px.

const btnBase =
  "inline-flex items-center justify-center gap-2 rounded-md px-5 text-lg font-semibold transition-[background-color,border-color,color,transform] duration-150 active:translate-y-px disabled:cursor-not-allowed disabled:active:translate-y-0";

export const btn = {
  primary: `${btnBase} min-h-14 bg-brand text-white hover:bg-brand-hover disabled:border disabled:border-line-strong disabled:bg-surface-alt disabled:text-ink-2`,
  danger: `${btnBase} min-h-14 bg-stop text-white hover:bg-stop-hover`,
  secondary: `${btnBase} min-h-13 border border-ink bg-surface text-ink hover:bg-surface-alt`,
  outline: `${btnBase} min-h-13 border border-brand bg-surface text-brand-ink hover:bg-brand-soft`,
  quiet:
    "inline-flex min-h-12 items-center gap-1.5 rounded-md px-1 font-semibold text-brand-ink underline decoration-brand/40 decoration-2 underline-offset-4 transition-colors hover:decoration-brand",
};

export const field =
  "w-full rounded-md border border-line-strong bg-paper px-4 text-lg text-ink placeholder:text-ink-3 transition-[border-color,box-shadow,background-color] duration-150 focus:border-brand focus:bg-surface focus:shadow-[0_0_0_3px_rgb(22_42_69_/_0.14)] focus:outline-none";

/** Tờ phiếu kiểm chứng (bỏ bóng đổ nặng, dùng đường kẻ biên tập). */
export const card = "rounded-lg border border-line-strong bg-surface";
export const cardFlat = "rounded-lg border border-line bg-surface";

/** Nhãn báo TuTin + dấu khiên kiểm chứng. Bấm về trang chủ. */
export function Wordmark({ onClick, href, subtitle }: { onClick?: () => void; href?: string; subtitle?: string }) {
  const inner = (
    <>
      <IconLogo className="size-8 shrink-0 text-brand" />
      <span className="font-serif text-[1.625rem] font-bold tracking-[-0.02em] text-ink">TuTin</span>
      {subtitle && <span className="hidden border-l border-line-strong pl-3 text-base text-ink-3 lg:inline">{subtitle}</span>}
    </>
  );
  const cls = "flex min-h-12 min-w-0 items-center gap-2.5 rounded-md pr-2";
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

/** Nút phóng chữ 125% cho người lớn tuổi: vùng chạm ≥ 48px, chữ ≥ 16px. */
export function TextSizeToggle({ large, onToggle }: { large: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={large}
      className="inline-flex min-h-12 shrink-0 items-center gap-2 rounded-md border border-line-strong bg-surface px-4 text-base font-semibold text-ink transition-colors hover:border-ink hover:bg-surface-alt aria-pressed:border-brand aria-pressed:bg-brand-soft aria-pressed:text-brand-ink"
    >
      <IconTextSize className="size-5" />
      {large ? "Chữ thường" : "Chữ lớn"}
    </button>
  );
}

/** Khung trang: trang chủ mở rộng 2 cột báo chí (max-w-5xl); các màn chi tiết giữ trục đọc tập trung (max-w-2xl). */
export function Shell({ header, children, wide = false }: { header: ReactNode; children: ReactNode; wide?: boolean }) {
  return (
    <div className={`mx-auto flex w-full flex-1 flex-col px-4 pb-16 pt-3 sm:px-6 sm:pt-5 ${wide ? "max-w-5xl" : "max-w-2xl"}`}>
      <header className="mb-6 flex items-center justify-between gap-2 border-b border-ink pb-3 sm:mb-8">{header}</header>
      {children}
    </div>
  );
}
