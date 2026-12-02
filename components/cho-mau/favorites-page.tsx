"use client";

import Link from "next/link";
import { useState } from "react";
import { askTuTin, usePageContext } from "@/lib/ui/assistant-bus";
import { addToCart, toggleFavorite, useFavorites } from "@/lib/ui/cart";
import { vnd } from "@/lib/ui/check-state";
import { useMiniProducts } from "@/lib/ui/products";
import { IconHeart, IconLogo } from "../icons";
import { ChoMauFrame } from "./frame";
import { ProductImg } from "./product-img";

// Danh sách yêu thích (lưu trên máy): bỏ thích, thêm nhanh vào giỏ (món không cần chọn phân loại), nhờ TuTin so sánh.

export function FavoritesPage() {
  usePageContext({ page: "favorites", title: "Yêu thích" });
  const ids = useFavorites();
  const { products, loading } = useMiniProducts(ids);
  const [added, setAdded] = useState<string | undefined>();
  const list = ids.flatMap((id) => (products.has(id) ? [products.get(id)!] : []));
  return (
    <ChoMauFrame>
      <h1 className="text-2xl font-extrabold tracking-[-0.02em]">Yêu thích {ids.length > 0 && <span className="text-lg font-bold text-[#55625f]">({ids.length})</span>}</h1>
      {ids.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-[#c9d6d2] bg-white px-4 py-10 text-center">
          <IconHeart className="size-12 text-[#c9d6d2]" />
          <p className="text-lg font-bold">Chưa có món yêu thích</p>
          <p className="max-w-md text-base text-[#55625f]">Bấm biểu tượng trái tim ở trang sản phẩm để lưu lại món muốn mua sau.</p>
          <Link href="/" className="inline-flex min-h-12 items-center rounded-xl bg-[#0f766e] px-5 text-base font-bold text-white hover:bg-[#0b5f56]">
            Dạo Chợ Mẫu
          </Link>
        </div>
      ) : (
        <>
          {list.length >= 2 && (
            <button type="button" onClick={() => askTuTin(`So sánh giúp tôi các món yêu thích: ${list.slice(0, 4).map((p) => p.name.split(" ").slice(0, 6).join(" ")).join("; ")}`)} className="inline-flex min-h-11 items-center gap-2 self-start rounded-full border border-[#c9daf0] bg-[#f3f8fd] px-4 text-base font-semibold text-[#1c4d8d] hover:border-[#1c4d8d]">
              <IconLogo className="size-5 [--logo-check:#f3f8fd]" /> Nhờ TuTin so sánh các món này
            </button>
          )}
          {loading && list.length === 0 && <p className="text-base text-[#55625f]">Đang tải…</p>}
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {list.map((p) => (
              <li key={p.id} className="flex flex-col overflow-hidden rounded-xl border border-[#e1e8e6] bg-white">
                <Link href={`/sp/${p.id}`} className="block aspect-square border-b border-[#eef2f1] p-2">
                  <ProductImg path={p.img} alt={p.name} className="size-full" />
                </Link>
                <div className="flex flex-1 flex-col gap-1.5 p-3">
                  <Link href={`/sp/${p.id}`} className="line-clamp-2 text-[15px] leading-snug hover:text-[#0b5f56]">
                    {p.name}
                  </Link>
                  <span className="mt-auto text-lg font-extrabold text-[#c2410c]">{vnd(p.price)}</span>
                  <div className="flex gap-1.5">
                    {p.options.length === 0 ? (
                      <button
                        type="button"
                        onClick={() => {
                          addToCart([{ product_id: p.id, options: {}, quantity: 1 }]);
                          setAdded(p.id);
                        }}
                        className="min-h-10 flex-1 rounded-lg bg-[#0f766e] px-2 text-sm font-bold text-white hover:bg-[#0b5f56]"
                      >
                        {added === p.id ? "Đã thêm ✓" : "Thêm vào giỏ"}
                      </button>
                    ) : (
                      <Link href={`/sp/${p.id}`} className="flex min-h-10 flex-1 items-center justify-center rounded-lg border-2 border-[#0f766e] px-2 text-sm font-bold text-[#0b5f56]">
                        Chọn phân loại
                      </Link>
                    )}
                    <button type="button" aria-label={`Bỏ thích ${p.name}`} onClick={() => toggleFavorite(p.id)} className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-[#f2c9c9] text-[#c2410c] hover:bg-[#fdf1f1]">
                      <IconHeart filled className="size-5" />
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </ChoMauFrame>
  );
}
