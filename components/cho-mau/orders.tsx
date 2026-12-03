"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { cancelReturn, ddmm, fetchOrders, hhmm, type OrderView, type ReturnView } from "@/lib/ui/cho-mau";
import { vnd } from "@/lib/ui/check-state";
import { IconArrowRight, IconCheck, IconCheckCircle, IconLogo, IconRefresh } from "../icons";
import { ChoMauFrame } from "./frame";
import { ProductImg } from "./product-img";

// Chợ Mẫu – giao diện sàn thương mại điện tử MÔ PHỎNG (bên thứ ba) để thử TuTin làm thay người mua.
// Cố ý dùng nhận diện riêng (xanh ngọc, viền mảnh) để khác TuTin, và luôn ghi rõ "sàn mô phỏng".

const TEAL = "#0b5f56";

function useOrders() {
  const [orders, setOrders] = useState<OrderView[] | undefined>();
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    setBusy(true);
    setError(undefined);
    try {
      setOrders(await fetchOrders());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không tải được đơn");
    } finally {
      setBusy(false);
    }
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);
  return { orders, error, busy, load, setOrders };
}

const statusChip = (o: OrderView) => {
  if (o.return && o.return.status !== "da_huy") return { text: `Trả hàng: ${o.return.status === "dong_y" ? "shop đã đồng ý" : o.return.status === "dang_xem" ? "shop đang xem" : "đã gửi"}`, cls: "bg-[#e6f4f1] text-[#0b5f56]" };
  if (!o.returnable) return { text: "Hết hạn trả hàng", cls: "bg-[#eef1f0] text-[#55625f]" };
  return { text: `Trả hàng đến ${ddmm(o.return_until)}`, cls: "bg-[#fff4e0] text-[#8a5300]" };
};

function OrderRow({ o }: { o: OrderView }) {
  const chip = statusChip(o);
  return (
    <li>
      <Link href={`/cho-mau/don/${o.id}`} className="flex gap-3 rounded-xl border border-[#e1e8e6] bg-white p-3 transition-colors hover:border-[#0f766e]">
        <ProductImg path={o.image} alt="" size={200} className="size-20 shrink-0 rounded-lg border border-[#eef2f1]" />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-sm font-semibold text-[#55625f]">
            {o.shop} · {o.code}
          </span>
          <span className="line-clamp-2 text-base font-bold leading-snug">{o.product}</span>
          {o.variant.length > 0 && <span className="text-sm text-[#55625f]">{o.variant.map(([k, v]) => `${k}: ${v}`).join(" · ")}</span>}
          <span className="mt-1 flex flex-wrap items-center gap-2">
            <span className="text-base font-extrabold">{vnd(o.price_vnd)}</span>
            <span className={`rounded-full px-2.5 py-0.5 text-sm font-bold ${chip.cls}`}>{chip.text}</span>
          </span>
        </span>
      </Link>
    </li>
  );
}

export function ChoMauOrders() {
  const { orders, error } = useOrders();
  const own = orders?.filter((o) => !o.sample) ?? [];
  const samples = orders?.filter((o) => o.sample) ?? [];
  return (
    <ChoMauFrame wide={false}>
      <h1 className="text-2xl font-extrabold tracking-[-0.02em]">Đơn mua của bạn</h1>
      {error && <p className="rounded-xl bg-[#fde8e8] px-4 py-3 text-base text-[#a8232a]">{error}</p>}
      {!orders && !error && <p className="text-base text-[#55625f]">Đang tải đơn…</p>}
      {orders && (
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-extrabold">Đơn bạn đã đặt</h2>
          {own.length === 0 ? (
            <div className="flex flex-col items-start gap-2 rounded-xl border border-dashed border-[#c9d6d2] bg-white p-4">
              <p className="text-base">Bạn chưa đặt đơn nào. Chọn một món bất kỳ, đặt hàng (không trừ tiền) rồi thử nhờ TuTin đổi trả.</p>
              <Link href="/cho-mau" className="inline-flex min-h-11 items-center gap-2 font-bold text-[#0f766e] underline underline-offset-4">
                Dạo Chợ Mẫu <IconArrowRight className="size-4" />
              </Link>
            </div>
          ) : (
            <ul className="flex flex-col gap-3">
              {own.map((o) => (
                <OrderRow key={o.id} o={o} />
              ))}
            </ul>
          )}
        </section>
      )}
      {samples.length > 0 && (
        <section className="flex flex-col gap-3">
          <div>
            <h2 className="text-lg font-extrabold">Đơn mẫu để thử nhanh</h2>
            <p className="text-base text-[#55625f]">Có sẵn, đã giao vài ngày trước: chọn một đơn rồi nhờ TuTin xử lý trả hàng.</p>
          </div>
          <ul className="flex flex-col gap-3">
            {samples.map((o) => (
              <OrderRow key={o.id} o={o} />
            ))}
          </ul>
        </section>
      )}
    </ChoMauFrame>
  );
}

function ReturnBox({ r, onCancelled }: { r: ReturnView; onCancelled: (r: ReturnView) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const cancel = async () => {
    setBusy(true);
    setError(undefined);
    try {
      onCancelled(await cancelReturn(r.id));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Chưa hủy được");
    } finally {
      setBusy(false);
    }
  };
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
        <button type="button" onClick={cancel} disabled={busy} className="min-h-12 self-start rounded-lg border border-[#c9d6d2] px-4 text-base font-bold text-[#55625f] hover:bg-[#f4f7f6]">
          {busy ? "Đang hủy…" : "Hủy yêu cầu"}
        </button>
      )}
    </section>
  );
}

