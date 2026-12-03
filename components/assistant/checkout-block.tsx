"use client";

import { useEffect, useRef, useState } from "react";
import type { Block, ClientAction } from "@/lib/assistant/types";
import { PAYMENTS, quote, SHIPPING, VOUCHERS, type PaymentMethod, type ShippingMethod } from "@/lib/cho-mau/pricing";
import { readAddress, readCart, removeLines, type Address } from "@/lib/ui/cart";
import { chatState, patchMsg } from "@/lib/ui/chat";
import { checkout } from "@/lib/ui/cho-mau";
import { vnd } from "@/lib/ui/check-state";
import { ordersChanged } from "@/lib/ui/orders";
import { IconCheck, IconMapPin } from "../icons";
import { AddressForm, addressOk } from "../cho-mau/address-form";
import { ProductImg } from "../cho-mau/product-img";

// Phiếu đặt hàng TuTin soạn sẵn trong khung chat: đủ món, phân loại, địa chỉ, cách giao, thanh toán, mã giảm.
// Người dùng bấm "Đặt hàng" một lần là xong (sàn mô phỏng, không trừ tiền thật). Trạng thái lưu vào tin nhắn.

type CB = Extract<Block, { type: "checkout" }>;

function mark(msgId: string, index: number, value: string) {
  const m = chatState().msgs.find((x) => x.id === msgId);
  patchMsg(msgId, { checks: { ...(m?.checks ?? {}), [index]: value } });
}

