"use client";

import { useState, type ReactNode } from "react";

/** Ảnh đã tải xong mà không có điểm ảnh nào = hỏng (404, bị chặn). */
export function imageBroken(img: { complete: boolean; naturalWidth: number }): boolean {
  return img.complete && img.naturalWidth === 0;
}

/**
 * Ảnh món hàng do công cụ trả (Tiki API, trang đã đọc). Chỉ nhận https; không gửi Referer; ảnh hỏng thì ẩn,
 * hiện `fallback` (nếu có) để bố cục giữ như khi không có ảnh. Không lưu ảnh.
 * Trang dựng sẵn trên máy chủ (/r/[id]): ảnh có thể hỏng trước khi React gắn onError, nên kiểm thêm lúc gắn vào trang.
 */
export function ProductImage({ src, alt, className = "", fallback = null }: { src?: string; alt: string; className?: string; fallback?: ReactNode }) {
  const [failed, setFailed] = useState(false);
  if (!src || !src.startsWith("https://") || failed) return <>{fallback}</>;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- ảnh ngoài (Tiki CDN), không qua tối ưu ảnh của Next
    <img
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      ref={(img) => {
        if (img && imageBroken(img)) setFailed(true);
      }}
      onError={() => setFailed(true)}
      className={`shrink-0 rounded-2xl border border-line bg-surface-alt object-contain ${className}`}
    />
  );
}
