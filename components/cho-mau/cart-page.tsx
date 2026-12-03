"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { catLabel } from "@/lib/cho-mau/labels";
import { quote, SHIPPING, VOUCHERS } from "@/lib/cho-mau/pricing";
import { askTuTin, usePageContext } from "@/lib/ui/assistant-bus";
import { removeLines, setAllSelected, setLineOptions, updateLine, useCart, type CartLine } from "@/lib/ui/cart";
import { vnd } from "@/lib/ui/check-state";
import type { MiniProduct } from "@/lib/ui/cho-mau";
import { useMiniProducts } from "@/lib/ui/products";
import { useSpend } from "@/lib/ui/spend";
import { IconArrowRight, IconCart, IconLogo, IconMinus, IconPlus, IconTrash } from "../icons";
import { ChoMauFrame } from "./frame";
import { ProductImg } from "./product-img";

// Giỏ hàng: chọn món để thanh toán, sửa phân loại / số lượng, xem tạm tính, mã giảm, ảnh hưởng tới ngân sách.

const missingOf = (l: CartLine, p?: MiniProduct) => (p ? p.options.filter((o) => !l.options[o.name]).map((o) => o.name) : []);

function Line({ l, p }: { l: CartLine; p?: MiniProduct }) {
  const miss = missingOf(l, p);
  return (
    <li className="flex gap-3 border-b border-[#eef2f1] py-3 last:border-0">
      <input type="checkbox" checked={l.selected} onChange={(e) => updateLine(l.key, { selected: e.target.checked })} aria-label={`Chọn ${p?.name ?? "món này"}`} className="mt-7 size-5 shrink-0 accent-[#0f766e]" />
      <Link href={`/sp/${l.product_id}`} className="shrink-0">
        {p ? <ProductImg path={p.img} alt="" size={200} className="size-20 rounded-lg border border-[#eef2f1]" /> : <span className="block size-20 animate-pulse rounded-lg bg-[#eef2f1]" />}
      </Link>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex items-start justify-between gap-2">
          <Link href={`/sp/${l.product_id}`} className="line-clamp-2 text-base font-semibold leading-snug hover:text-[#0b5f56]">
            {p?.name ?? "Đang tải…"}
          </Link>
          <button type="button" onClick={() => removeLines([l.key])} aria-label="Xóa khỏi giỏ" className="flex size-10 shrink-0 items-center justify-center rounded-lg text-[#55625f] hover:bg-[#f4f7f6] hover:text-[#a8232a]">
            <IconTrash className="size-5" />
          </button>
        </div>
        {p && (
          <p className="flex flex-wrap items-center gap-2 text-sm text-[#55625f]">
            {p.shop}
            {l.from === "tutin" && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#e7f0fa] px-2 py-0.5 text-xs font-bold text-[#1c4d8d]">
                <IconLogo className="size-3.5" /> TuTin chọn
              </span>
            )}
          </p>
        )}
        {p?.options.map((o) => (
          <label key={o.name} className="flex items-center gap-2 text-sm">
            <span className="w-20 shrink-0 text-[#55625f]">{o.name}</span>
            <select
              value={l.options[o.name] ?? ""}
              onChange={(e) => setLineOptions(l.key, { ...l.options, [o.name]: e.target.value })}
              className={`min-h-10 min-w-0 max-w-64 flex-1 rounded-lg border px-2 text-sm ${l.options[o.name] ? "border-[#dbe3e1] bg-white" : "border-[#d97706] bg-[#fff7ed]"}`}
            >
              {!l.options[o.name] && <option value="">Chọn {o.name.toLowerCase()}</option>}
              {o.values.map((v) => (
                <option key={v.label} value={v.label}>
                  {v.label}
                </option>
              ))}
            </select>
          </label>
        ))}
        {miss.length > 0 && <p className="text-sm font-semibold text-[#8a4b00]">Chọn {miss.join(", ").toLowerCase()} để thanh toán</p>}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="flex flex-wrap items-baseline gap-x-2">
            <span className="text-lg font-extrabold text-[#c2410c]">{p ? vnd(p.price) : ""}</span>
            {p?.list_price && p.list_price > p.price ? <span className="text-sm text-[#7b8986] line-through">{vnd(p.list_price)}</span> : null}
          </span>
          <span className="flex items-center rounded-lg border border-[#dbe3e1]">
            <button type="button" aria-label="Bớt một" disabled={l.quantity <= 1} onClick={() => updateLine(l.key, { quantity: l.quantity - 1 })} className="flex size-10 items-center justify-center disabled:opacity-40">
              <IconMinus className="size-4" />
            </button>
            <span className="w-8 text-center text-base font-bold tabular-nums" aria-label={`Số lượng ${l.quantity}`}>
              {l.quantity}
            </span>
            <button type="button" aria-label="Thêm một" disabled={l.quantity >= 10} onClick={() => updateLine(l.key, { quantity: l.quantity + 1 })} className="flex size-10 items-center justify-center disabled:opacity-40">
              <IconPlus className="size-4" />
            </button>
          </span>
        </div>
      </div>
    </li>
  );
}

