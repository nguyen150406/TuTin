import Link from "next/link";
import type { ReactNode } from "react";
import { IconLogo, IconTextSize } from "./icons";

// Từ vựng giao diện dùng chung ("Xanh tin cậy", DESIGN.md):
// Nút dạng viên thuốc, thẻ trắng bo 22px có bóng mềm, vùng chạm ≥ 48px, chữ thân bài ≥ 18px.

const btnBase =
  "inline-flex items-center justify-center gap-2 rounded-full px-6 text-lg font-bold transition-[background-color,border-color,color,transform,box-shadow] duration-150 active:scale-[0.98] disabled:cursor-not-allowed disabled:active:scale-100";

export const btn = {
  primary: `${btnBase} min-h-14 bg-cta text-white shadow-cta hover:bg-cta-hover disabled:bg-none disabled:bg-line-strong disabled:text-white disabled:shadow-none`,
  danger: `${btnBase} min-h-14 bg-stop text-white shadow-[0_10px_20px_-10px_rgb(207_47_51_/_0.8)] hover:bg-stop-hover`,
  secondary: `${btnBase} min-h-13 bg-surface-alt text-ink hover:bg-line`,
  outline: `${btnBase} min-h-13 border-2 border-brand bg-surface text-brand-ink hover:bg-brand-soft`,
  quiet:
    "inline-flex min-h-12 items-center gap-1.5 rounded-md px-1 font-bold text-brand-ink underline decoration-brand/30 decoration-2 underline-offset-4 transition-colors hover:decoration-brand",
};

export const field =
  "w-full rounded-2xl border-2 border-line bg-surface px-4 text-lg text-ink placeholder:text-[#8fa1ba] transition-[border-color,box-shadow] duration-150 focus:border-brand focus:shadow-[0_0_0_4px_rgb(73_136_196_/_0.22)] focus:outline-none";

/** Thẻ trắng chính (bóng mềm, không viền đậm). */
export const card = "rounded-lg bg-surface shadow-card";
export const cardFlat = "rounded-lg bg-surface shadow-card";

/** Nhãn TuTin + khiên kiểm chứng. `light`: đặt trên nền xanh đậm. Bấm về trang chủ. */
export function Wordmark({ onClick, href, subtitle, light = false }: { onClick?: () => void; href?: string; subtitle?: string; light?: boolean }) {
  const inner = (
    <>
      <span
        className={`flex size-10 shrink-0 items-center justify-center rounded-[12px] ${light ? "bg-sky text-navy [--logo-check:#bde8f5]" : "bg-navy text-sky [--logo-check:#0f2854]"}`}
      >
        <IconLogo className="size-6" />
      </span>
      <span className={`text-[24px] font-extrabold tracking-[-0.03em] ${light ? "text-white" : "text-ink"}`}>TuTin</span>
      {subtitle && (
        <span className={`hidden border-l pl-3 text-base font-medium lg:inline ${light ? "border-sky/35 text-white/75" : "border-line-strong text-ink-3"}`}>{subtitle}</span>
      )}
    </>
  );
  const cls = "flex min-h-12 min-w-0 items-center gap-2.5 rounded-xl pr-2";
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
export function TextSizeToggle({ large, onToggle, light = false }: { large: boolean; onToggle: () => void; light?: boolean }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={large}
      className={`inline-flex min-h-12 shrink-0 items-center gap-2 rounded-full px-4 text-base font-bold transition-colors ${
        light
          ? "border border-sky/30 bg-white/10 text-white hover:bg-white/20 aria-pressed:bg-sky aria-pressed:text-navy"
          : "bg-surface text-ink shadow-card hover:bg-surface-alt aria-pressed:bg-brand-soft aria-pressed:text-brand-ink"
      }`}
    >
      <IconTextSize className="size-5 shrink-0 max-[379px]:hidden" />
      {large ? "Chữ thường" : "Chữ lớn"}
    </button>
  );
}

/** Khung trang: đầu trang chung rộng như trang chủ (max-w-6xl) để nằm một hàng trên máy tính; nội dung chi tiết giữ
 * trục đọc tập trung (max-w-2xl), `wide` thì rộng theo đầu trang. */
export function Shell({ header, children, wide = false }: { header: ReactNode; children: ReactNode; wide?: boolean }) {
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-4 pb-16 pt-3 sm:px-6 sm:pt-5">
      <div className="mb-5 sm:mb-7">{header}</div>
      <div className={`mx-auto flex w-full flex-1 flex-col ${wide ? "" : "max-w-2xl"}`}>{children}</div>
    </div>
  );
}

/** Nhãn số nguồn / bằng chứng [1] bấm cuộn tới danh sách nguồn. */
export const refChip =
  "ml-1.5 inline-flex min-h-7 min-w-7 items-center justify-center rounded-lg bg-surface-alt px-1.5 align-baseline font-mono text-sm font-bold text-brand-ink transition-colors hover:bg-sky";
