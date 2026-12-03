"use client";

import { useState } from "react";
import { imgUrl, type ImgSize } from "@/lib/cho-mau/img";
import { IconBasket } from "../icons";

/** Ảnh sản phẩm từ CDN; lỗi tải thì hiện ô trống có biểu tượng thay vì ảnh vỡ. */
export function ProductImg({ path, alt, size = 400, className = "", eager = false }: { path?: string; alt: string; size?: ImgSize; className?: string; eager?: boolean }) {
  const [broken, setBroken] = useState(false);
  if (!path || broken)
    return (
      <span role="img" aria-label={alt} className={`flex items-center justify-center bg-[#eef2f1] text-[#9aa8a5] ${className}`}>
        <IconBasket className="size-1/3 max-h-12 max-w-12" />
      </span>
    );
  return (
    // Ảnh ngoài (CDN Tiki) đã có sẵn bản thu nhỏ theo kích thước, không cần qua bộ tối ưu ảnh của Next.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={imgUrl(path, size)}
      alt={alt}
      loading={eager ? "eager" : "lazy"}
      decoding="async"
      width={size}
      height={size}
      onError={() => setBroken(true)}
      className={`bg-white object-contain ${className}`}
    />
  );
}
