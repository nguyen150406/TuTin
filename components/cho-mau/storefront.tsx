"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useDeferredValue, useMemo, useState } from "react";
import { VOUCHERS } from "@/lib/cho-mau/pricing";
import type { Category, ProductCard } from "@/lib/cho-mau/products";
import { matchScore, qualityOf } from "@/lib/cho-mau/search";
import { fitsProfile, preferredCategories } from "@/lib/personal/fit";
import { askTuTin } from "@/lib/ui/assistant-bus";
import { vnd } from "@/lib/ui/check-state";
import { useProfile } from "@/lib/ui/profile";
import { IconCheck, IconLogo, IconSearch, IconStar, IconTicket } from "../icons";
import { ProductImg } from "./product-img";

// Trang chủ Chợ Mẫu: tìm (không dấu vẫn ra), lọc danh mục / giá / sao / giảm giá, sắp xếp ngay trên trình duyệt
// (toàn bộ thẻ sản phẩm gửi kèm trang). Thêm hàng "Dành cho bạn" theo hồ sơ trên máy và lối tắt hỏi TuTin.

const PAGE = 24;
type Sort = "phu_hop" | "ban_chay" | "gia_thap" | "gia_cao" | "giam_nhieu" | "danh_gia";
const SORTS: [Sort, string][] = [
  ["ban_chay", "Bán chạy"],
  ["danh_gia", "Đánh giá cao"],
  ["gia_thap", "Giá thấp"],
  ["gia_cao", "Giá cao"],
  ["giam_nhieu", "Giảm nhiều"],
];
const PRICES: [string, string, number, number][] = [
  ["duoi-200k", "Dưới 200k", 0, 200_000],
  ["200-500k", "200k – 500k", 200_000, 500_000],
  ["500k-1tr", "500k – 1 triệu", 500_000, 1_000_000],
  ["1-5tr", "1 – 5 triệu", 1_000_000, 5_000_000],
  ["tren-5tr", "Trên 5 triệu", 5_000_000, Infinity],
];

const discount = (p: ProductCard) => (p.list_price && p.list_price > p.price ? Math.round((1 - p.price / p.list_price) * 100) : 0);

export const soldText = (n: number) => (n >= 1000 ? `${(n / 1000).toLocaleString("vi-VN", { maximumFractionDigits: 1 })}k` : String(n));

