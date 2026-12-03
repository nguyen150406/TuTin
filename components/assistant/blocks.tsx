"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Block, CartItem, ClientAction, ComposedCart, Pick, Usage } from "@/lib/assistant/types";
import type { Profile } from "@/lib/personal/profile";
import { readBudget, saveBudget } from "@/lib/ui/budget";
import { addToCart, readCart, readFavorites, removeLines, toggleFavorite } from "@/lib/ui/cart";
import { newId, pushMsg, setOpen } from "@/lib/ui/chat";
import { cancelOrder, cancelReturn, confirmReceived } from "@/lib/ui/cho-mau";
import { vnd } from "@/lib/ui/check-state";
import { ordersChanged } from "@/lib/ui/orders";
import { readProfile, saveProfile } from "@/lib/ui/profile";
import { IconCart, IconCheck, IconRefresh, IconStar, IconX } from "../icons";
import { ProductImg } from "../cho-mau/product-img";
import { CheckBlock } from "./check-block";
import { CheckoutBlock, DoBlock } from "./checkout-block";

// Vẽ các khối trả lời của trợ lý trong khung chat. Mọi hành động có hậu quả (thêm giỏ, hủy đơn, đặt ngân sách)
// chỉ chạy khi người dùng bấm – trợ lý đề xuất, người dùng quyết.

const isMobile = () => typeof window !== "undefined" && window.matchMedia("(max-width: 767px)").matches;

function say(text: string) {
  pushMsg({ id: newId(), role: "assistant", blocks: [{ type: "text", text }], at: Date.now() });
}

