"use client";

import Link from "next/link";
import { useCart } from "@/lib/ui/cart";
import { IconCart } from "../icons";

/** Nút giỏ hàng trên đầu trang, kèm số món (đọc giỏ trên máy). */
export function CartLink() {
  const n = useCart().reduce((s, l) => s + l.quantity, 0);
  return (
    <Link href="/gio-hang" className="relative flex min-h-11 items-center gap-2 rounded-lg px-2 text-base font-bold hover:bg-white/10" aria-label={`Giỏ hàng, ${n} món`}>
      <span className="relative">
        <IconCart className="size-6" />
        {n > 0 && <span className="absolute -right-2 -top-2 flex min-w-5 items-center justify-center rounded-full bg-[#fbbf24] px-1 text-xs font-extrabold leading-5 text-[#3b2a00]">{n > 99 ? "99+" : n}</span>}
      </span>
      <span className="hidden sm:inline">Giỏ hàng</span>
    </Link>
  );
}