export function ProductTile({ p, eager }: { p: ProductCard; eager?: boolean }) {
  const off = discount(p);
  return (
    <Link href={`/sp/${p.id}`} className="group flex h-full flex-col overflow-hidden rounded-xl border border-[#e1e8e6] bg-white transition-[border-color,box-shadow] hover:border-[#0f766e] hover:shadow-[0_6px_20px_-12px_rgba(15,118,110,0.45)]">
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

function Row({ title, items, note }: { title: string; items: ProductCard[]; note?: React.ReactNode }) {
  if (!items.length) return null;
  return (
    <section className="flex flex-col gap-2.5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-extrabold">{title}</h2>
        {note}
      </div>
      <ul className="-mx-4 flex snap-x gap-2.5 overflow-x-auto px-4 pb-1 [scrollbar-width:thin]">
        {items.map((p) => (
          <li key={p.id} className="w-40 shrink-0 snap-start sm:w-44">
            <ProductTile p={p} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function TuTinStrip() {
  const asks = ["Soạn giỏ đi cắm trại 2 người dưới 1,5 triệu", "Quà sinh nhật cho mẹ tầm 500k", "Mua giúp tôi nồi cơm điện tốt nhất dưới 1 triệu"];
  return (
    <section className="grid gap-3 overflow-hidden rounded-2xl bg-[#0f2854] p-4 text-white md:grid-cols-[minmax(0,1fr)_auto] md:items-center md:p-5">
      <div className="flex items-start gap-3">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-white/12">
          <IconLogo className="size-7 [--logo-check:#0f2854]" />
        </span>
        <div className="flex flex-col gap-1">
          <p className="text-lg font-extrabold leading-snug">Nhờ TuTin mua giúp – từ tìm món tới đặt hàng</p>
          <p className="text-base text-white/80">Nói nhu cầu và ngân sách: TuTin soạn cả giỏ, chọn size theo số đo, áp mã lợi nhất, nhắc khi sắp vượt ngân sách.</p>
        </div>
      </div>
      <ul className="flex flex-col gap-2 md:max-w-sm">
        {asks.map((a) => (
          <li key={a}>
            <button type="button" onClick={() => askTuTin(a)} className="w-full rounded-xl bg-white/10 px-3.5 py-2.5 text-left text-base font-semibold text-white transition-colors hover:bg-white/20">
              “{a}”
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Vouchers() {
  const [saved, setSaved] = useState<string | undefined>();
  return (
    <ul className="-mx-4 flex gap-2.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none]" aria-label="Mã giảm giá">
      {VOUCHERS.map((v) => (
        <li key={v.code} className="shrink-0">
          <button
            type="button"
            onClick={() => {
              sessionStorage.setItem("chomau:voucher", v.code);
              setSaved(v.code);
            }}
            className="flex min-h-14 w-64 items-center gap-3 rounded-xl border border-dashed border-[#e0a37a] bg-[#fff8f3] px-3 py-2 text-left"
          >
            <IconTicket className="size-6 shrink-0 text-[#c2410c]" />
            <span className="flex min-w-0 flex-col">
              <span className="text-base font-extrabold text-[#9a3412]">{v.code}</span>
              <span className="text-sm leading-snug text-[#6b4a35]">{v.label}</span>
            </span>
            <span className="ml-auto shrink-0 text-sm font-bold text-[#c2410c]">{saved === v.code ? <IconCheck className="size-5" /> : "Lưu"}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

export function Storefront({ products, categories }: { products: ProductCard[]; categories: Category[] }) {
  const router = useRouter();
  const sp = useSearchParams();
  const profile = useProfile();
  const [q, setQ] = useState(sp.get("q") ?? "");
  const cat = sp.get("dm") ?? "";
  const price = PRICES.find(([k]) => k === sp.get("gia"));
  const stars = sp.get("sao") === "1";
  const deal = sp.get("giam") === "1";
  const sortParam = SORTS.find(([k]) => k === sp.get("sx"))?.[0];
  const [shown, setShown] = useState(PAGE);
  const dq = useDeferredValue(q);
  const searching = Boolean(dq.trim());
  const sort: Sort = sortParam ?? (searching ? "phu_hop" : "ban_chay");

  const setParam = (k: string, v: string) => {
    const next = new URLSearchParams(sp.toString());
    if (v) next.set(k, v);
    else next.delete(k);
    if (q.trim()) next.set("q", q.trim());
    else next.delete("q");
    setShown(PAGE);
    router.replace(`/${next.size ? `?${next}` : ""}`, { scroll: false });
  };

  const catNames = useMemo(() => new Map(categories.map((c) => [c.key, c.name])), [categories]);

  const list = useMemo(() => {
    const scored = products
      .filter((p) => (!cat || p.cat === cat) && (!price || (p.price >= price[2] && p.price < price[3])) && (!stars || (p.rating ?? 0) >= 4.5) && (!deal || discount(p) >= 20))
      .map((p) => ({ p, s: dq.trim() ? matchScore(p, dq, catNames.get(p.cat)) : 1 }))
      .filter((x) => x.s > 0);
    const top = Math.max(0, ...scored.map((x) => x.s));
    const kept = dq.trim() ? scored.filter((x) => x.s >= top * 0.45) : scored;
    const by: Record<Sort, (a: (typeof kept)[number], b: (typeof kept)[number]) => number> = {
      phu_hop: (a, b) => b.s * (0.4 + qualityOf(b.p)) - a.s * (0.4 + qualityOf(a.p)),
      ban_chay: (a, b) => b.p.sold - a.p.sold,
      danh_gia: (a, b) => qualityOf(b.p) - qualityOf(a.p),
      gia_thap: (a, b) => a.p.price - b.p.price,
      gia_cao: (a, b) => b.p.price - a.p.price,
      giam_nhieu: (a, b) => discount(b.p) - discount(a.p) || b.p.sold - a.p.sold,
    };
    return kept.sort(by[sort]).map((x) => x.p);
  }, [products, dq, cat, price, stars, deal, sort, catNames]);

  const home = !searching && !cat && !price && !stars && !deal;
  const forYou = useMemo(() => {
    if (!home || !profile) return [];
    const prefs = preferredCategories(profile);
    const out: ProductCard[] = [];
    for (const c of prefs) {
      out.push(
        ...products
          .filter((p) => p.cat === c && fitsProfile(p.name, profile))
          .sort((a, b) => qualityOf(b) - qualityOf(a))
          .slice(0, 3),
      );
      if (out.length >= 12) break;
    }
    return out.slice(0, 12);
  }, [home, profile, products]);
  const deals = useMemo(() => (home ? products.filter((p) => discount(p) >= 30 && (p.rating ?? 0) >= 4.3).sort((a, b) => discount(b) - discount(a)).slice(0, 12) : []), [home, products]);

  const catName = categories.find((c) => c.key === cat)?.name;
  const chip = (on: boolean) => `min-h-10 rounded-full border px-3.5 text-sm font-semibold transition-colors ${on ? "border-[#0f766e] bg-[#0f766e] text-white" : "border-[#d5dfdc] bg-white text-[#2d4642] hover:border-[#0f766e]"}`;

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
          placeholder="Tìm áo thun, tai nghe, nồi cơm điện…"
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
                <button type="button" aria-pressed={on} onClick={() => setParam("dm", c.key)} className={`min-h-11 rounded-full border px-4 text-base font-semibold transition-colors ${on ? "border-[#0f766e] bg-[#0f766e] text-white" : "border-[#d5dfdc] bg-white text-[#2d4642] hover:border-[#0f766e]"}`}>
                  {c.name}
                </button>
              </li>
            );
          })}
        </ul>
      </nav>

      {home && (
        <>
          <TuTinStrip />
          <Vouchers />
          {forYou.length > 0 ? (
            <Row
              title="Dành cho bạn"
              items={forYou}
              note={
                <Link href="/ho-so" className="text-sm font-semibold text-[#0f766e] underline underline-offset-2">
                  Theo hồ sơ của bạn
                </Link>
              }
            />
          ) : (
            <Link href="/ho-so" className="flex items-center gap-3 rounded-xl border border-[#c9daf0] bg-[#f3f8fd] p-3 text-[#0f2854]">
              <IconLogo className="size-6 shrink-0 text-[#1c4d8d]" />
              <span className="text-base">
                <b>Nhập số đo, tuổi, sở thích</b> để TuTin chọn size đúng và gợi ý món hợp với bạn (chỉ lưu trên máy).
              </span>
            </Link>
          )}
          <Row title="Giảm sâu, vẫn được khen" items={deals} />
        </>
      )}

      <div className="flex flex-col gap-2.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-xl font-extrabold tracking-[-0.01em]">
            {searching ? `Kết quả cho "${dq.trim()}"` : (catName ?? "Gợi ý hôm nay")}
            <span className="ml-2 text-base font-semibold text-[#55625f]">{list.length} sản phẩm</span>
          </h1>
          <label className="flex items-center gap-2 text-sm font-semibold text-[#55625f]">
            Sắp xếp
            <select value={sort} onChange={(e) => setParam("sx", e.target.value === (searching ? "phu_hop" : "ban_chay") ? "" : e.target.value)} className="min-h-10 rounded-lg border border-[#d5dfdc] bg-white px-2 text-sm font-bold text-[#16302c]">
              {searching && <option value="phu_hop">Phù hợp nhất</option>}
              {SORTS.map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div role="group" aria-label="Lọc" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
          {PRICES.map(([k, label]) => (
            <button key={k} type="button" aria-pressed={price?.[0] === k} onClick={() => setParam("gia", price?.[0] === k ? "" : k)} className={`shrink-0 ${chip(price?.[0] === k)}`}>
              {label}
            </button>
          ))}
          <button type="button" aria-pressed={stars} onClick={() => setParam("sao", stars ? "" : "1")} className={`shrink-0 ${chip(stars)}`}>
            Từ 4,5★
          </button>
          <button type="button" aria-pressed={deal} onClick={() => setParam("giam", deal ? "" : "1")} className={`shrink-0 ${chip(deal)}`}>
            Giảm từ 20%
          </button>
        </div>
      </div>

      {searching && list.length > 0 && (
        <button type="button" onClick={() => askTuTin(`Tìm ${dq.trim()}${price ? ` ${price[1].toLowerCase()}` : ""}`)} className="flex items-center gap-2 self-start rounded-full border border-[#c9daf0] bg-[#f3f8fd] px-4 py-2 text-left text-sm font-semibold text-[#1c4d8d] hover:border-[#1c4d8d]">
          <IconLogo className="size-4 shrink-0" /> Phân vân? Để TuTin chọn giúp {list.length > 3 ? `3 món đáng mua nhất trong ${list.length} món` : "món hợp nhất"}
        </button>
      )}

      {list.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-[#c9d6d2] bg-white px-6 py-12 text-center">
          <p className="text-lg font-bold">Không có sản phẩm nào khớp</p>
          <p className="text-base text-[#55625f]">Thử từ khóa ngắn hơn, bỏ bớt bộ lọc, hoặc nói nhu cầu để TuTin tìm giúp.</p>
          <div className="flex flex-wrap justify-center gap-2">
            <button
              type="button"
              onClick={() => {
                setQ("");
                router.replace("/", { scroll: false });
              }}
              className="min-h-11 rounded-full border border-[#0f766e] px-5 text-base font-bold text-[#0f766e]"
            >
              Xem tất cả
            </button>
            {searching && (
              <button type="button" onClick={() => askTuTin(`Tìm ${dq.trim()}`)} className="min-h-11 rounded-full bg-[#1c4d8d] px-5 text-base font-bold text-white">
                Hỏi TuTin
              </button>
            )}
          </div>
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
