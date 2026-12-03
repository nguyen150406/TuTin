"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useDeferredValue, useMemo, useState } from "react";
import type { Category, ProductCard } from "@/lib/cho-mau/products";
import { vnd } from "@/lib/ui/check-state";
import { IconSearch, IconStar } from "../icons";
import { ProductImg } from "./product-img";

// Trang chủ Chợ Mẫu: tìm, lọc danh mục, sắp xếp ngay trên trình duyệt (toàn bộ danh sách thẻ đã gửi kèm trang).

const PAGE = 24;
type Sort = "ban_chay" | "gia_thap" | "gia_cao" | "giam_nhieu";
const SORTS: [Sort, string][] = [
  ["ban_chay", "Bán chạy"],
  ["gia_thap", "Giá thấp"],
  ["gia_cao", "Giá cao"],
  ["giam_nhieu", "Giảm nhiều"],
];

/** Bỏ dấu, chữ thường – để gõ "noi chien" vẫn ra "Nồi chiên". */
const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();

const discount = (p: ProductCard) => (p.list_price && p.list_price > p.price ? Math.round((1 - p.price / p.list_price) * 100) : 0);

export const soldText = (n: number) => (n >= 1000 ? `${(n / 1000).toLocaleString("vi-VN", { maximumFractionDigits: 1 })}k` : String(n));

export function ProductTile({ p, eager }: { p: ProductCard; eager?: boolean }) {
  const off = discount(p);
  return (
    <Link href={`/cho-mau/sp/${p.id}`} className="group flex h-full flex-col overflow-hidden rounded-xl border border-[#e1e8e6] bg-white transition-[border-color,box-shadow] hover:border-[#0f766e] hover:shadow-[0_6px_20px_-12px_rgba(15,118,110,0.45)]">
      <span className="relative block aspect-square border-b border-[#eef2f1] bg-white p-2">
        <ProductImg path={p.img} alt={p.name} className="size-full" eager={eager} />
        {off >= 5 && <span className="absolute left-2 top-2 rounded-md bg-[#c2410c] px-1.5 py-0.5 text-sm font-extrabold text-white">-{off}%</span>}
      </span>
      <span className="flex flex-1 flex-col gap-1 p-3">
        <span className="line-clamp-2 text-[15px] leading-snug text-[#16302c] group-hover:text-[#0b5f56]">{p.name}</span>
        <span className="mt-auto flex flex-wrap items-baseline gap-x-2 pt-1">
          <span className="text-lg font-extrabold text-[#c2410c]">{vnd(p.price)}</span>
          {off >= 5 && <span className="text-sm text-[#7b8986] line-through">{vnd(p.list_price!)}</span>}
        </span>
        <span className="flex items-center gap-1.5 text-sm text-[#55625f]">
          {p.rating ? (
            <>
              <IconStar className="size-4 fill-[#f59e0b] text-[#f59e0b]" />
              {p.rating.toLocaleString("vi-VN")}
              <span aria-hidden className="text-[#c4ceca]">
                |
              </span>
            </>
          ) : null}
          Đã bán {soldText(p.sold)}
        </span>
      </span>
    </Link>
  );
}