export function useRunAction(send: (t: string) => void) {
  const router = useRouter();
  return async (a: ClientAction): Promise<void> => {
    switch (a.kind) {
      case "add_to_cart": {
        addToCart(a.lines.map((l) => ({ ...l, from: "tutin" as const })));
        const n = a.lines.reduce((s, l) => s + l.quantity, 0);
        pushMsg({ id: newId(), role: "assistant", blocks: [{ type: "text", text: `Đã thêm ${n} món vào giỏ.` }, { type: "actions", items: [{ label: "Xem giỏ hàng", action: { kind: "go", href: "/gio-hang" }, tone: "primary" }, { label: "Thanh toán", action: { kind: "go", href: "/thanh-toan" }, tone: "quiet" }] }], at: Date.now() });
        return;
      }
      case "favorite":
        if (!readFavorites().includes(a.product_id)) toggleFavorite(a.product_id);
        return;
      case "edit_cart": {
        removeLines(readCart().filter((l) => a.remove.includes(l.product_id)).map((l) => l.key));
        if (a.add.length) addToCart(a.add.map((l) => ({ ...l, from: "tutin" as const })));
        pushMsg({ id: newId(), role: "assistant", blocks: [{ type: "text", text: a.done }, { type: "actions", items: [{ label: "Xem giỏ hàng", action: { kind: "go", href: "/gio-hang" }, tone: "primary" }, { label: "Thanh toán", action: { kind: "go", href: "/thanh-toan" }, tone: "quiet" }] }], at: Date.now() });
        return;
      }
      case "go":
        if (isMobile()) setOpen(false);
        router.push(a.href);
        return;
      case "ask":
        send(a.text);
        return;
      case "cancel_order":
        try {
          const o = await cancelOrder(a.order_id, a.reason);
          ordersChanged();
          say(`Đã hủy đơn ${o.code}. Đơn đã hủy không tính vào chi tiêu tháng này.`);
        } catch (e) {
          say(e instanceof Error ? e.message : "Chưa hủy được, bạn thử lại nhé");
        }
        return;
      case "cancel_return":
        try {
          const r = await cancelReturn(a.return_id);
          ordersChanged();
          say(`Đã hủy yêu cầu trả hàng ${r.code}. Còn hạn trả thì bạn vẫn gửi lại được.`);
        } catch (e) {
          say(e instanceof Error ? e.message : "Chưa hủy được yêu cầu, bạn thử lại nhé");
        }
        return;
      case "confirm_received":
        try {
          const o = await confirmReceived(a.order_id);
          ordersChanged();
          say(`Đã xác nhận nhận đơn ${o.code}. Nếu có vấn đề, bạn vẫn trả hàng được tới hết ngày ${o.return_until.slice(8, 10)}/${o.return_until.slice(5, 7)}.`);
        } catch (e) {
          say(e instanceof Error ? e.message : "Chưa xác nhận được, bạn thử lại nhé");
        }
        return;
      case "set_budget":
        saveBudget({ ...(readBudget() ?? {}), monthly: a.monthly });
        pushMsg({ id: newId(), role: "assistant", blocks: [{ type: "text", text: `Đã đặt ngân sách ${vnd(a.monthly)} mỗi tháng (lưu trên máy này). Mình sẽ nhắc khi giỏ hoặc đơn sắp vượt.` }, { type: "suggest", items: ["Tháng này tôi tiêu bao nhiêu?", "Soạn giỏ trong ngân sách còn lại"] }], at: Date.now() });
        return;
      case "set_warn": {
        const b = readBudget();
        // Chưa có ngân sách thì mức nhắc không có gì để so: nói rõ, không báo "đã đổi".
        if (!b) {
          say("Bạn chưa đặt ngân sách nên chưa lưu mức nhắc. Đặt ngân sách tháng trước (vd “đặt ngân sách 3 triệu mỗi tháng”) rồi đổi mức nhắc nhé.");
          return;
        }
        saveBudget({ ...b, warn_pct: a.pct });
        say(`Đã đổi mức nhắc thành ${a.pct}% ngân sách tháng (lưu trên máy này).`);
        return;
      }
      case "set_cat_budget": {
        const b = readBudget() ?? {};
        saveBudget({ ...b, cats: { ...(b.cats ?? {}), [a.cat]: a.limit } });
        pushMsg({ id: newId(), role: "assistant", blocks: [{ type: "text", text: `Đã đặt hạn mức ${vnd(a.limit)} mỗi tháng cho mục này (lưu trên máy này). Giỏ và trang thanh toán sẽ báo trước nếu đơn làm vượt.` }, { type: "suggest", items: ["Tháng này tôi tiêu bao nhiêu?"] }], at: Date.now() });
        return;
      }
      case "clear_budget": {
        const b = readBudget() ?? {};
        const cats = { ...(b.cats ?? {}) };
        if (a.cat) delete cats[a.cat];
        saveBudget(a.cat ? { ...b, cats } : { ...b, monthly: undefined });
        pushMsg({ id: newId(), role: "assistant", blocks: [{ type: "text", text: a.cat ? "Đã bỏ hạn mức của mục này." : "Đã tắt ngân sách tháng. Hạn mức theo danh mục (nếu có) vẫn giữ." }, { type: "suggest", items: ["Đặt ngân sách 3 triệu mỗi tháng", "Tháng này tôi tiêu bao nhiêu?"] }], at: Date.now() });
        return;
      }
      case "save_profile":
        saveProfile({ ...(readProfile() ?? {}), ...(a.patch as Partial<Profile>) });
        say("Đã lưu số đo vào hồ sơ trên máy này.");
        return;
      case "use_voucher":
        sessionStorage.setItem("chomau:voucher", a.code);
        pushMsg({ id: newId(), role: "assistant", blocks: [{ type: "text", text: `Đã ghi nhớ mã ${a.code}, trang thanh toán sẽ tự áp mã này.` }, { type: "actions", items: [{ label: "Thanh toán ngay", action: { kind: "go", href: "/thanh-toan" }, tone: "primary" }] }], at: Date.now() });
        return;
    }
  };
}

const btnTone = {
  primary: "bg-[#1c4d8d] text-white hover:bg-[#0f2854]",
  danger: "bg-[#b42318] text-white hover:bg-[#912018]",
  quiet: "border border-[#c9daf0] bg-white text-[#1c4d8d] hover:border-[#1c4d8d]",
} as const;

function Bubble({ children }: { children: React.ReactNode }) {
  return <div className="max-w-full self-start rounded-2xl rounded-tl-md bg-white px-4 py-3 text-base leading-relaxed text-[#0f2854] shadow-[0_1px_2px_rgba(15,40,84,0.08)]">{children}</div>;
}

