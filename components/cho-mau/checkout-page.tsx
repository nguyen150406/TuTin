"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { PAYMENTS, quote, SHIPPING, VOUCHERS, type PaymentMethod, type ShippingMethod } from "@/lib/cho-mau/pricing";
import { usePageContext } from "@/lib/ui/assistant-bus";
import { clearBuyNow, readAddress, removeLines, setLineOptions, takeBuyNow, useCart, type Address } from "@/lib/ui/cart";
import { vnd } from "@/lib/ui/check-state";
import { checkout } from "@/lib/ui/cho-mau";
import { ordersChanged } from "@/lib/ui/orders";
import { useMiniProducts } from "@/lib/ui/products";
import { useSpend } from "@/lib/ui/spend";
import { IconMapPin, IconTicket, IconTruck } from "../icons";
import { AddressForm, addressOk } from "./address-form";
import { ChoMauFrame } from "./frame";
import { ProductImg } from "./product-img";

// Trang thanh toán: món từ giỏ (đã chọn) hoặc "Mua ngay", địa chỉ trên máy, cách giao, thanh toán, mã giảm.
// Đặt xong chuyển sang trang đơn. Sàn mô phỏng: không trừ tiền thật.

export const VOUCHER_KEY = "chomau:voucher";
export const JUST_ORDERED = "chomau:just-ordered";

type Line = { key?: string; product_id: string; options: Record<string, string>; quantity: number };

