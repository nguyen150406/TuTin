"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { REASONS, RESOLUTIONS, type Reason, type Resolution } from "@/lib/cho-mau/labels";
import { PAYMENTS, SHIPPING } from "@/lib/cho-mau/pricing";
import { askTuTin, usePageContext } from "@/lib/ui/assistant-bus";
import { setBuyNow } from "@/lib/ui/cart";
import { cancelOrder, cancelReturn, confirmReceived, ddmm, hhmm, submitReturn, type OrderView, type ReturnView } from "@/lib/ui/cho-mau";
import { vnd } from "@/lib/ui/check-state";
import { ordersChanged, useOrders } from "@/lib/ui/orders";
import { IconArrowRight, IconBox, IconCheck, IconLogo, IconTruck } from "../icons";
import { ChoMauFrame } from "./frame";
import { ProductImg } from "./product-img";

// Đơn mua trên Chợ Mẫu (sàn mô phỏng): danh sách theo trạng thái (tự cập nhật), chi tiết đơn với dòng thời gian,
// hủy đơn, xác nhận đã nhận, mua lại, trả hàng (tự gửi hoặc nhờ TuTin soạn).

const CANCEL_REASONS = ["Muốn đổi phân loại / số lượng", "Đổi ý, không muốn mua nữa", "Tìm được chỗ khác rẻ hơn", "Đặt nhầm", "Lý do khác"];

type Tab = "all" | "cho" | "giao" | "xong" | "tra" | "huy";
const TABS: [Tab, string, (o: OrderView) => boolean][] = [
  ["all", "Tất cả", () => true],
  ["cho", "Chờ xác nhận", (o) => o.status === "cho_xac_nhan"],
  ["giao", "Đang giao", (o) => o.status === "da_xac_nhan" || o.status === "dang_giao"],
  ["xong", "Đã giao", (o) => o.status === "da_giao"],
  ["tra", "Trả hàng", (o) => Boolean(o.return && o.return.status !== "da_huy")],
  ["huy", "Đã hủy", (o) => o.status === "da_huy"],
];

/** Báo "Đặt hàng thành công" một lần sau khi thanh toán (trang thanh toán ghi mã đơn vào sessionStorage). */
function JustOrdered() {
  const [codes, setCodes] = useState<string | undefined>();
  useEffect(() => {
    const v = sessionStorage.getItem("chomau:just-ordered");
    if (!v) return;
    sessionStorage.removeItem("chomau:just-ordered");
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCodes(v);
  }, []);
  if (!codes) return null;
  return (
    <p role="status" className="flex items-center gap-2 rounded-xl bg-[#e6f4f1] px-4 py-3 text-base font-bold text-[#0b5f56]">
      <IconCheck className="size-5 shrink-0" /> Đặt hàng thành công: {codes}. Sàn mô phỏng sẽ xác nhận và giao trong ít phút.
    </p>
  );
}

export const statusTone = (o: OrderView) =>
  o.status === "da_huy"
    ? "bg-[#eef1f0] text-[#55625f]"
    : o.status === "da_giao"
      ? "bg-[#e6f4f1] text-[#0b5f56]"
      : o.status === "cho_xac_nhan"
        ? "bg-[#fff4e0] text-[#8a5300]"
        : "bg-[#e7f0fa] text-[#1c4d8d]";

function chipOf(o: OrderView): { text: string; cls: string } {
  if (o.return && o.return.status !== "da_huy") return { text: `Trả hàng: ${o.return.status === "dong_y" ? "shop đã đồng ý" : o.return.status === "dang_xem" ? "shop đang xem" : "đã gửi"}`, cls: "bg-[#e7f0fa] text-[#1c4d8d]" };
  if (o.status !== "da_giao") return { text: o.status === "da_huy" ? "Đã hủy" : o.status_label, cls: statusTone(o) };
  if (!o.returnable) return { text: "Đã giao · hết hạn trả hàng", cls: "bg-[#eef1f0] text-[#55625f]" };
  return { text: `Đã giao · trả hàng đến ${ddmm(o.return_until)}`, cls: "bg-[#e6f4f1] text-[#0b5f56]" };
}