function Text({ text }: { text: string }) {
  return (
    <Bubble>
      {text.split("\n").map((line, i) =>
        line.startsWith("•") ? (
          <p key={i} className="pl-4 -indent-3.5">
            {line}
          </p>
        ) : line.startsWith("⚠") ? (
          <p key={i} className="mt-1 rounded-lg bg-[#fff4e5] px-2 py-1 font-semibold text-[#8a4b00]">
            {line}
          </p>
        ) : (
          <p key={i} className={i ? "mt-1" : ""}>
            {line}
          </p>
        ),
      )}
    </Bubble>
  );
}

function optsText(o: Record<string, string>) {
  return Object.entries(o)
    .map(([k, v]) => `${k}: ${v}`)
    .join(" · ");
}

function MiniCard({ pick, onAdd, compact }: { pick: Pick; onAdd?: () => void; compact?: boolean }) {
  const p = pick.product;
  const close = () => isMobile() && setOpen(false);
  return (
    <div className="flex gap-3 rounded-xl border border-[#dde7f3] bg-white p-2.5">
      <Link href={`/sp/${p.id}`} onClick={close} className="shrink-0">
        <ProductImg path={p.img} alt={p.name} size={200} className={`${compact ? "size-16" : "size-20"} rounded-lg border border-[#eef2f6]`} />
      </Link>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <Link href={`/sp/${p.id}`} onClick={close} className="line-clamp-2 text-[15px] font-semibold leading-snug text-[#0f2854] hover:underline">
          {p.name}
        </Link>
        <p className="flex flex-wrap items-baseline gap-x-2">
          <span className="text-base font-extrabold text-[#c2410c]">{vnd(p.price)}</span>
          {pick.quantity > 1 && <span className="text-sm text-[#55657f]">× {pick.quantity}</span>}
        </p>
        {pick.why && <p className="text-sm leading-snug text-[#55657f]">{pick.why}</p>}
        {Object.keys(pick.options).length > 0 && <p className="text-sm text-[#2b3f61]">{optsText(pick.options)}</p>}
        {pick.missing.length > 0 && <p className="text-sm font-semibold text-[#8a4b00]">Cần chọn {pick.missing.join(", ").toLowerCase()}</p>}
        {onAdd &&
          (pick.missing.length ? (
            <Link href={`/sp/${p.id}`} onClick={close} className="mt-1 inline-flex min-h-10 items-center self-start rounded-lg border border-[#c9daf0] px-3 text-sm font-bold text-[#1c4d8d]">
              Chọn phân loại
            </Link>
          ) : (
            <button type="button" onClick={onAdd} className="mt-1 inline-flex min-h-10 items-center gap-1.5 self-start rounded-lg border border-[#c9daf0] px-3 text-sm font-bold text-[#1c4d8d] hover:border-[#1c4d8d]">
              <IconCart className="size-4" /> Thêm vào giỏ
            </button>
          ))}
      </div>
    </div>
  );
}

function Products({ block, run }: { block: Extract<Block, { type: "products" }>; run: (a: ClientAction) => void }) {
  return (
    <div className="flex flex-col gap-2">
      {block.title && <p className="px-1 text-sm font-bold text-[#2b3f61]">{block.title}</p>}
      {block.items.map((it, i) => (
        <div key={it.product.id} className="relative">
          <span className="absolute -left-1 -top-1 z-10 flex size-6 items-center justify-center rounded-full bg-[#0f2854] text-xs font-bold text-white">{i + 1}</span>
          <MiniCard pick={it} onAdd={() => run({ kind: "add_to_cart", lines: [{ product_id: it.product.id, options: it.options, quantity: it.quantity }] })} />
        </div>
      ))}
      {block.more && (
        <Link href={block.more} onClick={() => isMobile() && setOpen(false)} className="self-start px-1 text-sm font-bold text-[#1c4d8d] underline underline-offset-2">
          Xem tất cả trên sàn
        </Link>
      )}
    </div>
  );
}