export function CartPage() {
  usePageContext({ page: "cart", title: "Giỏ hàng" });
  const router = useRouter();
  const lines = useCart();
  const { products, error } = useMiniProducts(lines.map((l) => l.product_id));
  const chosen = lines.filter((l) => l.selected && products.has(l.product_id));
  const priced = chosen.map((l) => ({ unit_price: products.get(l.product_id)!.price, quantity: l.quantity }));
  const q = quote(priced, "tieu_chuan");
  const best = VOUCHERS.map((v) => ({ v, q: quote(priced, "tieu_chuan", v.code) }))
    .filter((x) => !x.q.voucher_error)
    .sort((a, b) => a.q.total - b.q.total)[0];
  const save = best ? q.total - best.q.total : 0;
  const byCat: Record<string, number> = {};
  chosen.forEach((l) => {
    const p = products.get(l.product_id)!;
    byCat[p.cat] = (byCat[p.cat] ?? 0) + p.price * l.quantity;
  });
  const { state } = useSpend({ total: q.subtotal, byCat });
  const miss = chosen.some((l) => missingOf(l, products.get(l.product_id)).length > 0);
  const allOn = lines.length > 0 && lines.every((l) => l.selected);
  const nextFree = SHIPPING.tieu_chuan.freeFrom;
  const overCat = state?.cats.filter((c) => c.pending > 0 && c.level !== "ok") ?? [];

  return (
    <ChoMauFrame>
      <h1 className="text-2xl font-extrabold tracking-[-0.02em]">Giỏ hàng {lines.length > 0 && <span className="text-lg font-bold text-[#55625f]">({lines.length} món)</span>}</h1>
      {lines.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-[#c9d6d2] bg-white px-4 py-10 text-center">
          <IconCart className="size-12 text-[#9fb0ac]" />
          <p className="text-lg font-bold">Giỏ hàng đang trống</p>
          <p className="max-w-md text-base text-[#55625f]">Dạo chợ chọn món, hoặc nói với TuTin bạn cần gì và ngân sách bao nhiêu: TuTin soạn sẵn cả giỏ.</p>
          <div className="flex flex-wrap justify-center gap-2">
            <Link href="/" className="inline-flex min-h-12 items-center rounded-xl bg-[#0f766e] px-5 text-base font-bold text-white hover:bg-[#0b5f56]">
              Dạo Chợ Mẫu
            </Link>
            <button type="button" onClick={() => askTuTin("Soạn giúp tôi giỏ đồ đi học dưới 500k")} className="inline-flex min-h-12 items-center gap-2 rounded-xl border-2 border-[#1c4d8d] px-5 text-base font-bold text-[#1c4d8d]">
              <IconLogo className="size-5" /> Nhờ TuTin soạn giỏ
            </button>
          </div>
        </div>
      ) : (
        <div className="grid items-start gap-5 lg:grid-cols-[1fr_360px]">
          <section className="rounded-2xl border border-[#e1e8e6] bg-white px-4 py-2">
            <div className="flex items-center justify-between gap-2 border-b border-[#eef2f1] py-2">
              <label className="flex min-h-11 items-center gap-2.5 text-base font-semibold">
                <input type="checkbox" checked={allOn} onChange={(e) => setAllSelected(e.target.checked)} className="size-5 accent-[#0f766e]" />
                Chọn tất cả
              </label>
              {lines.some((l) => l.selected) && (
                <button type="button" onClick={() => removeLines(lines.filter((l) => l.selected).map((l) => l.key))} className="min-h-11 rounded-lg px-3 text-base font-semibold text-[#a8232a] hover:bg-[#fdf1f1]">
                  Xóa món đã chọn
                </button>
              )}
            </div>
            {error && <p className="py-2 text-base text-[#a8232a]">{error}</p>}
            <ul>
              {lines.map((l) => (
                <Line key={l.key} l={l} p={products.get(l.product_id)} />
              ))}
            </ul>
          </section>

          <aside className="flex flex-col gap-3 lg:sticky lg:top-24">
            <section className="flex flex-col gap-2 rounded-2xl border border-[#e1e8e6] bg-white p-4">
              <h2 className="text-lg font-extrabold">Tạm tính</h2>
              <dl className="flex flex-col gap-1.5 text-base">
                <div className="flex justify-between">
                  <dt className="text-[#55625f]">Tiền hàng ({chosen.reduce((s, l) => s + l.quantity, 0)} món)</dt>
                  <dd>{vnd(q.subtotal)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[#55625f]">Phí giao dự kiến</dt>
                  <dd>{chosen.length ? (q.shipping ? vnd(q.shipping) : "Miễn phí") : "–"}</dd>
                </div>
                <div className="flex justify-between border-t border-[#eef2f1] pt-2 text-lg font-extrabold">
                  <dt>Tổng</dt>
                  <dd className="text-[#c2410c]">{vnd(q.total)}</dd>
                </div>
              </dl>
              {chosen.length > 0 && q.shipping > 0 && <p className="text-sm text-[#55625f]">Mỗi món là một đơn riêng; đơn từ {vnd(nextFree)} được miễn phí giao tiêu chuẩn.</p>}
              {best && save > 0 && (
                <p className="rounded-lg bg-[#e6f4f1] px-3 py-2 text-sm font-semibold text-[#0b5f56]">
                  Dùng mã <b>{best.v.code}</b> ở bước thanh toán để tiết kiệm {vnd(save)}.
                </p>
              )}
              {state?.limit !== undefined && chosen.length > 0 && (
                <p className={`rounded-lg px-3 py-2 text-sm font-semibold ${state.level === "over" ? "bg-[#fde8e8] text-[#a8232a]" : state.level === "warn" ? "bg-[#fff4e0] text-[#8a5300]" : "bg-[#f4f7f6] text-[#2d4642]"}`}>
                  {state.level === "over"
                    ? `Giỏ này làm vượt ngân sách tháng ${vnd(-(state.remaining ?? 0))}.`
                    : `Sau giỏ này còn ${vnd(state.remaining ?? 0)} trong ngân sách tháng (${state.pct}% đã dùng).`}
                </p>
              )}
              {overCat.map((c) => (
                <p key={c.cat} className="rounded-lg bg-[#fff4e0] px-3 py-2 text-sm font-semibold text-[#8a5300]">
                  {catLabel(c.cat)}: {c.level === "over" ? "vượt" : "sắp chạm"} hạn mức riêng ({vnd(c.spent + c.pending)} / {vnd(c.limit)}).
                </p>
              ))}
              <button
                type="button"
                disabled={!chosen.length || miss}
                onClick={() => router.push("/thanh-toan")}
                className="mt-1 inline-flex min-h-13 items-center justify-center gap-2 rounded-xl bg-[#0f766e] px-5 text-lg font-extrabold text-white transition-colors hover:bg-[#0b5f56] disabled:bg-[#a9bdb8]"
              >
                Thanh toán <IconArrowRight className="size-5" />
              </button>
              {!chosen.length && <p className="text-sm text-[#55625f]">Chọn ít nhất một món để thanh toán.</p>}
            </section>
            <section className="flex flex-col gap-2 rounded-2xl border border-[#c9daf0] bg-[#f3f8fd] p-4 text-[#0f2854]">
              <p className="flex items-center gap-2 text-base font-extrabold">
                <IconLogo className="size-5 [--logo-check:#f3f8fd]" /> TuTin xem giỏ giúp bạn
              </p>
              <div className="flex flex-wrap gap-1.5">
                {["Giỏ này dùng mã nào lợi nhất?", "Có món nào rẻ hơn mà vẫn tốt?", "Đặt hàng giỏ này"].map((t) => (
                  <button key={t} type="button" onClick={() => askTuTin(t)} className="min-h-10 rounded-full border border-[#c9daf0] bg-white px-3 text-sm font-semibold text-[#1c4d8d] hover:border-[#1c4d8d]">
                    {t}
                  </button>
                ))}
              </div>
            </section>
          </aside>
        </div>
      )}
    </ChoMauFrame>
  );
}