export function Storefront({ products, categories }: { products: ProductCard[]; categories: Category[] }) {
  const router = useRouter();
  const sp = useSearchParams();
  const [q, setQ] = useState(sp.get("q") ?? "");
  const cat = sp.get("dm") ?? "";
  const sort = (SORTS.find(([k]) => k === sp.get("sx"))?.[0] ?? "ban_chay") as Sort;
  const [shown, setShown] = useState(PAGE);
  const dq = useDeferredValue(q);

  const setParam = (k: string, v: string) => {
    const next = new URLSearchParams(sp.toString());
    if (v) next.set(k, v);
    else next.delete(k);
    if (q.trim()) next.set("q", q.trim());
    else next.delete("q");
    setShown(PAGE);
    router.replace(`/cho-mau${next.size ? `?${next}` : ""}`, { scroll: false });
  };

  const list = useMemo(() => {
    const words = fold(dq).split(/\s+/).filter(Boolean);
    const hit = products.filter((p) => (!cat || p.cat === cat) && words.every((w) => fold(`${p.name} ${p.brand ?? ""}`).includes(w)));
    const by: Record<Sort, (a: ProductCard, b: ProductCard) => number> = {
      ban_chay: (a, b) => b.sold - a.sold,
      gia_thap: (a, b) => a.price - b.price,
      gia_cao: (a, b) => b.price - a.price,
      giam_nhieu: (a, b) => discount(b) - discount(a) || b.sold - a.sold,
    };
    return hit.sort(by[sort]);
  }, [products, dq, cat, sort]);

  const catName = categories.find((c) => c.key === cat)?.name;

  return (
    <>
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          setParam("dm", cat);
        }}
        className="flex items-center rounded-xl border-2 border-[#0f766e] bg-white"
      >
        <label htmlFor="cm-search" className="sr-only">
          Tìm sản phẩm trên Chợ Mẫu
        </label>
        <IconSearch className="ml-3 size-5 shrink-0 text-[#55625f]" />
        <input
          id="cm-search"
          type="search"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setShown(PAGE);
          }}
          placeholder="Tìm áo thun, tai nghe, nồi chiên…"
          className="min-h-12 w-full min-w-0 bg-transparent px-3 text-base outline-none placeholder:text-[#7b8986]"
        />
        <button type="submit" className="m-1 min-h-10 shrink-0 rounded-lg bg-[#0f766e] px-4 text-base font-bold text-white hover:bg-[#0b5f56]">
          Tìm
        </button>
      </form>

      <nav aria-label="Danh mục" className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none]">
        <ul className="flex w-max gap-2 pb-1">
          {[{ key: "", name: "Tất cả" }, ...categories].map((c) => {
            const on = c.key === cat;
            return (
              <li key={c.key || "all"}>
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() => setParam("dm", c.key)}
                  className={`min-h-11 rounded-full border px-4 text-base font-semibold transition-colors ${on ? "border-[#0f766e] bg-[#0f766e] text-white" : "border-[#d5dfdc] bg-white text-[#2d4642] hover:border-[#0f766e]"}`}
                >
                  {c.name}
                </button>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-extrabold tracking-[-0.01em]">
          {dq.trim() ? `Kết quả cho "${dq.trim()}"` : (catName ?? "Gợi ý hôm nay")}
          <span className="ml-2 text-base font-semibold text-[#55625f]">{list.length} sản phẩm</span>
        </h1>
        <div role="group" aria-label="Sắp xếp" className="flex rounded-lg border border-[#d5dfdc] bg-white p-0.5">
          {SORTS.map(([k, label]) => (
            <button
              key={k}
              type="button"
              aria-pressed={sort === k}
              onClick={() => setParam("sx", k === "ban_chay" ? "" : k)}
              className={`min-h-10 rounded-md px-3 text-sm font-bold transition-colors ${sort === k ? "bg-[#e3f1ee] text-[#0b5f56]" : "text-[#55625f] hover:text-[#16302c]"}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {list.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-[#c9d6d2] bg-white px-6 py-12 text-center">
          <p className="text-lg font-bold">Không có sản phẩm nào khớp</p>
          <p className="text-base text-[#55625f]">Thử từ khóa ngắn hơn, hoặc xem tất cả danh mục.</p>
          <button
            type="button"
            onClick={() => {
              setQ("");
              router.replace("/cho-mau", { scroll: false });
            }}
            className="min-h-11 rounded-full border border-[#0f766e] px-5 text-base font-bold text-[#0f766e]"
          >
            Xem tất cả
          </button>
        </div>
      ) : (
        <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3 lg:grid-cols-4 xl:grid-cols-5">
          {list.slice(0, shown).map((p, i) => (
            <li key={p.id}>
              <ProductTile p={p} eager={i < 4} />
            </li>
          ))}
        </ul>
      )}
      {list.length > shown && (
        <button type="button" onClick={() => setShown((n) => n + PAGE)} className="mx-auto min-h-12 rounded-full border-2 border-[#0f766e] bg-white px-8 text-base font-bold text-[#0f766e] hover:bg-[#e3f1ee]">
          Xem thêm {Math.min(PAGE, list.length - shown)} sản phẩm
        </button>
      )}
    </>
  );
}