export function ChoMauOrderDetail({ id }: { id: string }) {
  const { orders, error, busy, load, setOrders } = useOrders();
  const isNew = useSearchParams().get("moi") === "1";
  const o = orders?.find((x) => x.id === id);
  const openReturn = o?.return && o.return.status !== "da_huy" ? o.return : undefined;

  return (
    <ChoMauFrame wide={false} back={{ href: "/cho-mau/don", label: "Đơn mua" }}>
      {error && <p className="rounded-xl bg-[#fde8e8] px-4 py-3 text-base text-[#a8232a]">{error}</p>}
      {!orders && !error && <p className="text-base text-[#55625f]">Đang tải đơn…</p>}
      {orders && !o && <p className="text-base">Không tìm thấy đơn này.</p>}
      {o && (
        <>
          {isNew && (
            <p className="flex items-start gap-2 rounded-xl border border-[#9fd4c9] bg-[#e6f6f2] px-4 py-3 text-base text-[#0b5f56]">
              <IconCheckCircle className="mt-0.5 size-5 shrink-0" />
              <span>
                <b>Đặt hàng thành công.</b> Sàn mô phỏng đã giao ngay để bạn thử: nếu hàng &quot;có vấn đề&quot;, bấm Nhờ TuTin xử lý trả hàng bên dưới.
              </span>
            </p>
          )}
          <section className="flex gap-4 rounded-xl border border-[#e1e8e6] bg-white p-4">
            <ProductImg path={o.image} alt={o.product} size={400} className="size-24 shrink-0 rounded-lg border border-[#eef2f1]" />
            <div className="flex min-w-0 flex-col gap-1">
              <p className="text-sm font-semibold text-[#55625f]">
                {o.shop} · Đơn {o.code}
              </p>
              <h1 className="text-lg font-extrabold leading-snug tracking-[-0.01em]">{o.product}</h1>
              {o.variant.length > 0 && <p className="text-base text-[#55625f]">Phân loại: {o.variant.map(([k, v]) => `${k} ${v}`).join(", ")}</p>}
              <p className="text-lg font-extrabold">{vnd(o.price_vnd)}</p>
              <Link href={`/cho-mau/sp/${o.product_id}`} className="self-start text-sm font-bold text-[#0f766e] underline underline-offset-4">
                Xem sản phẩm
              </Link>
            </div>
          </section>

          <section className="rounded-xl border border-[#e1e8e6] bg-white p-4">
            <dl className="grid grid-cols-[150px_1fr] gap-y-2 text-base">
              <dt className="font-semibold text-[#55625f]">Đặt hàng</dt>
              <dd className="font-semibold">{ddmm(o.ordered_at)}</dd>
              <dt className="font-semibold text-[#55625f]">Đã giao</dt>
              <dd className="font-semibold">
                {ddmm(o.delivered_at)}
                {!o.sample && <span className="ml-1 font-normal text-[#55625f]">(sàn mô phỏng giao ngay)</span>}
              </dd>
              <dt className="font-semibold text-[#55625f]">Trả hàng</dt>
              <dd className="font-semibold">
                trong {o.return_days} ngày, đến {ddmm(o.return_until)}
                {!o.returnable && <span className="ml-1 text-[#a8232a]">(đã hết hạn)</span>}
              </dd>
              {o.includes && (
                <>
                  <dt className="font-semibold text-[#55625f]">Trong hộp</dt>
                  <dd>{o.includes.join(", ")}</dd>
                </>
              )}
            </dl>
          </section>

          {o.return && <ReturnBox r={o.return} onCancelled={(r) => setOrders((list) => list?.map((x) => (x.id === o.id ? { ...x, return: r } : x)))} />}

          {o.return && (
            <button type="button" onClick={() => void load()} disabled={busy} className="inline-flex min-h-12 items-center gap-2 self-start rounded-lg px-2 text-base font-bold" style={{ color: TEAL }}>
              <IconRefresh className="size-5" /> {busy ? "Đang cập nhật…" : "Cập nhật trạng thái"}
            </button>
          )}

          {!openReturn && o.returnable && (
            <section className="flex flex-col gap-3 rounded-xl border-2 border-[#bcd3ee] bg-[#f3f8fd] p-4">
              <p className="text-lg font-extrabold text-[#0f2854]">Hàng có vấn đề?</p>
              <p className="text-base leading-relaxed text-[#2b3f61]">TuTin đọc đơn này, đối chiếu với hàng bạn nhận, tính hạn và soạn sẵn yêu cầu trả hàng. Bạn chỉ cần kể nhận được gì, rồi bấm gửi.</p>
              <Link
                href={`/?doi_tra=${o.id}`}
                className="inline-flex min-h-13 items-center justify-center gap-2 rounded-full bg-[#1c4d8d] px-6 text-lg font-bold text-white transition-colors hover:bg-[#0f2854]"
              >
                <IconLogo className="size-5 [--logo-check:#1c4d8d]" /> Nhờ TuTin xử lý trả hàng <IconArrowRight className="size-5" />
              </Link>
            </section>
          )}
          {!openReturn && !o.returnable && <p className="rounded-xl bg-[#eef1f0] px-4 py-3 text-base text-[#55625f]">Đơn đã quá hạn trả hàng. Bạn vẫn có thể nhắn shop để xin hỗ trợ.</p>}
        </>
      )}
    </ChoMauFrame>
  );
}