export function CheckoutPage() {
  usePageContext({ page: "checkout", title: "Thanh toán" });
  const router = useRouter();
  const buyNowMode = useSearchParams().get("mua_ngay") === "1";
  const cart = useCart();
  const [buyNow, setBuyNowLine] = useState<Line | undefined>();
  const [buyQty, setBuyQty] = useState<number | undefined>();
  const [ready, setReady] = useState(false);
  const [addr, setAddr] = useState<Address | undefined>();
  const [editAddr, setEditAddr] = useState(false);
  const [ship, setShip] = useState<ShippingMethod>("tieu_chuan");
  const [pay, setPay] = useState<PaymentMethod>("vi_mo_phong");
  const [voucher, setVoucher] = useState("");
  const [busy, setBusy] = useState(false);
  const [placed, setPlaced] = useState(false);
  const [err, setErr] = useState<string | undefined>();

  useEffect(() => {
    // Dữ liệu chỉ có ở trình duyệt (localStorage / sessionStorage): đọc sau khi gắn vào trang.
    /* eslint-disable react-hooks/set-state-in-effect */
    setAddr(readAddress());
    if (buyNowMode) setBuyNowLine(takeBuyNow());
    setVoucher(sessionStorage.getItem(VOUCHER_KEY) ?? "");
    setReady(true);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [buyNowMode]);

  const lines: Line[] = buyNowMode ? (buyNow ? [{ ...buyNow, quantity: buyQty ?? buyNow.quantity }] : []) : cart.filter((l) => l.selected);
  const { products, error: loadErr } = useMiniProducts(lines.map((l) => l.product_id));
  const known = lines.filter((l) => products.has(l.product_id));
  const priced = known.map((l) => ({ unit_price: products.get(l.product_id)!.price, quantity: l.quantity }));
  const q = quote(priced, ship, voucher || undefined);
  const usable = VOUCHERS.filter((v) => !quote(priced, ship, v.code).voucher_error);
  const best = usable.map((v) => ({ v, t: quote(priced, ship, v.code).total })).sort((a, b) => a.t - b.t)[0];
  const missing = known.flatMap((l) => products.get(l.product_id)!.options.filter((o) => !l.options[o.name]).map((o) => o.name));
  const byCat: Record<string, number> = {};
  known.forEach((l) => {
    const p = products.get(l.product_id)!;
    byCat[p.cat] = (byCat[p.cat] ?? 0) + p.price * l.quantity;
  });
  const { state } = useSpend({ total: q.total, byCat });
  const canPlace = known.length > 0 && known.length === lines.length && !missing.length && addressOk(addr) && !q.voucher_error && !busy;

  const place = async () => {
    if (!canPlace) return;
    setBusy(true);
    setErr(undefined);
    try {
      const r = await checkout({ lines: known.map((l) => ({ product_id: l.product_id, options: l.options, quantity: l.quantity })), shipping_method: ship, payment_method: pay, voucher: voucher || undefined });
      setPlaced(true);
      if (buyNowMode) clearBuyNow();
      else removeLines(known.flatMap((l) => (l.key ? [l.key] : [])));
      sessionStorage.removeItem(VOUCHER_KEY);
      sessionStorage.setItem(JUST_ORDERED, r.orders.map((o) => o.code).join(", "));
      ordersChanged();
      router.replace(r.orders.length === 1 ? `/don/${r.orders[0].id}` : "/don");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Chưa đặt được, bạn thử lại nhé");
      setBusy(false);
    }
  };

  const radio = (on: boolean) => `flex min-h-14 flex-1 flex-col justify-center rounded-xl border-2 px-3 py-2 text-left ${on ? "border-[#0f766e] bg-[#eef8f6]" : "border-[#dbe3e1] bg-white hover:border-[#a9c4be]"}`;

  if (placed)
    return (
      <ChoMauFrame wide={false}>
        <p className="py-10 text-center text-lg font-bold text-[#0b5f56]">Đặt hàng thành công, đang mở đơn của bạn…</p>
      </ChoMauFrame>
    );

  return (
    <ChoMauFrame back={{ href: buyNowMode ? "/" : "/gio-hang", label: buyNowMode ? "Chợ Mẫu" : "Giỏ hàng" }} query={false}>
      <h1 className="text-2xl font-extrabold tracking-[-0.02em]">Thanh toán</h1>
      {ready && lines.length === 0 ? (
        <div className="flex flex-col items-start gap-3 rounded-2xl border border-dashed border-[#c9d6d2] bg-white p-5">
          <p className="text-lg font-bold">Chưa có món nào để thanh toán</p>
          <p className="text-base text-[#55625f]">{buyNowMode ? "Phiên “Mua ngay” đã hết. Bạn chọn lại món nhé." : "Chọn món trong giỏ hàng trước khi thanh toán."}</p>
          <Link href={buyNowMode ? "/" : "/gio-hang"} className="inline-flex min-h-12 items-center rounded-xl bg-[#0f766e] px-5 text-base font-bold text-white">
            {buyNowMode ? "Về Chợ Mẫu" : "Về giỏ hàng"}
          </Link>
        </div>
      ) : (
        <div className="grid items-start gap-5 lg:grid-cols-[1fr_380px]">
          <div className="flex flex-col gap-4">
            <section className="flex flex-col gap-2 rounded-2xl border border-[#e1e8e6] bg-white p-4">
              <h2 className="flex items-center gap-2 text-lg font-extrabold">
                <IconMapPin className="size-5 text-[#0f766e]" /> Địa chỉ nhận hàng
              </h2>
              {ready && addressOk(addr) && !editAddr ? (
                <div className="flex items-start justify-between gap-3 text-base">
                  <p>
                    <b>{addr!.name}</b> · {addr!.phone}
                    <br />
                    <span className="text-[#2d4642]">
                      {addr!.line}, {addr!.area}
                    </span>
                  </p>
                  <button type="button" onClick={() => setEditAddr(true)} className="min-h-11 shrink-0 px-2 font-bold text-[#0f766e] underline underline-offset-4">
                    Thay đổi
                  </button>
                </div>
              ) : ready ? (
                <AddressForm
                  initial={addr}
                  onSaved={(a) => {
                    setAddr(a);
                    setEditAddr(false);
                  }}
                />
              ) : null}
            </section>

            <section className="flex flex-col gap-1 rounded-2xl border border-[#e1e8e6] bg-white p-4">
              <h2 className="text-lg font-extrabold">Sản phẩm ({lines.length})</h2>
              {loadErr && <p className="text-base text-[#a8232a]">{loadErr}</p>}
              <ul>
                {lines.map((l, i) => {
                  const p = products.get(l.product_id);
                  const sub = q.lines[known.indexOf(l)];
                  return (
                    <li key={l.key ?? `${l.product_id}-${i}`} className="flex gap-3 border-b border-[#eef2f1] py-3 last:border-0">
                      {p ? <ProductImg path={p.img} alt="" size={200} className="size-16 shrink-0 rounded-lg border border-[#eef2f1]" /> : <span className="size-16 shrink-0 animate-pulse rounded-lg bg-[#eef2f1]" />}
                      <div className="flex min-w-0 flex-1 flex-col gap-1">
                        <p className="line-clamp-2 text-base font-semibold leading-snug">{p?.name ?? "Đang tải…"}</p>
                        {p && <p className="text-sm text-[#55625f]">{p.shop}</p>}
                        {p?.options.map((o) =>
                          l.options[o.name] ? (
                            <p key={o.name} className="text-sm text-[#55625f]">
                              {o.name}: {l.options[o.name]}
                            </p>
                          ) : (
                            <label key={o.name} className="flex items-center gap-2 text-sm">
                              <span className="shrink-0 font-semibold text-[#8a4b00]">{o.name}</span>
                              <select value="" onChange={(e) => (l.key ? setLineOptions(l.key, { ...l.options, [o.name]: e.target.value }) : setBuyNowLine((b) => (b ? { ...b, options: { ...b.options, [o.name]: e.target.value } } : b)))} className="min-h-10 min-w-0 flex-1 rounded-lg border border-[#d97706] bg-[#fff7ed] px-2 text-sm">
                                <option value="">Chọn {o.name.toLowerCase()}</option>
                                {o.values.map((v) => (
                                  <option key={v.label} value={v.label}>
                                    {v.label}
                                  </option>
                                ))}
                              </select>
                            </label>
                          ),
                        )}
                        <div className="flex items-center justify-between gap-2 text-base">
                          <span>
                            {p ? vnd(p.price) : ""} × {l.quantity}
                          </span>
                          {buyNowMode && (
                            <span className="flex items-center gap-1">
                              <button type="button" aria-label="Bớt một" disabled={l.quantity <= 1} onClick={() => setBuyQty(Math.max(1, l.quantity - 1))} className="size-9 rounded-lg border border-[#dbe3e1] font-bold disabled:opacity-40">
                                −
                              </button>
                              <button type="button" aria-label="Thêm một" disabled={l.quantity >= 10} onClick={() => setBuyQty(Math.min(10, l.quantity + 1))} className="size-9 rounded-lg border border-[#dbe3e1] font-bold disabled:opacity-40">
                                +
                              </button>
                            </span>
                          )}
                          {sub && <b>{vnd(sub.subtotal)}</b>}
                        </div>
                        {sub && <p className="text-sm text-[#55625f]">Phí giao đơn này: {sub.shipping ? vnd(sub.shipping) : "miễn phí"}</p>}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>

            <section className="flex flex-col gap-2 rounded-2xl border border-[#e1e8e6] bg-white p-4">
              <h2 className="flex items-center gap-2 text-lg font-extrabold">
                <IconTruck className="size-5 text-[#0f766e]" /> Giao hàng
              </h2>
              <div className="flex flex-col gap-2 sm:flex-row">
                {(Object.keys(SHIPPING) as ShippingMethod[]).map((k) => (
                  <button key={k} type="button" aria-pressed={ship === k} onClick={() => setShip(k)} className={radio(ship === k)}>
                    <span className="text-base font-bold">
                      {SHIPPING[k].label} · {vnd(SHIPPING[k].fee)}
                      {k === "tieu_chuan" && <span className="font-normal text-[#55625f]"> (miễn phí từ {vnd(SHIPPING.tieu_chuan.freeFrom)})</span>}
                    </span>
                    <span className="text-sm text-[#55625f]">{SHIPPING[k].note}</span>
                  </button>
                ))}
              </div>
            </section>

            <section className="flex flex-col gap-2 rounded-2xl border border-[#e1e8e6] bg-white p-4">
              <h2 className="text-lg font-extrabold">Thanh toán</h2>
              <div className="flex flex-col gap-2 sm:flex-row">
                {(Object.keys(PAYMENTS) as PaymentMethod[]).map((k) => (
                  <button key={k} type="button" aria-pressed={pay === k} onClick={() => setPay(k)} className={radio(pay === k)}>
                    <span className="text-base font-bold">{PAYMENTS[k].label}</span>
                    <span className="text-sm text-[#55625f]">{PAYMENTS[k].note}</span>
                  </button>
                ))}
              </div>
            </section>
          </div>

          <aside className="flex flex-col gap-3 lg:sticky lg:top-24">
            <section className="flex flex-col gap-2 rounded-2xl border border-[#e1e8e6] bg-white p-4">
              <h2 className="flex items-center gap-2 text-lg font-extrabold">
                <IconTicket className="size-5 text-[#0f766e]" /> Mã giảm giá
              </h2>
              <div className="flex flex-col gap-1.5">
                {VOUCHERS.map((v) => {
                  const ok = usable.includes(v);
                  const on = voucher.toUpperCase() === v.code;
                  return (
                    <button key={v.code} type="button" disabled={!ok} aria-pressed={on} onClick={() => setVoucher(on ? "" : v.code)} className={`flex min-h-12 items-center justify-between gap-2 rounded-xl border-2 px-3 text-left disabled:opacity-50 ${on ? "border-[#0f766e] bg-[#eef8f6]" : "border-dashed border-[#c9d6d2] bg-white"}`}>
                      <span className="flex flex-col">
                        <span className="text-base font-extrabold">
                          {v.code}
                          {best?.v.code === v.code && ok && <span className="ml-2 rounded bg-[#0f766e] px-1.5 py-0.5 text-xs font-bold text-white">Lợi nhất</span>}
                        </span>
                        <span className="text-sm text-[#55625f]">{v.label}</span>
                      </span>
                      <span className="text-sm font-bold text-[#0f766e]">{on ? "Bỏ chọn" : ok ? "Dùng" : "Chưa đủ"}</span>
                    </button>
                  );
                })}
              </div>
              {q.voucher_error && voucher && <p className="text-sm font-semibold text-[#a8232a]">{q.voucher_error}</p>}
            </section>

            <section className="flex flex-col gap-2 rounded-2xl border border-[#e1e8e6] bg-white p-4">
              <dl className="flex flex-col gap-1.5 text-base">
                <div className="flex justify-between">
                  <dt className="text-[#55625f]">Tiền hàng</dt>
                  <dd>{vnd(q.subtotal)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[#55625f]">Phí giao</dt>
                  <dd>{q.shipping ? vnd(q.shipping) : "Miễn phí"}</dd>
                </div>
                {q.discount > 0 && (
                  <div className="flex justify-between text-[#0b5f56]">
                    <dt>Giảm ({q.voucher?.code})</dt>
                    <dd>−{vnd(q.discount)}</dd>
                  </div>
                )}
                <div className="flex justify-between border-t border-[#eef2f1] pt-2 text-xl font-extrabold">
                  <dt>Tổng thanh toán</dt>
                  <dd className="text-[#c2410c]">{vnd(q.total)}</dd>
                </div>
              </dl>
              {state?.limit !== undefined && known.length > 0 && (
                <p className={`rounded-lg px-3 py-2 text-sm font-semibold ${state.level === "over" ? "bg-[#fde8e8] text-[#a8232a]" : state.level === "warn" ? "bg-[#fff4e0] text-[#8a5300]" : "bg-[#f4f7f6] text-[#2d4642]"}`}>
                  {state.level === "over" ? `Đơn này làm vượt ngân sách tháng ${vnd(-(state.remaining ?? 0))}. Bạn cân nhắc nhé.` : `Sau đơn này còn ${vnd(state.remaining ?? 0)} trong ngân sách tháng.`}
                </p>
              )}
              {missing.length > 0 && <p className="text-sm font-semibold text-[#8a4b00]">Chọn {[...new Set(missing)].join(", ").toLowerCase()} trước khi đặt.</p>}
              {ready && !addressOk(addr) && <p className="text-sm font-semibold text-[#8a4b00]">Điền địa chỉ nhận hàng trước khi đặt.</p>}
              {err && (
                <p role="alert" className="text-sm font-semibold text-[#a8232a]">
                  {err}
                </p>
              )}
              <button type="button" disabled={!canPlace} onClick={place} className="min-h-13 rounded-xl bg-[#0f766e] px-5 text-lg font-extrabold text-white transition-colors hover:bg-[#0b5f56] disabled:bg-[#a9bdb8]">
                {busy ? "Đang đặt…" : `Đặt hàng · ${vnd(q.total)}`}
              </button>
              <p className="text-sm text-[#55625f]">Sàn mô phỏng: không trừ tiền thật, không giao hàng thật. Mỗi món là một đơn riêng.</p>
            </section>
          </aside>
        </div>
      )}
    </ChoMauFrame>
  );
}