export function CheckoutBlock({ block, msgId, index, state, run }: { block: CB; msgId: string; index: number; state?: string; run: (a: ClientAction) => void }) {
  const [opts, setOpts] = useState(() => block.lines.map((l) => ({ ...l.options })));
  const [qty, setQty] = useState(() => block.lines.map((l) => l.quantity));
  const [ship, setShip] = useState<ShippingMethod>(block.shipping_method);
  const [pay, setPay] = useState<PaymentMethod>(block.payment_method);
  const [voucher, setVoucher] = useState(block.voucher ?? "");
  const [addr, setAddr] = useState<Address | undefined>(undefined);
  const [editAddr, setEditAddr] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | undefined>();
  useEffect(() => {
    // Địa chỉ đọc sau khi gắn vào trang (localStorage chỉ có ở trình duyệt).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setAddr(readAddress());
  }, []);

  if (state?.startsWith("ordered:")) {
    const codes = state.slice(8).split(",");
    return (
      <div className="flex flex-col gap-2 rounded-2xl border border-[#9fd4b8] bg-[#effaf4] p-3 text-[#0b4d2c]">
        <p className="flex items-center gap-2 text-base font-extrabold">
          <IconCheck className="size-5" /> Đặt hàng thành công
        </p>
        <p className="text-sm">Mã đơn: {codes.map((c) => c.toUpperCase()).join(", ")}. Sàn mô phỏng sẽ xác nhận và giao trong ít phút; hỏi “đơn của tôi tới đâu rồi?” bất cứ lúc nào.</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => run({ kind: "go", href: codes.length === 1 ? `/don/${codes[0]}` : "/don" })} className="min-h-11 rounded-xl bg-[#0b6b3a] px-4 text-base font-bold text-white">
            Theo dõi đơn
          </button>
        </div>
      </div>
    );
  }

  const lines = block.lines.map((l, i) => ({ ...l, options: opts[i], quantity: qty[i] }));
  const missing = lines.flatMap((l) => Object.keys(l.option_values).filter((k) => !l.options[k]));
  const q = quote(
    lines.map((l) => ({ unit_price: l.product.price, quantity: l.quantity })),
    ship,
    voucher || undefined,
  );
  const usable = VOUCHERS.filter((x) => !quote(lines.map((l) => ({ unit_price: l.product.price, quantity: l.quantity })), ship, x.code).voucher_error);
  const ready = !missing.length && addressOk(addr) && !q.voucher_error && !busy;

  const place = async () => {
    if (!ready) return;
    setBusy(true);
    setErr(undefined);
    try {
      const r = await checkout({ lines: lines.map((l) => ({ product_id: l.product.id, options: l.options, quantity: l.quantity })), shipping_method: ship, payment_method: pay, voucher: voucher || undefined });
      if (block.from_cart) {
        const ids = new Set(lines.map((l) => l.product.id));
        removeLines(readCart().filter((c) => c.selected && ids.has(c.product_id)).map((c) => c.key));
      }
      ordersChanged();
      mark(msgId, index, `ordered:${r.orders.map((o) => o.id).join(",")}`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Chưa đặt được, bạn thử lại nhé");
    } finally {
      setBusy(false);
    }
  };

  const radio = (on: boolean) => `flex min-h-11 flex-1 flex-col justify-center rounded-lg border-2 px-3 py-1.5 text-left ${on ? "border-[#1c4d8d] bg-[#eaf2fc]" : "border-[#dde7f3] bg-white"}`;

  return (
    <div className="flex flex-col gap-3 rounded-2xl border-2 border-[#1c4d8d] bg-white p-3">
      <p className="text-base font-extrabold text-[#0f2854]">{block.title}</p>
      <ul className="flex flex-col gap-2">
        {lines.map((l, i) => (
          <li key={`${l.product.id}-${i}`} className="flex gap-2.5">
            <ProductImg path={l.product.img} alt="" size={200} className="size-14 shrink-0 rounded-lg border border-[#eef2f6]" />
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <p className="line-clamp-2 text-sm font-semibold leading-snug text-[#0f2854]">{l.product.name}</p>
              {Object.entries(l.option_values).map(([name, values]) => (
                <label key={name} className="flex items-center gap-2 text-sm text-[#2b3f61]">
                  <span className="shrink-0">{name}</span>
                  <select
                    value={l.options[name] ?? ""}
                    onChange={(e) => setOpts((o) => o.map((x, j) => (j === i ? { ...x, [name]: e.target.value } : x)))}
                    className={`min-h-9 min-w-0 flex-1 rounded-md border px-2 text-sm ${l.options[name] ? "border-[#c9daf0]" : "border-[#d97706] bg-[#fff7ed]"}`}
                  >
                    <option value="">Chọn {name.toLowerCase()}</option>
                    {values.map((v) => (
                      <option key={v} value={v}>
                        {v}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-extrabold text-[#c2410c]">{vnd(l.product.price)}</span>
                <span className="flex items-center gap-1 text-sm">
                  <button type="button" aria-label="Bớt một" disabled={l.quantity <= 1} onClick={() => setQty((x) => x.map((n, j) => (j === i ? Math.max(1, n - 1) : n)))} className="size-8 rounded-md border border-[#c9daf0] font-bold disabled:opacity-40">
                    −
                  </button>
                  <span className="w-6 text-center font-bold tabular-nums">{l.quantity}</span>
                  <button type="button" aria-label="Thêm một" disabled={l.quantity >= 10} onClick={() => setQty((x) => x.map((n, j) => (j === i ? Math.min(10, n + 1) : n)))} className="size-8 rounded-md border border-[#c9daf0] font-bold disabled:opacity-40">
                    +
                  </button>
                </span>
              </div>
            </div>
          </li>
        ))}
      </ul>

      <div className="flex flex-col gap-1.5">
        <p className="flex items-center gap-1.5 text-sm font-bold text-[#2b3f61]">
          <IconMapPin className="size-4" /> Giao tới
        </p>
        {addr && addressOk(addr) && !editAddr ? (
          <div className="flex items-start justify-between gap-2 rounded-lg bg-[#f6f8fb] px-3 py-2 text-sm text-[#0f2854]">
            <span>
              <b>{addr.name}</b> · {addr.phone}
              <br />
              {addr.line}, {addr.area}
            </span>
            <button type="button" onClick={() => setEditAddr(true)} className="shrink-0 font-bold text-[#1c4d8d] underline underline-offset-2">
              Sửa
            </button>
          </div>
        ) : (
          <AddressForm
            compact
            initial={addr}
            onSaved={(a) => {
              setAddr(a);
              setEditAddr(false);
            }}
          />
        )}
      </div>

      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1 text-sm font-bold text-[#2b3f61]">Giao hàng</legend>
        <div className="flex gap-2">
          {(Object.keys(SHIPPING) as ShippingMethod[]).map((k) => (
            <button key={k} type="button" aria-pressed={ship === k} onClick={() => setShip(k)} className={radio(ship === k)}>
              <span className="text-sm font-bold text-[#0f2854]">{SHIPPING[k].label}</span>
              <span className="text-xs text-[#55657f]">{k === "hoa_toc" ? vnd(SHIPPING.hoa_toc.fee) : `${vnd(SHIPPING.tieu_chuan.fee)}, miễn phí từ ${vnd(SHIPPING.tieu_chuan.freeFrom)}`}</span>
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1 text-sm font-bold text-[#2b3f61]">Thanh toán</legend>
        <div className="flex gap-2">
          {(Object.keys(PAYMENTS) as PaymentMethod[]).map((k) => (
            <button key={k} type="button" aria-pressed={pay === k} onClick={() => setPay(k)} className={radio(pay === k)}>
              <span className="text-sm font-bold text-[#0f2854]">{PAYMENTS[k].label}</span>
              <span className="text-xs text-[#55657f]">{PAYMENTS[k].note}</span>
            </button>
          ))}
        </div>
      </fieldset>
      <label className="flex flex-col gap-1 text-sm font-bold text-[#2b3f61]">
        Mã giảm giá
        <select value={voucher} onChange={(e) => setVoucher(e.target.value)} className="min-h-11 rounded-lg border border-[#c9daf0] px-2 text-base font-normal text-[#0f2854]">
          <option value="">Không dùng mã</option>
          {usable.map((x) => (
            <option key={x.code} value={x.code}>
              {x.code} – {x.label}
            </option>
          ))}
        </select>
      </label>

      <dl className="flex flex-col gap-1 border-t border-[#eef2f6] pt-2 text-sm text-[#2b3f61]">
        <div className="flex justify-between">
          <dt>Tiền hàng</dt>
          <dd>{vnd(q.subtotal)}</dd>
        </div>
        <div className="flex justify-between">
          <dt>Phí giao</dt>
          <dd>{q.shipping ? vnd(q.shipping) : "Miễn phí"}</dd>
        </div>
        {q.discount > 0 && (
          <div className="flex justify-between text-[#0b6b3a]">
            <dt>Giảm giá ({q.voucher?.code})</dt>
            <dd>−{vnd(q.discount)}</dd>
          </div>
        )}
        <div className="flex justify-between text-base font-extrabold text-[#0f2854]">
          <dt>Tổng thanh toán</dt>
          <dd>{vnd(q.total)}</dd>
        </div>
      </dl>
      {block.budget_note && <p className={`rounded-lg px-3 py-2 text-sm font-semibold ${block.budget_note.startsWith("⚠") ? "bg-[#fff4e5] text-[#8a4b00]" : "bg-[#f6f8fb] text-[#2b3f61]"}`}>{block.budget_note}</p>}
      {missing.length > 0 && <p className="text-sm font-semibold text-[#8a4b00]">Chọn {[...new Set(missing)].join(", ").toLowerCase()} trước khi đặt.</p>}
      {err && (
        <p role="alert" className="text-sm font-semibold text-[#b42318]">
          {err}
        </p>
      )}
      <button type="button" disabled={!ready} onClick={place} className="min-h-12 rounded-xl bg-[#0f766e] px-4 text-base font-extrabold text-white transition-colors hover:bg-[#0b5f56] disabled:bg-[#9fb3cf]">
        {busy ? "Đang đặt…" : `Đặt hàng · ${vnd(q.total)}`}
      </button>
      <p className="text-xs text-[#55657f]">Sàn mô phỏng: không trừ tiền thật, không giao hàng thật.</p>
    </div>
  );
}

/** Việc TuTin tự làm ngay khi trả lời (đảo ngược được): chạy một lần, ghi lại vào tin nhắn. */
export function DoBlock({ block, msgId, index, state, run }: { block: Extract<Block, { type: "do" }>; msgId: string; index: number; state?: string; run: (a: ClientAction) => Promise<void> }) {
  const ran = useRef(state === "done");
  useEffect(() => {
    if (ran.current) return;
    ran.current = true;
    mark(msgId, index, "done");
    // Thêm giỏ: không hiện thêm tin "Đã thêm…" lần nữa (khối này đã báo).
    if (block.action.kind === "add_to_cart") {
      void import("@/lib/ui/cart").then((m) => m.addToCart(block.action.kind === "add_to_cart" ? block.action.lines.map((l) => ({ ...l, from: "tutin" as const })) : []));
    } else if (block.action.kind === "edit_cart") {
      // Sửa giỏ bằng lời: làm luôn, không hiện thêm tin "Đã …" lần nữa (khối này đã báo).
      const a = block.action;
      void import("@/lib/ui/cart").then((m) => {
        m.removeLines(m.readCart().filter((l) => a.remove.includes(l.product_id)).map((l) => l.key));
        if (a.add.length) m.addToCart(a.add.map((l) => ({ ...l, from: "tutin" as const })));
      });
    } else void run(block.action);
  }, [block, msgId, index, run]);
  return (
    <div className="flex items-start gap-2 self-start rounded-2xl rounded-tl-md bg-white px-4 py-3 text-base leading-relaxed text-[#0f2854] shadow-[0_1px_2px_rgba(15,40,84,0.08)]">
      <IconCheck className="mt-1 size-4 shrink-0 text-[#0b6b3a]" />
      <span>{block.done}</span>
    </div>
  );
}
