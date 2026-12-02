"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import type { Product } from "@/lib/cho-mau/products";
import { placeOrder } from "@/lib/ui/cho-mau";
import { vnd } from "@/lib/ui/check-state";
import { IconArrowRight, IconBox, IconLogo, IconShield, IconStar } from "../icons";
import { ProductImg } from "./product-img";
import { soldText } from "./storefront";

// Phần mua hàng của trang sản phẩm: ảnh, chọn phân loại, "Mua ngay" → phiếu đặt hàng mô phỏng (không trừ tiền).

type Props = { p: Omit<Product, "about" | "specs">; shop: string; returnDays: number; catName?: string };

export function ProductBuy({ p, shop, returnDays, catName }: Props) {
  const router = useRouter();
  const [img, setImg] = useState(p.img);
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [missing, setMissing] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const dialog = useRef<HTMLDialogElement>(null);
  const gallery = [...new Set([p.img, ...p.gallery])];
  const off = p.list_price && p.list_price > p.price ? Math.round((1 - p.price / p.list_price) * 100) : 0;

  const pick = (name: string, label: string, valueImg?: string) => {
    setPicked((x) => ({ ...x, [name]: label }));
    if (valueImg) setImg(valueImg);
    setMissing(undefined);
  };

  const openCheckout = () => {
    const need = p.options.find((o) => !picked[o.name]);
    if (need) {
      setMissing(need.name);
      document.getElementById(`opt-${p.options.indexOf(need)}`)?.scrollIntoView({ block: "center", behavior: "smooth" });
      return;
    }
    setError(undefined);
    dialog.current?.showModal();
  };

  const order = async () => {
    setBusy(true);
    setError(undefined);
    try {
      const o = await placeOrder(p.id, picked);
      router.push(`/cho-mau/don/${o.id}?moi=1`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Chưa đặt được, bạn thử lại nhé");
      setBusy(false);
    }
  };

  const variantLine = p.options.map((o) => `${o.name}: ${picked[o.name]}`).join(" · ");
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
            <h1 className="text-xl font-bold leading-snug tracking-[-0.01em] md:text-2xl">{p.name}</h1>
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
                {picked[o.name] && <span className="ml-2 font-normal text-[#55625f]">{picked[o.name]}</span>}
                {missing === o.name && <span className="ml-2 font-semibold">– bạn chưa chọn</span>}
              </legend>
              <div className={`flex flex-wrap gap-2 rounded-lg ${missing === o.name ? "ring-2 ring-[#f2b8b5] ring-offset-4" : ""}`}>
                {o.values.map((v) => {
                  const on = picked[o.name] === v.label;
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

          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 border-t border-[#eef2f1] pt-4 text-base">
            <dt className="text-[#55625f]">Shop</dt>
            <dd className="font-bold">
              {shop} {catName && <span className="font-normal text-[#55625f]">· {catName}</span>}
            </dd>
            <dt className="text-[#55625f]">Giao hàng</dt>
            <dd>Miễn phí, sàn mô phỏng giao ngay sau khi đặt</dd>
            <dt className="text-[#55625f]">Đổi trả</dt>
            <dd>Trong {returnDays} ngày nếu giao sai, lỗi hoặc thiếu</dd>
          </dl>

          <div className="hidden gap-3 md:flex">
            <button type="button" onClick={openCheckout} className="min-h-13 flex-1 rounded-xl bg-[#0f766e] px-6 text-lg font-bold text-white transition-colors hover:bg-[#0b5f56]">
              Mua ngay
            </button>
          </div>

          {tikiUrl && (
            <Link href={`/?q=${encodeURIComponent(tikiUrl)}`} className="group flex items-center gap-3 rounded-xl border-2 border-[#c9daf0] bg-[#f3f8fd] p-3 text-[#0f2854] transition-colors hover:border-[#1c4d8d]">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-[#1c4d8d] text-white">
                <IconLogo className="size-6 [--logo-check:#1c4d8d]" />
              </span>
              <span className="flex min-w-0 flex-col">
                <span className="text-base font-bold">Phân vân? Nhờ TuTin kiểm tra món này</span>
                <span className="text-sm text-[#2b3f61]">TuTin đọc món gốc trên Tiki, so giá nơi khác và soi dấu hiệu đáng ngờ.</span>
              </span>
              <IconArrowRight className="ml-auto size-5 shrink-0 transition-transform group-hover:translate-x-0.5" />
            </Link>
          )}
        </div>
      </div>

      {/* Thanh mua cố định ở đáy trên điện thoại. */}
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-[#dfe7e4] bg-white/95 px-4 py-2.5 backdrop-blur md:hidden">
        <div className="mx-auto flex max-w-6xl items-center gap-3">
          <span className="flex flex-col leading-tight">
            <span className="text-sm text-[#55625f]">Giá</span>
            <span className="text-lg font-extrabold text-[#c2410c]">{vnd(p.price)}</span>
          </span>
          <button type="button" onClick={openCheckout} className="ml-auto min-h-12 flex-1 rounded-xl bg-[#0f766e] px-6 text-lg font-bold text-white">
            Mua ngay
          </button>
        </div>
      </div>

      <dialog
        ref={dialog}
        aria-labelledby="checkout-title"
        onClick={(e) => {
          if (e.target === dialog.current && !busy) dialog.current?.close();
        }}
        className="m-0 mt-auto w-full max-w-none rounded-t-2xl bg-white p-0 text-[#16302c] backdrop:bg-black/45 md:m-auto md:max-w-lg md:rounded-2xl"
      >
        <div className="flex flex-col gap-4 p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 id="checkout-title" className="text-xl font-extrabold">
              Xác nhận đặt hàng
            </h2>
            <span className="rounded-full bg-[#fdf7dc] px-2.5 py-0.5 text-sm font-bold text-[#6b5a10]">Mô phỏng</span>
          </div>
          <div className="flex gap-3 rounded-xl border border-[#e1e8e6] p-3">
            <ProductImg path={img} alt="" size={200} className="size-18 shrink-0 rounded-lg" />
            <div className="flex min-w-0 flex-col gap-0.5">
              <p className="line-clamp-2 text-base font-semibold leading-snug">{p.name}</p>
              {variantLine && <p className="text-sm text-[#55625f]">{variantLine}</p>}
              <p className="text-base font-extrabold text-[#c2410c]">{vnd(p.price)}</p>
            </div>
          </div>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-base">
            <dt className="text-[#55625f]">Giao đến</dt>
            <dd>Địa chỉ mẫu của sàn, bạn không cần nhập</dd>
            <dt className="text-[#55625f]">Thanh toán</dt>
            <dd>Không trừ tiền (sàn mô phỏng)</dd>
            <dt className="text-[#55625f]">Phí giao</dt>
            <dd>0đ</dd>
            <dt className="font-bold">Tổng</dt>
            <dd className="text-lg font-extrabold text-[#c2410c]">{vnd(p.price)}</dd>
          </dl>
          <p className="flex gap-2 rounded-lg bg-[#eef8f6] px-3 py-2 text-sm text-[#0b5f56]">
            <IconShield className="mt-0.5 size-4 shrink-0" /> Đơn sẽ chuyển ngay sang &quot;Đã giao&quot; để bạn thử nhờ TuTin xử lý đổi trả.
          </p>
          {error && <p className="rounded-lg bg-[#fde8e8] px-3 py-2 text-base text-[#a8232a]">{error}</p>}
          <div className="flex gap-3">
            <button type="button" onClick={() => dialog.current?.close()} disabled={busy} className="min-h-12 rounded-xl border border-[#c9d6d2] px-5 text-base font-bold text-[#2d4642]">
              Để sau
            </button>
            <button type="button" onClick={order} disabled={busy} className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-[#0f766e] px-5 text-lg font-bold text-white disabled:opacity-70">
              <IconBox className="size-5" /> {busy ? "Đang đặt…" : "Đặt hàng"}
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}