function CartView({ cart, run }: { cart: ComposedCart; run: (a: ClientAction) => void }) {
  // Mỗi vị trí: chỉ số món đang chọn (0 = món TuTin chọn, 1.. = món thay thế), hoặc -1 = bỏ.
  const [sel, setSel] = useState<number[]>(() => cart.items.map(() => 0));
  const [added, setAdded] = useState(false);
  const current = (it: CartItem, k: number): Pick | undefined => (k < 0 ? undefined : k === 0 ? it : it.alternatives[k - 1]);
  const chosen = cart.items.map((it, i) => current(it, sel[i])).filter(Boolean) as Pick[];
  const total = chosen.reduce((s, p) => s + p.product.price * p.quantity, 0);
  const over = cart.budget ? total > cart.budget : false;
  const ready = chosen.filter((p) => !p.missing.length);
  const pct = cart.budget ? Math.min(100, Math.round((total / cart.budget) * 100)) : 0;
  return (
    <div className="flex flex-col gap-2 rounded-2xl border border-[#c9daf0] bg-white p-3">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-base font-extrabold text-[#0f2854]">{cart.need}</p>
        <p className="shrink-0 text-sm text-[#55657f]">{chosen.length} món</p>
      </div>
      {cart.budget && cart.budget < 50_000_000 && (
        <div className="flex flex-col gap-1">
          <div className="h-2 overflow-hidden rounded-full bg-[#e6eef8]">
            <div className={`h-full rounded-full ${over ? "bg-[#b42318]" : "bg-[#1c4d8d]"}`} style={{ width: `${pct}%` }} />
          </div>
          <p className="text-sm text-[#2b3f61]">
            <b>{vnd(total)}</b> / {vnd(cart.budget)} {over ? <span className="font-bold text-[#b42318]">· vượt {vnd(total - cart.budget)}</span> : <span>· còn {vnd(cart.budget - total)}</span>}
          </p>
        </div>
      )}
      <ul className="flex flex-col gap-2">
        {cart.items.map((it, i) => {
          const p = current(it, sel[i]);
          const alts = it.alternatives.length;
          return (
            <li key={it.slot} className="flex flex-col gap-1">
              <div className="flex items-center justify-between gap-2 px-0.5">
                <span className="text-sm font-bold text-[#1c4d8d]">{it.slot}</span>
                <span className="flex gap-1">
                  {p && alts > 0 && (
                    <button type="button" onClick={() => setSel((s) => s.map((x, j) => (j === i ? (x + 1) % (alts + 1) : x)))} className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2 text-sm font-semibold text-[#1c4d8d] hover:bg-[#eaf2fc]">
                      <IconRefresh className="size-4" /> Đổi ({sel[i] + 1}/{alts + 1})
                    </button>
                  )}
                  <button type="button" onClick={() => setSel((s) => s.map((x, j) => (j === i ? (x < 0 ? 0 : -1) : x)))} aria-label={p ? `Bỏ ${it.slot}` : `Lấy lại ${it.slot}`} className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2 text-sm font-semibold text-[#55657f] hover:bg-[#f1f4f8]">
                    {p ? <IconX className="size-4" /> : "Lấy lại"}
                  </button>
                </span>
              </div>
              {p ? <MiniCard pick={p} compact /> : <p className="rounded-lg border border-dashed border-[#c9daf0] px-3 py-2 text-sm text-[#55657f]">Đã bỏ khỏi giỏ</p>}
            </li>
          );
        })}
      </ul>
      {cart.missing.length > 0 && (
        <ul className="flex flex-col gap-0.5 rounded-lg bg-[#f6f8fb] px-3 py-2 text-sm text-[#55657f]">
          {cart.missing.map((m) => (
            <li key={m.slot}>
              <b className="text-[#2b3f61]">{m.slot}:</b> {m.reason}
            </li>
          ))}
        </ul>
      )}
      {cart.notes.map((n) => (
        <p key={n} className="text-sm text-[#2b3f61]">
          {n}
        </p>
      ))}
      {added ? (
        <div className="flex flex-wrap gap-2">
          <p className="flex w-full items-center gap-1.5 text-sm font-bold text-[#0b6b3a]">
            <IconCheck className="size-4" /> Đã thêm {ready.length} món vào giỏ
          </p>
          <button type="button" onClick={() => run({ kind: "go", href: "/gio-hang" })} className={`min-h-11 rounded-xl px-4 text-base font-bold ${btnTone.primary}`}>
            Xem giỏ hàng
          </button>
          <button type="button" onClick={() => run({ kind: "go", href: "/thanh-toan" })} className={`min-h-11 rounded-xl px-4 text-base font-bold ${btnTone.quiet}`}>
            Thanh toán
          </button>
        </div>
      ) : (
        <button
          type="button"
          disabled={!chosen.length}
          onClick={() => {
            addToCart(chosen.map((p) => ({ product_id: p.product.id, options: p.options, quantity: p.quantity, from: "tutin" as const })));
            setAdded(true);
          }}
          className={`inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-4 text-base font-bold disabled:opacity-50 ${btnTone.primary}`}
        >
          <IconCart className="size-5" /> Thêm cả giỏ ({chosen.length} món · {vnd(total)})
        </button>
      )}
      {!added && chosen.length > ready.length && <p className="text-sm text-[#8a4b00]">Món chưa chọn size vẫn được thêm, bạn chọn size trong giỏ trước khi thanh toán.</p>}
    </div>
  );
}

function SizeView({ block }: { block: Extract<Block, { type: "size" }> }) {
  const basis = { shop: "theo bảng size của shop", chuan: "theo bảng size phổ biến", chan: "theo chiều dài bàn chân", eo: "theo vòng eo" }[block.advice.basis];
  return (
    <div className="flex flex-col gap-2 rounded-2xl border border-[#c9daf0] bg-white p-3">
      <div className="flex items-center gap-3">
        <span className="flex min-w-16 flex-col items-center rounded-xl bg-[#0f2854] px-3 py-2 text-white">
          <span className="text-xs font-semibold text-white/75">{block.option}</span>
          <span className="text-2xl font-extrabold leading-tight">{block.advice.value}</span>
        </span>
        <div className="min-w-0">
          <p className="line-clamp-2 text-sm font-semibold text-[#0f2854]">{block.product.name}</p>
          <p className="text-sm text-[#55657f]">Gợi ý {basis}</p>
        </div>
      </div>
      <p className="text-base text-[#2b3f61]">{block.advice.reason}.</p>
      <p className="text-sm text-[#55657f]">Shop có: {block.values.join(", ")}</p>
    </div>
  );
}

function ProfileForm({ block, send }: { block: Extract<Block, { type: "profile_form" }>; send: (t: string) => void }) {
  const p = readProfile() ?? {};
  const [gender, setGender] = useState<"nam" | "nu" | undefined>(p.gender);
  const [h, setH] = useState(p.height_cm ? String(p.height_cm) : "");
  const [w, setW] = useState(p.weight_kg ? String(p.weight_kg) : "");
  const [f, setF] = useState(p.foot_cm ? String(p.foot_cm) : "");
  const [done, setDone] = useState(false);
  const num = (s: string, lo: number, hi: number) => {
    const n = Number(s.replace(",", "."));
    return Number.isFinite(n) && n >= lo && n <= hi ? n : undefined;
  };
  const height = num(h, 80, 220);
  const weight = num(w, 15, 200);
  const foot = num(f, 12, 33);
  const ok = Boolean(height || weight || foot);
  if (done) return <Text text="Đã lưu số đo trên máy này." />;
  const field = "min-h-11 w-full rounded-lg border border-[#c9daf0] bg-[#f8fbff] px-3 text-base text-[#0f2854] outline-none focus:border-[#1c4d8d]";
  return (
    <form
      className="flex flex-col gap-3 rounded-2xl border border-[#c9daf0] bg-white p-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!ok) return;
        saveProfile({ ...p, gender, height_cm: height, weight_kg: weight, foot_cm: foot });
        setDone(true);
        send(block.resend);
      }}
    >
      <fieldset className="flex gap-2">
        <legend className="mb-1.5 text-sm font-bold text-[#2b3f61]">Giới tính</legend>
        {(["nam", "nu"] as const).map((g) => (
          <button key={g} type="button" aria-pressed={gender === g} onClick={() => setGender(g)} className={`min-h-11 flex-1 rounded-lg border-2 text-base font-semibold ${gender === g ? "border-[#1c4d8d] bg-[#eaf2fc] text-[#0f2854]" : "border-[#dde7f3] text-[#2b3f61]"}`}>
            {g === "nam" ? "Nam" : "Nữ"}
          </button>
        ))}
      </fieldset>
      <div className="grid grid-cols-3 gap-2">
        <label className="flex flex-col gap-1 text-sm font-bold text-[#2b3f61]">
          Cao (cm)
          <input inputMode="numeric" value={h} onChange={(e) => setH(e.target.value)} placeholder="165" className={field} />
        </label>
        <label className="flex flex-col gap-1 text-sm font-bold text-[#2b3f61]">
          Nặng (kg)
          <input inputMode="numeric" value={w} onChange={(e) => setW(e.target.value)} placeholder="55" className={field} />
        </label>
        <label className="flex flex-col gap-1 text-sm font-bold text-[#2b3f61]">
          Chân (cm)
          <input inputMode="decimal" value={f} onChange={(e) => setF(e.target.value)} placeholder="24,5" className={field} />
        </label>
      </div>
      <button type="submit" disabled={!ok} className={`min-h-11 rounded-xl text-base font-bold disabled:opacity-50 ${btnTone.primary}`}>
        Lưu và chọn size
      </button>
      <p className="text-sm text-[#55657f]">Chỉ lưu trên máy này. Sửa đầy đủ hơn ở trang Hồ sơ.</p>
    </form>
  );
}

const STATUS_TONE: Record<string, string> = {
  cho_xac_nhan: "bg-[#fff4e5] text-[#8a4b00]",
  da_xac_nhan: "bg-[#eaf2fc] text-[#1c4d8d]",
  dang_giao: "bg-[#eaf2fc] text-[#1c4d8d]",
  da_giao: "bg-[#e7f6ee] text-[#0b6b3a]",
  da_huy: "bg-[#f1f4f8] text-[#55657f]",
};

function Orders({ block, run, send }: { block: Extract<Block, { type: "orders" }>; run: (a: ClientAction) => void; send: (t: string) => void }) {
  return (
    <ul className="flex flex-col gap-2">
      {block.orders.map((o) => (
        <li key={o.id} className="flex flex-col gap-2 rounded-xl border border-[#dde7f3] bg-white p-2.5">
          <div className="flex gap-3">
            {o.img && <ProductImg path={o.img} alt="" size={200} className="size-14 shrink-0 rounded-lg border border-[#eef2f6]" />}
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-2 text-sm">
                <b className="text-[#0f2854]">{o.code}</b>
                <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${STATUS_TONE[o.status] ?? STATUS_TONE.da_huy}`}>{o.status_label}</span>
              </p>
              <p className="line-clamp-1 text-sm text-[#2b3f61]">{o.product}</p>
              <p className="text-sm font-bold text-[#0f2854]">{vnd(o.total)}</p>
              {o.return_label && <p className="text-sm text-[#55657f]">Trả hàng {o.return_label}</p>}
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {block.pick ? (
              <button type="button" onClick={() => send(`${block.pick} ${o.code}`)} className={`min-h-10 rounded-lg px-3 text-sm font-bold ${btnTone.primary}`}>
                {block.pick} {o.code}
              </button>
            ) : (
              <>
                <button type="button" onClick={() => run({ kind: "go", href: `/don/${o.id}` })} className={`min-h-10 rounded-lg px-3 text-sm font-bold ${btnTone.quiet}`}>
                  Xem đơn
                </button>
                {o.returnable && (
                  <button type="button" onClick={() => send(`Trả hàng đơn ${o.code}`)} className={`min-h-10 rounded-lg px-3 text-sm font-bold ${btnTone.quiet}`}>
                    Trả hàng
                  </button>
                )}
                {o.can_cancel && (
                  <button type="button" onClick={() => send(`Hủy đơn ${o.code}`)} className={`min-h-10 rounded-lg px-3 text-sm font-bold ${btnTone.quiet}`}>
                    Hủy đơn
                  </button>
                )}
              </>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

function BudgetView({ block, run }: { block: Extract<Block, { type: "budget" }>; run: (a: ClientAction) => void }) {
  const s = block.state;
  const pct = s.pct ?? 0;
  const tone = s.level === "over" ? "bg-[#b42318]" : s.level === "warn" ? "bg-[#d97706]" : "bg-[#1c4d8d]";
  const maxCat = Math.max(1, ...block.cats.map((c) => c.spent));
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-[#c9daf0] bg-white p-3">
      {s.limit ? (
        <div className="flex flex-col gap-1.5">
          <div className="flex items-baseline justify-between">
            <span className="text-sm font-bold text-[#2b3f61]">Ngân sách tháng</span>
            <span className="text-sm text-[#55657f]">{pct}%</span>
          </div>
          <div className="h-3 overflow-hidden rounded-full bg-[#e6eef8]">
            <div className={`h-full rounded-full ${tone}`} style={{ width: `${Math.min(100, pct)}%` }} />
          </div>
          <dl className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-lg bg-[#f6f8fb] p-2">
              <dt className="text-xs text-[#55657f]">Đã chi</dt>
              <dd className="text-sm font-extrabold text-[#0f2854]">{vnd(s.spent)}</dd>
            </div>
            <div className="rounded-lg bg-[#f6f8fb] p-2">
              <dt className="text-xs text-[#55657f]">{(s.remaining ?? 0) >= 0 ? "Còn lại" : "Vượt"}</dt>
              <dd className={`text-sm font-extrabold ${(s.remaining ?? 0) >= 0 ? "text-[#0b6b3a]" : "text-[#b42318]"}`}>{vnd(Math.abs(s.remaining ?? 0))}</dd>
            </div>
            <div className="rounded-lg bg-[#f6f8fb] p-2">
              <dt className="text-xs text-[#55657f]">Mỗi ngày</dt>
              <dd className="text-sm font-extrabold text-[#0f2854]">{s.perDay ? vnd(s.perDay) : "–"}</dd>
            </div>
          </dl>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <p className="text-sm text-[#2b3f61]">Chưa đặt ngân sách tháng. Chọn nhanh:</p>
          <div className="flex flex-wrap gap-2">
            {[2_000_000, 3_000_000, 5_000_000].map((m) => (
              <button key={m} type="button" onClick={() => run({ kind: "set_budget", monthly: m })} className={`min-h-10 rounded-lg px-3 text-sm font-bold ${btnTone.quiet}`}>
                {m / 1_000_000} triệu/tháng
              </button>
            ))}
          </div>
        </div>
      )}
      {block.cats.length > 0 && (
        <ul className="flex flex-col gap-1.5" aria-label="Chi theo danh mục">
          {block.cats.slice(0, 5).map((c) => (
            <li key={c.key} className="grid grid-cols-[7.5rem_1fr_auto] items-center gap-2 text-sm">
              <span className="truncate text-[#2b3f61]">{c.name}</span>
              <span className="h-2 overflow-hidden rounded-full bg-[#eef2f6]">
                <span className="block h-full rounded-full bg-[#4988c4]" style={{ width: `${Math.round((c.spent / maxCat) * 100)}%` }} />
              </span>
              <span className="font-semibold tabular-nums text-[#0f2854]">{vnd(c.spent)}</span>
            </li>
          ))}
        </ul>
      )}
      {block.tips.length > 0 && (
        <ul className="flex flex-col gap-1 text-sm text-[#2b3f61]">
          {block.tips.map((t) => (
            <li key={t} className="pl-4 -indent-3.5">
              • {t}
            </li>
          ))}
        </ul>
      )}
      <button type="button" onClick={() => run({ kind: "go", href: "/ngan-sach" })} className="self-start text-sm font-bold text-[#1c4d8d] underline underline-offset-2">
        Mở trang ngân sách
      </button>
    </div>
  );
}

function Compare({ block }: { block: Extract<Block, { type: "compare" }> }) {
  return (
    <div className="flex flex-col gap-2 rounded-2xl border border-[#c9daf0] bg-white p-3">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[22rem] border-collapse text-sm">
          <thead>
            <tr>
              <th className="w-20" />
              {block.items.map((p) => (
                <th key={p.id} className="px-1.5 pb-2 align-top font-normal">
                  <Link href={`/sp/${p.id}`} onClick={() => isMobile() && setOpen(false)} className="flex flex-col items-center gap-1 text-[#0f2854] hover:underline">
                    <ProductImg path={p.img} alt="" size={200} className="size-14 rounded-lg border border-[#eef2f6]" />
                    <span className="line-clamp-2 text-xs font-semibold leading-snug">{p.name}</span>
                  </Link>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {block.rows.map((r) => (
              <tr key={r.label} className="border-t border-[#eef2f6]">
                <th scope="row" className="py-1.5 pr-2 text-left align-top text-xs font-semibold text-[#55657f]">
                  {r.label}
                </th>
                {r.values.map((v, i) => (
                  <td key={i} className={`px-1.5 py-1.5 text-center align-top ${r.best === i ? "font-extrabold text-[#0b6b3a]" : "text-[#0f2854]"}`}>
                    {v}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-base text-[#0f2854]">{block.verdict}</p>
    </div>
  );
}

export function UsageLine({ usage }: { usage: Usage }) {
  const [kind] = usage.route.split(":");
  const label =
    usage.llm_calls === 0
      ? kind === "cache"
        ? "Dùng lại kết quả đã có · 0 token"
        : kind === "kiem_chung"
          ? "Giao cho bộ máy kiểm chứng"
          : "Trả lời bằng dữ liệu sàn + luật · 0 lượt AI"
      : `${usage.llm_calls} lượt AI${usage.model ? ` (${usage.model.replace(/^openai\//, "")})` : ""} · ${(usage.tokens_in + usage.tokens_out).toLocaleString("vi-VN")} token${usage.cached ? " · có dùng lại" : ""}`;
  return (
    <p className="px-1 text-xs text-[#6b7c96]" title={usage.route}>
      {label} · {usage.ms < 1000 ? `${usage.ms} ms` : `${(usage.ms / 1000).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} giây`}
    </p>
  );
}

export function BlockView({ block, msgId, index, checks, send, disabled }: { block: Block; msgId: string; index: number; checks?: Record<number, string>; send: (t: string) => void; disabled?: boolean }) {
  const run = useRunAction(send);
  switch (block.type) {
    case "text":
      return <Text text={block.text} />;
    case "products":
      return <Products block={block} run={(a) => void run(a)} />;
    case "cart":
      return <CartView cart={block.cart} run={(a) => void run(a)} />;
    case "size":
      return <SizeView block={block} />;
    case "profile_form":
      return <ProfileForm block={block} send={send} />;
    case "orders":
      return <Orders block={block} run={(a) => void run(a)} send={send} />;
    case "budget":
      return <BudgetView block={block} run={(a) => void run(a)} />;
    case "compare":
      return <Compare block={block} />;
    case "check":
      return <CheckBlock block={block} msgId={msgId} index={index} checkId={checks?.[index]} />;
    case "actions":
      return <Actions items={block.items} run={run} />;
    case "checkout":
      return <CheckoutBlock block={block} msgId={msgId} index={index} state={checks?.[index]} run={(a) => void run(a)} />;
    case "do":
      return <DoBlock block={block} msgId={msgId} index={index} state={checks?.[index]} run={run} />;
    case "suggest":
      return (
        <div className="flex flex-wrap gap-1.5">
          {block.items.map((s) => (
            <button key={s} type="button" disabled={disabled} onClick={() => send(s)} className="min-h-10 rounded-full border border-[#c9daf0] bg-white px-3 text-sm font-semibold text-[#1c4d8d] transition-colors hover:border-[#1c4d8d] hover:bg-[#eaf2fc] disabled:opacity-50">
              {s}
            </button>
          ))}
        </div>
      );
  }
}

function Actions({ items, run }: { items: Extract<Block, { type: "actions" }>["items"]; run: (a: ClientAction) => Promise<void> }) {
  const [busy, setBusy] = useState<number | undefined>();
  const [done, setDone] = useState<Set<number>>(new Set());
  return (
    <div className="flex flex-wrap gap-2">
      {items.map((it, i) => {
        const once = it.action.kind === "cancel_order" || it.action.kind === "cancel_return" || it.action.kind === "confirm_received" || it.action.kind === "edit_cart" || it.action.kind === "set_budget" || it.action.kind === "set_warn" || it.action.kind === "set_cat_budget" || it.action.kind === "clear_budget" || it.action.kind === "save_profile";
        return (
          <button
            key={i}
            type="button"
            disabled={busy !== undefined || (once && done.has(i))}
            onClick={async () => {
              setBusy(i);
              try {
                await run(it.action);
                setDone((d) => new Set(d).add(i));
              } finally {
                setBusy(undefined);
              }
            }}
            className={`inline-flex min-h-11 items-center gap-1.5 rounded-xl px-4 text-base font-bold transition-colors disabled:opacity-60 ${btnTone[it.tone ?? "quiet"]}`}
          >
            {once && done.has(i) && <IconCheck className="size-4" />}
            {it.label}
          </button>
        );
      })}
    </div>
  );
}

export { IconStar };