function OrderRow({ o }: { o: OrderView }) {
  const chip = chipOf(o);
  return (
    <li>
      <Link href={`/don/${o.id}`} className="flex gap-3 rounded-xl border border-[#e1e8e6] bg-white p-3 transition-colors hover:border-[#0f766e]">
        <ProductImg path={o.image} alt="" size={200} className="size-20 shrink-0 rounded-lg border border-[#eef2f1]" />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-sm font-semibold text-[#55625f]">
            {o.shop} · {o.code}
            {o.sample && <span className="ml-1.5 whitespace-nowrap rounded bg-[#eef1f0] px-1.5 py-0.5 text-xs font-bold">Đơn mẫu</span>}
          </span>
          <span className="line-clamp-2 text-base font-bold leading-snug">{o.product}</span>
          {o.variant.length > 0 && <span className="text-sm text-[#55625f]">{o.variant.map(([k, v]) => `${k}: ${v}`).join(" · ")}</span>}
          <span className="mt-1 flex flex-wrap items-center gap-2">
            <span className="text-base font-extrabold">{vnd(o.total_vnd)}</span>
            {o.quantity > 1 && <span className="text-sm text-[#55625f]">({o.quantity} cái)</span>}
            <span className={`rounded-full px-2.5 py-0.5 text-sm font-bold ${chip.cls}`}>{chip.text}</span>
          </span>
        </span>
      </Link>
    </li>
  );
}

export function ChoMauOrders() {
  usePageContext({ page: "orders" });
  const { orders, error } = useOrders({ live: true });
  const [tab, setTab] = useState<Tab>("all");
  const list = orders?.filter(TABS.find(([k]) => k === tab)![2]) ?? [];
  return (
    <ChoMauFrame wide={false}>
      <JustOrdered />
      <h1 className="text-2xl font-extrabold tracking-[-0.02em]">Đơn mua của bạn</h1>
      <div role="tablist" aria-label="Lọc đơn theo trạng thái" className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
        {TABS.map(([k, label, f]) => {
          const n = orders?.filter(f).length ?? 0;
          return (
            <button key={k} role="tab" aria-selected={tab === k} type="button" onClick={() => setTab(k)} className={`min-h-11 shrink-0 rounded-full border px-4 text-base font-semibold ${tab === k ? "border-[#0f766e] bg-[#0f766e] text-white" : "border-[#d5dfdc] bg-white text-[#2d4642]"}`}>
              {label}
              {k !== "all" && n > 0 && <span className="ml-1.5 tabular-nums opacity-80">{n}</span>}
            </button>
          );
        })}
      </div>
      {error && <p className="rounded-xl bg-[#fde8e8] px-4 py-3 text-base text-[#a8232a]">{error}</p>}
      {!orders && !error && <p className="text-base text-[#55625f]">Đang tải đơn…</p>}
      {orders && list.length === 0 && (
        <div className="flex flex-col items-start gap-2 rounded-xl border border-dashed border-[#c9d6d2] bg-white p-4">
          <p className="text-base">{tab === "all" ? "Bạn chưa có đơn nào." : "Không có đơn nào ở mục này."}</p>
          <Link href="/" className="inline-flex min-h-11 items-center gap-2 font-bold text-[#0f766e] underline underline-offset-4">
            Dạo Chợ Mẫu <IconArrowRight className="size-4" />
          </Link>
        </div>
      )}
      {list.length > 0 && (
        <ul className="flex flex-col gap-3">
          {list.map((o) => (
            <OrderRow key={o.id} o={o} />
          ))}
        </ul>
      )}
      {orders?.some((o) => o.sample) && tab === "all" && <p className="text-sm text-[#55625f]">Đơn mẫu có sẵn (đã giao vài ngày trước) để thử nhanh việc nhờ TuTin đổi trả.</p>}
    </ChoMauFrame>
  );
}

function Timeline({ o }: { o: OrderView }) {
  const all = o.status === "da_huy" ? o.steps : [...o.steps, ...(["da_xac_nhan", "dang_giao", "da_giao"] as const).filter((c) => !o.steps.some((s) => s.code === c)).map((c) => ({ code: c, label: { da_xac_nhan: "Shop xác nhận", dang_giao: "Giao cho đơn vị vận chuyển", da_giao: "Giao hàng thành công" }[c], at: "" }))];
  return (
    <ol className="flex flex-col">
      {all.map((s, i) => {
        const done = Boolean(s.at);
        return (
          <li key={`${s.code}-${i}`} className="relative flex gap-3 pb-3.5 last:pb-0">
            {i < all.length - 1 && <span aria-hidden className={`absolute left-[11px] top-6 h-[calc(100%-1rem)] w-0.5 ${done && all[i + 1]?.at ? "bg-[#0f766e]" : "bg-[#dbe3e1]"}`} />}
            <span className={`flex size-6 shrink-0 items-center justify-center rounded-full ${s.code === "da_huy" ? "bg-[#7b8986] text-white" : done ? "bg-[#0f766e] text-white" : "border-2 border-[#dbe3e1] bg-white"}`}>{done && <IconCheck className="size-3.5" />}</span>
            <span className="flex flex-col">
              <span className={`text-base leading-snug ${done ? (i === o.steps.length - 1 ? "font-bold" : "text-[#2d4642]") : "text-[#7b8986]"}`}>{s.label}</span>
              {done && <span className="text-sm text-[#55625f]">{ddmm(s.at)} lúc {hhmm(s.at)}</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function ReturnBox({ r, onChanged }: { r: ReturnView; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  return (
    <section className="flex flex-col gap-3 rounded-xl border border-[#e1e8e6] bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-extrabold">Yêu cầu trả hàng {r.code}</h2>
        {r.by_tutin && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#e7f0fa] px-2.5 py-1 text-sm font-bold text-[#1c4d8d]">
            <IconLogo className="size-4" /> Gửi qua TuTin
          </span>
        )}
      </div>
      <ol className="flex flex-col">
        {r.steps.map((s, i) => (
          <li key={s.code} className="relative flex gap-3 pb-3 last:pb-0">
            {i < r.steps.length - 1 && <span aria-hidden className="absolute left-[11px] top-6 h-[calc(100%-1rem)] w-0.5 bg-[#0f766e]" />}
            <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-[#0f766e] text-white">
              <IconCheck className="size-3.5" />
            </span>
            <span className="flex flex-col">
              <span className={`text-base leading-snug ${i === r.steps.length - 1 ? "font-bold" : "text-[#55625f]"}`}>{s.label}</span>
              <span className="text-sm text-[#55625f]">lúc {hhmm(s.at)}</span>
            </span>
          </li>
        ))}
        {r.status === "da_huy" && <li className="pl-9 text-base font-bold text-[#55625f]">Đã hủy yêu cầu</li>}
      </ol>
      <dl className="grid grid-cols-1 gap-2 border-t border-[#e6ecea] pt-3 text-base sm:grid-cols-[130px_1fr]">
        <dt className="font-semibold text-[#55625f]">Lý do</dt>
        <dd className="font-semibold">{r.reason_label}</dd>
        <dt className="font-semibold text-[#55625f]">Hướng xử lý</dt>
        <dd className="font-semibold">{r.resolution_label}</dd>
        <dt className="font-semibold text-[#55625f]">Mô tả</dt>
        <dd className="whitespace-pre-wrap leading-relaxed">{r.description}</dd>
        {r.evidence.length > 0 && (
          <>
            <dt className="font-semibold text-[#55625f]">Bằng chứng</dt>
            <dd>{r.evidence.join("; ")}</dd>
          </>
        )}
      </dl>
      {error && <p className="text-base text-[#a8232a]">{error}</p>}
      {(r.status === "da_gui" || r.status === "dang_xem") && (
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setError(undefined);
            try {
              await cancelReturn(r.id);
              onChanged();
            } catch (e) {
              setError(e instanceof Error ? e.message : "Chưa hủy được");
            } finally {
              setBusy(false);
            }
          }}
          className="min-h-12 self-start rounded-lg border border-[#c9d6d2] px-4 text-base font-bold text-[#55625f] hover:bg-[#f4f7f6]"
        >
          {busy ? "Đang hủy…" : "Hủy yêu cầu"}
        </button>
      )}
    </section>
  );
}

function ManualReturn({ o, onDone }: { o: OrderView; onDone: () => void }) {
  const [reason, setReason] = useState<Reason>("giao_sai");
  const [resolution, setResolution] = useState<Resolution>("hoan_tien");
  const [desc, setDesc] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={async (e) => {
        e.preventDefault();
        if (desc.trim().length < 10) return setError("Mô tả ít nhất 10 ký tự để shop hiểu vấn đề");
        setBusy(true);
        setError(undefined);
        try {
          await submitReturn({ order_id: o.id, reason, resolution, description: desc.trim(), evidence: [] });
          onDone();
        } catch (er) {
          setError(er instanceof Error ? er.message : "Chưa gửi được");
        } finally {
          setBusy(false);
        }
      }}
    >
      <label className="flex flex-col gap-1 text-sm font-bold">
        Lý do
        <select value={reason} onChange={(e) => setReason(e.target.value as Reason)} className="min-h-11 rounded-lg border border-[#dbe3e1] bg-white px-2 text-base font-normal">
          {Object.entries(REASONS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </label>
      <fieldset className="flex flex-wrap gap-2">
        <legend className="mb-1 text-sm font-bold">Bạn muốn</legend>
        {Object.entries(RESOLUTIONS).map(([k, v]) => (
          <button key={k} type="button" aria-pressed={resolution === k} onClick={() => setResolution(k as Resolution)} className={`min-h-11 rounded-lg border-2 px-3 text-base ${resolution === k ? "border-[#0f766e] bg-[#eef8f6] font-bold text-[#0b5f56]" : "border-[#dbe3e1]"}`}>
            {v}
          </button>
        ))}
      </fieldset>
      <label className="flex flex-col gap-1 text-sm font-bold">
        Mô tả vấn đề
        <textarea value={desc} onChange={(e) => setDesc(e.target.value)} rows={3} maxLength={1500} placeholder="Ví dụ: đặt màu đen nhưng nhận màu xanh, có video mở hộp" className="rounded-lg border border-[#dbe3e1] p-3 text-base font-normal" />
      </label>
      {error && <p className="text-sm font-semibold text-[#a8232a]">{error}</p>}
      <button type="submit" disabled={busy} className="min-h-12 self-start rounded-xl bg-[#0f766e] px-5 text-base font-bold text-white hover:bg-[#0b5f56] disabled:opacity-60">
        {busy ? "Đang gửi…" : "Gửi yêu cầu"}
      </button>
    </form>
  );
}

export function ChoMauOrderDetail({ id }: { id: string }) {
  usePageContext({ page: "order", order_id: id });
  const router = useRouter();
  const { orders, error, reload } = useOrders({ live: true });
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState(CANCEL_REASONS[1]);
  const [manual, setManual] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | undefined>();
  const o = orders?.find((x) => x.id === id);
  const openReturn = o?.return && o.return.status !== "da_huy" ? o.return : undefined;
  const doit = async (f: () => Promise<unknown>) => {
    setBusy(true);
    setMsg(undefined);
    try {
      await f();
      ordersChanged();
      await reload();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Có lỗi, bạn thử lại nhé");
    } finally {
      setBusy(false);
    }
  };

  return (
    <ChoMauFrame wide={false} back={{ href: "/don", label: "Đơn mua" }}>
      <JustOrdered />
      {error && <p className="rounded-xl bg-[#fde8e8] px-4 py-3 text-base text-[#a8232a]">{error}</p>}
      {!orders && !error && <p className="text-base text-[#55625f]">Đang tải đơn…</p>}
      {orders && !o && (
        <div className="flex flex-col items-start gap-2 rounded-xl border border-dashed border-[#c9d6d2] bg-white p-4">
          <p className="text-base">Không tìm thấy đơn này trên máy của bạn.</p>
          <Link href="/don" className="font-bold text-[#0f766e] underline underline-offset-4">
            Xem các đơn của bạn
          </Link>
        </div>
      )}
      {o && (
        <>
          <section className={`flex items-center gap-3 rounded-xl p-4 ${statusTone(o)}`}>
            {o.status === "da_giao" ? <IconBox className="size-7 shrink-0" /> : <IconTruck className="size-7 shrink-0" />}
            <div className="flex flex-col">
              <p className="text-lg font-extrabold">{o.status === "da_huy" ? "Đơn đã hủy" : o.status_label}</p>
              <p className="text-sm">
                {o.status === "da_giao"
                  ? o.returnable
                    ? `Giao ngày ${ddmm(o.delivered_at)} · trả hàng được tới hết ${ddmm(o.return_until)}`
                    : `Giao ngày ${ddmm(o.delivered_at)} · đã hết hạn trả hàng`
                  : o.status === "da_huy"
                    ? (o.cancel_reason ?? "")
                    : `Dự kiến giao ${ddmm(o.delivered_at)} · sàn mô phỏng: chỉ vài chục giây`}
              </p>
            </div>
          </section>

          <section className="flex gap-4 rounded-xl border border-[#e1e8e6] bg-white p-4">
            <ProductImg path={o.image} alt={o.product} size={400} className="size-24 shrink-0 rounded-lg border border-[#eef2f1]" />
            <div className="flex min-w-0 flex-col gap-1">
              <p className="text-sm font-semibold text-[#55625f]">
                {o.shop} · Đơn {o.code}
              </p>
              <h1 className="text-lg font-extrabold leading-snug tracking-[-0.01em]">{o.product}</h1>
              {o.variant.length > 0 && <p className="text-base text-[#55625f]">Phân loại: {o.variant.map(([k, v]) => `${k} ${v}`).join(", ")}</p>}
              <p className="text-base">
                <b>{vnd(o.price_vnd)}</b> × {o.quantity}
              </p>
              <Link href={`/sp/${o.product_id}`} className="self-start text-sm font-bold text-[#0f766e] underline underline-offset-4">
                Xem sản phẩm
              </Link>
            </div>
          </section>

          <section className="grid gap-4 rounded-xl border border-[#e1e8e6] bg-white p-4 md:grid-cols-2">
            <div>
              <h2 className="mb-3 text-base font-extrabold">Trạng thái đơn</h2>
              <Timeline o={o} />
            </div>
            <dl className="grid grid-cols-[auto_1fr] content-start gap-x-4 gap-y-1.5 text-base">
              <dt className="text-[#55625f]">Tiền hàng</dt>
              <dd className="text-right">{vnd(o.subtotal_vnd)}</dd>
              <dt className="text-[#55625f]">Phí giao ({SHIPPING[o.shipping_method]?.label.toLowerCase()})</dt>
              <dd className="text-right">{o.shipping_vnd ? vnd(o.shipping_vnd) : "Miễn phí"}</dd>
              {o.voucher && o.discount_vnd === 0 && (
                <>
                  <dt className="text-[#55625f]">Mã đã dùng</dt>
                  <dd className="text-right text-[#0b5f56]">{o.voucher}</dd>
                </>
              )}
              {o.discount_vnd > 0 && (
                <>
                  <dt className="text-[#55625f]">Giảm giá {o.voucher ? `(${o.voucher})` : ""}</dt>
                  <dd className="text-right text-[#0b5f56]">−{vnd(o.discount_vnd)}</dd>
                </>
              )}
              <dt className="font-bold">Tổng</dt>
              <dd className="text-right text-lg font-extrabold">{vnd(o.total_vnd)}</dd>
              <dt className="text-[#55625f]">Thanh toán</dt>
              <dd className="text-right">{PAYMENTS[o.payment_method]?.label}</dd>
              <dt className="text-[#55625f]">Đặt lúc</dt>
              <dd className="text-right">
                {ddmm(o.created_at)} {hhmm(o.created_at)}
              </dd>
              {o.includes && (
                <>
                  <dt className="text-[#55625f]">Trong hộp</dt>
                  <dd className="text-right">{o.includes.join(", ")}</dd>
                </>
              )}
            </dl>
          </section>

          {msg && (
            <p role="alert" className="rounded-xl bg-[#fde8e8] px-4 py-3 text-base text-[#a8232a]">
              {msg}
            </p>
          )}

          <div className="flex flex-wrap gap-2">
            {o.can_cancel && !cancelling && (
              <button type="button" onClick={() => setCancelling(true)} className="min-h-12 rounded-xl border-2 border-[#d5dfdc] bg-white px-5 text-base font-bold text-[#a8232a]">
                Hủy đơn
              </button>
            )}
            {o.status === "da_giao" && !o.received && !o.sample && (
              <button type="button" disabled={busy} onClick={() => doit(() => confirmReceived(o.id))} className="min-h-12 rounded-xl bg-[#0f766e] px-5 text-base font-bold text-white">
                Đã nhận được hàng
              </button>
            )}
            {o.status !== "cho_xac_nhan" && o.status !== "da_xac_nhan" && (
              <button
                type="button"
                onClick={() => {
                  setBuyNow({ product_id: o.product_id, options: Object.fromEntries(o.variant), quantity: o.quantity });
                  router.push("/thanh-toan?mua_ngay=1");
                }}
                className="min-h-12 rounded-xl border-2 border-[#0f766e] bg-white px-5 text-base font-bold text-[#0b5f56]"
              >
                Mua lại
              </button>
            )}
          </div>

          {cancelling && (
            <section className="flex flex-col gap-3 rounded-xl border border-[#f2c9c9] bg-white p-4">
              <h2 className="text-base font-extrabold">Lý do hủy đơn</h2>
              <div className="flex flex-col gap-1.5">
                {CANCEL_REASONS.map((r) => (
                  <label key={r} className="flex min-h-11 items-center gap-2.5 text-base">
                    <input type="radio" name="cancel" checked={reason === r} onChange={() => setReason(r)} className="size-5 accent-[#0f766e]" />
                    {r}
                  </label>
                ))}
              </div>
              <div className="flex gap-2">
                <button type="button" disabled={busy} onClick={() => doit(() => cancelOrder(o.id, reason)).then(() => setCancelling(false))} className="min-h-12 rounded-xl bg-[#a8232a] px-5 text-base font-bold text-white disabled:opacity-60">
                  {busy ? "Đang hủy…" : "Xác nhận hủy"}
                </button>
                <button type="button" onClick={() => setCancelling(false)} className="min-h-12 rounded-xl px-4 text-base font-bold text-[#55625f]">
                  Không hủy
                </button>
              </div>
            </section>
          )}

          {o.return && <ReturnBox r={o.return} onChanged={() => void reload()} />}

          {!openReturn && o.returnable && (
            <section className="flex flex-col gap-3 rounded-xl border-2 border-[#bcd3ee] bg-[#f3f8fd] p-4">
              <p className="text-lg font-extrabold text-[#0f2854]">Hàng có vấn đề?</p>
              <p className="text-base leading-relaxed text-[#2b3f61]">Kể cho TuTin bạn nhận được gì: TuTin đối chiếu đơn, tính hạn, chọn đúng lý do và soạn sẵn yêu cầu trả hàng để bạn bấm gửi.</p>
              <button type="button" onClick={() => askTuTin(`Đơn ${o.code} có vấn đề, muốn trả hàng`)} className="inline-flex min-h-13 items-center justify-center gap-2 rounded-full bg-[#1c4d8d] px-6 text-lg font-bold text-white transition-colors hover:bg-[#0f2854]">
                <IconLogo className="size-5 [--logo-check:#1c4d8d]" /> Nhờ TuTin xử lý trả hàng
              </button>
              {!manual ? (
                <button type="button" onClick={() => setManual(true)} className="self-center text-base font-semibold text-[#2b3f61] underline underline-offset-4">
                  Hoặc tự điền yêu cầu
                </button>
              ) : (
                <div className="rounded-xl bg-white p-3">
                  <ManualReturn o={o} onDone={() => void reload()} />
                </div>
              )}
            </section>
          )}
          {!openReturn && o.status === "da_giao" && !o.returnable && <p className="rounded-xl bg-[#eef1f0] px-4 py-3 text-base text-[#55625f]">Đơn đã quá hạn trả hàng. Bạn vẫn có thể nhắn shop để xin hỗ trợ.</p>}
        </>
      )}
    </ChoMauFrame>
  );
}
