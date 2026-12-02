"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Product } from "@/lib/cho-mau/products";
import { SHIPPING } from "@/lib/cho-mau/pricing";
import { askTuTin } from "@/lib/ui/assistant-bus";
import { suggestSize } from "@/lib/personal/size";
import { addToCart, setBuyNow, toggleFavorite, useFavorites } from "@/lib/ui/cart";
import { vnd } from "@/lib/ui/check-state";
import { useProfile } from "@/lib/ui/profile";
import { IconCart, IconCheck, IconHeart, IconLogo, IconMinus, IconPlus, IconStar } from "../icons";
import { ProductImg } from "./product-img";
import { soldText } from "./storefront";

// Phần mua hàng của trang sản phẩm: ảnh, chọn phân loại (TuTin gợi ý size theo hồ sơ trên máy),
// số lượng, thêm vào giỏ / mua ngay, yêu thích.

type Props = { p: Omit<Product, "about" | "specs" | "rv" | "stars">; shop: string; shopSlug: string; returnDays: number; catName?: string };

export function ProductBuy({ p, shop, shopSlug, returnDays, catName }: Props) {
  const router = useRouter();
  const profile = useProfile();
  const favs = useFavorites();
  const fav = favs.includes(p.id);
  const [img, setImg] = useState(p.img);
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [qty, setQty] = useState(1);
  const [missing, setMissing] = useState<string | undefined>();
  const [added, setAdded] = useState(false);
  const gallery = [...new Set([p.img, ...p.gallery])];
  const off = p.list_price && p.list_price > p.price ? Math.round((1 - p.price / p.list_price) * 100) : 0;
  const advice = Object.fromEntries(
    p.options.map((o) => [
      o.name,
      suggestSize(
        o.name,
        o.values.map((v) => v.label),
        profile,
        { name: p.name, cat: p.cat },
      ),
    ]),
  );
  // Phân loại đang chọn: người dùng chọn, không thì size TuTin gợi ý.
  const chosen = Object.fromEntries(p.options.flatMap((o) => (picked[o.name] ?? advice[o.name]?.value ? [[o.name, picked[o.name] ?? advice[o.name]!.value]] : [])));
  const sizeOpt = p.options.find((o) => /size|cỡ|kích/iu.test(o.name));

  const pick = (name: string, label: string, valueImg?: string) => {
    setPicked((x) => ({ ...x, [name]: label }));
    if (valueImg) setImg(valueImg);
    setMissing(undefined);
  };

  const ready = () => {
    const need = p.options.find((o) => !chosen[o.name]);
    if (need) {
      setMissing(need.name);
      document.getElementById(`opt-${p.options.indexOf(need)}`)?.scrollIntoView({ block: "center", behavior: "smooth" });
      return false;
    }
    return true;
  };

  const add = () => {
    if (!ready()) return;
    addToCart([{ product_id: p.id, options: chosen, quantity: qty }]);
    setAdded(true);
    window.setTimeout(() => setAdded(false), 4000);
  };

  const buyNow = () => {
    if (!ready()) return;
    setBuyNow({ product_id: p.id, options: chosen, quantity: qty });
    router.push("/thanh-toan?mua_ngay=1");
  };

  const tikiUrl = p.tiki ? `https://tiki.vn/${p.tiki}.html` : undefined;

  return (
    <>
      <div className="grid gap-4 rounded-2xl border border-[#e1e8e6] bg-white p-3 md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] md:gap-8 md:p-6">
        <div className="flex flex-col gap-3">
          <ProductImg path={img} alt={p.name} size={750} eager className="aspect-square w-full rounded-xl border border-[#eef2f1]" />
          {gallery.length > 1 && (
            <ul className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:thin]" aria-label="Ảnh sản phẩm">
              {gallery.map((g, i) => (
                <li key={g} className="shrink-0">
                  <button type="button" onClick={() => setImg(g)} aria-label={`Xem ảnh ${i + 1}`} aria-pressed={img === g} className={`block size-16 overflow-hidden rounded-lg border-2 bg-white p-0.5 ${img === g ? "border-[#0f766e]" : "border-[#e1e8e6] hover:border-[#9cc9c2]"}`}>
                    <ProductImg path={g} alt="" size={200} className="size-full" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            {p.brand && (
              <p className="text-sm text-[#55625f]">
                Thương hiệu: <span className="font-bold text-[#0b5f56]">{p.brand}</span>
              </p>
            )}
            <div className="flex items-start gap-3">
              <h1 className="flex-1 text-xl font-bold leading-snug tracking-[-0.01em] md:text-2xl">{p.name}</h1>
              <button type="button" onClick={() => toggleFavorite(p.id)} aria-pressed={fav} aria-label={fav ? "Bỏ yêu thích" : "Yêu thích"} className="hidden size-11 shrink-0 items-center justify-center rounded-full border border-[#e1e8e6] text-[#c2410c] hover:bg-[#fbf6f2] md:flex">
                <IconHeart className="size-6" filled={fav} />
              </button>
            </div>
            <p className="flex flex-wrap items-center gap-x-2 text-base text-[#55625f]">
              {p.rating ? (
                <span className="inline-flex items-center gap-1 font-semibold text-[#16302c]">
                  {p.rating.toLocaleString("vi-VN")} <IconStar className="size-4 fill-[#f59e0b] text-[#f59e0b]" />
                  <span className="font-normal text-[#55625f]">({p.reviews.toLocaleString("vi-VN")} đánh giá)</span>
                </span>
              ) : null}
              <span>Đã bán {soldText(p.sold)}</span>
            </p>
          </div>

          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 rounded-xl bg-[#fbf6f2] px-4 py-3">
            <span className="text-3xl font-extrabold tracking-[-0.02em] text-[#c2410c]">{vnd(p.price)}</span>
            {off >= 1 && (
              <>
                <span className="text-base text-[#7b8986] line-through">{vnd(p.list_price!)}</span>
                <span className="rounded-md bg-[#c2410c] px-1.5 py-0.5 text-sm font-extrabold text-white">-{off}%</span>
              </>
            )}
          </div>

          {p.options.map((o, i) => (
            <fieldset key={o.name} id={`opt-${i}`} className="flex flex-col gap-2">
              <legend className={`mb-2 text-base font-bold ${missing === o.name ? "text-[#b42318]" : ""}`}>
                {o.name}
                {chosen[o.name] && <span className="ml-2 font-normal text-[#55625f]">{chosen[o.name]}</span>}
                {missing === o.name && <span className="ml-2 font-semibold">– bạn chưa chọn</span>}
              </legend>
              {advice[o.name] && (
                <p className="flex items-start gap-2 rounded-lg border border-[#c9daf0] bg-[#f3f8fd] px-3 py-2 text-sm text-[#0f2854]">
                  <IconLogo className="mt-0.5 size-4 shrink-0 text-[#1c4d8d]" />
                  <span>
                    <b>TuTin gợi ý {advice[o.name]!.value}</b>
                    {!picked[o.name] && " (đã chọn sẵn)"}. {advice[o.name]!.reason}.{" "}
                    <Link href="/ho-so" className="font-semibold underline underline-offset-2">
                      Sửa số đo
                    </Link>
                  </span>
                </p>
              )}
              <div className={`flex flex-wrap gap-2 rounded-lg ${missing === o.name ? "ring-2 ring-[#f2b8b5] ring-offset-4" : ""}`}>
                {o.values.map((v) => {
                  const on = chosen[o.name] === v.label;
                  return (
                    <button
                      key={v.label}
                      type="button"
                      aria-pressed={on}
                      onClick={() => pick(o.name, v.label, v.img)}
                      className={`flex min-h-11 items-center gap-2 rounded-lg border-2 bg-white px-3 text-base transition-colors ${on ? "border-[#0f766e] bg-[#eef8f6] font-bold text-[#0b5f56]" : "border-[#dbe3e1] hover:border-[#9cc9c2]"}`}
                    >
                      {v.img && <ProductImg path={v.img} alt="" size={200} className="size-7 rounded" />}
                      {v.label}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          ))}

          {sizeOpt && !advice[sizeOpt.name] && (
            <Link href="/ho-so" className="flex items-center gap-2 self-start rounded-lg text-sm font-semibold text-[#1c4d8d] underline underline-offset-2">
              <IconLogo className="size-4" /> Nhập số đo để TuTin chọn size giúp bạn
            </Link>
          )}

          <div className="flex items-center gap-3">
            <span className="text-base font-bold">Số lượng</span>
            <div className="flex items-center rounded-lg border border-[#dbe3e1] bg-white">
              <button type="button" aria-label="Bớt một" onClick={() => setQty((q) => Math.max(1, q - 1))} className="flex size-11 items-center justify-center text-[#2d4642] disabled:opacity-40" disabled={qty <= 1}>
                <IconMinus className="size-4" />
              </button>
              <span className="w-10 text-center text-base font-bold tabular-nums" aria-live="polite">
                {qty}
              </span>
              <button type="button" aria-label="Thêm một" onClick={() => setQty((q) => Math.min(10, q + 1))} className="flex size-11 items-center justify-center text-[#2d4642] disabled:opacity-40" disabled={qty >= 10}>
                <IconPlus className="size-4" />
              </button>
            </div>
          </div>

          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 border-t border-[#eef2f1] pt-4 text-base">
            <dt className="text-[#55625f]">Shop</dt>
            <dd className="font-bold">
              <Link href={`/shop/${shopSlug}`} className="text-[#0b5f56] underline-offset-2 hover:underline">
                {shop}
              </Link>{" "}
              {catName && <span className="font-normal text-[#55625f]">· {catName}</span>}
            </dd>
            <dt className="text-[#55625f]">Giao hàng</dt>
            <dd>
              {vnd(SHIPPING.tieu_chuan.fee)}, miễn phí cho đơn từ {vnd(SHIPPING.tieu_chuan.freeFrom)}
              <span className="block text-sm text-[#55625f]">Sàn mô phỏng: giao xong sau khoảng 1 phút (hỏa tốc 20 giây)</span>
            </dd>
            <dt className="text-[#55625f]">Đổi trả</dt>
            <dd>Trong {returnDays} ngày nếu giao sai, lỗi hoặc thiếu</dd>
          </dl>

          {added && (
            <p role="status" className="flex items-center gap-2 rounded-lg border border-[#9fd4c9] bg-[#e6f6f2] px-3 py-2 text-base text-[#0b5f56]">
              <IconCheck className="size-5 shrink-0" /> Đã thêm vào giỏ.{" "}
              <Link href="/gio-hang" className="font-bold underline underline-offset-2">
                Xem giỏ hàng
              </Link>
            </p>
          )}

          <div className="hidden gap-3 md:flex">
            <button type="button" onClick={add} className="inline-flex min-h-13 flex-1 items-center justify-center gap-2 rounded-xl border-2 border-[#0f766e] bg-[#eef8f6] px-6 text-lg font-bold text-[#0b5f56] transition-colors hover:bg-[#dff1ed]">
              <IconCart className="size-5" /> Thêm vào giỏ
            </button>
            <button type="button" onClick={buyNow} className="min-h-13 flex-1 rounded-xl bg-[#0f766e] px-6 text-lg font-bold text-white transition-colors hover:bg-[#0b5f56]">
              Mua ngay
            </button>
          </div>

          <div className="flex flex-col gap-2 rounded-xl border-2 border-[#c9daf0] bg-[#f3f8fd] p-3 text-[#0f2854]">
            <p className="flex items-center gap-2 text-base font-bold">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-[#1c4d8d] text-white">
                <IconLogo className="size-5 [--logo-check:#1c4d8d]" />
              </span>
              Phân vân? Hỏi TuTin về món này
            </p>
            <div className="flex flex-wrap gap-2">
              {[
                ...(sizeOpt ? ["Mình nên lấy size nào?"] : []),
                "Món này có đáng mua không?",
                "So sánh với món tương tự",
                ...(tikiUrl ? ["Kiểm tra giá và độ tin cậy"] : []),
              ].map((q) => (
                <button key={q} type="button" onClick={() => askTuTin(q)} className="min-h-10 rounded-full border border-[#9fbbe0] bg-white px-3 text-sm font-semibold text-[#1c4d8d] transition-colors hover:border-[#1c4d8d] hover:bg-[#eaf2fc]">
                  {q}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Thanh mua cố định ở đáy trên điện thoại. */}
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-[#dfe7e4] bg-white/95 px-3 py-2.5 backdrop-blur md:hidden">
        <div className="mx-auto flex max-w-6xl items-center gap-2">
          <button type="button" onClick={() => toggleFavorite(p.id)} aria-pressed={fav} aria-label={fav ? "Bỏ yêu thích" : "Yêu thích"} className="flex size-12 shrink-0 items-center justify-center rounded-xl border border-[#dbe3e1] text-[#c2410c]">
            <IconHeart className="size-6" filled={fav} />
          </button>
          <button type="button" onClick={add} className="inline-flex min-h-12 flex-1 items-center justify-center gap-1.5 rounded-xl border-2 border-[#0f766e] bg-[#eef8f6] px-3 text-base font-bold text-[#0b5f56]">
            <IconCart className="size-5" /> Thêm vào giỏ
          </button>
          <button type="button" onClick={buyNow} className="min-h-12 flex-1 rounded-xl bg-[#0f766e] px-3 text-base font-bold text-white">
            Mua ngay
          </button>
        </div>
      </div>
    </>
  );
}
