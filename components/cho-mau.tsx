"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { cancelReturn, ddmm, fetchOrders, hhmm, type OrderView, type ReturnView } from "@/lib/ui/cho-mau";
import { vnd } from "@/lib/ui/check-state";
import { IconArrowRight, IconBasket, IconCheck, IconChevron, IconLogo, IconRefresh } from "./icons";
import { ILLO_BY_KIND } from "./illos";

// Chợ Mẫu – giao diện sàn thương mại điện tử MÔ PHỎNG (bên thứ ba) để thử TuTin làm thay người mua.
// Cố ý dùng nhận diện riêng (xanh ngọc, viền mảnh) để khác TuTin, và luôn ghi rõ "sàn mô phỏng".

const TEAL = "#0b5f56";

function Frame({ children, back }: { children: React.ReactNode; back?: boolean }) {
  return (
    <div className="min-h-dvh bg-[#f4f7f6] text-[#16302c]">
      <header className="bg-[#0f766e] text-white">
        <div className="mx-auto flex max-w-2xl items-center gap-3 px-4 py-3">
          {back ? (
            <Link href="/cho-mau" className="flex min-h-12 items-center gap-1 rounded-lg pr-2 text-base font-bold" aria-label="Về danh sách đơn">
              <IconChevron className="size-5 rotate-90" /> Đơn mua
            </Link>
          ) : (
            <span className="flex items-center gap-2 text-xl font-extrabold tracking-[-0.02em]">
              <span className="flex size-9 items-center justify-center rounded-lg bg-white text-[#0f766e]">
                <IconBasket className="size-5" />
              </span>
              Chợ Mẫu
            </span>
          )}
          <span className="ml-auto rounded-full bg-white/15 px-3 py-1 text-sm font-bold">Sàn mô phỏng</span>
        </div>
      </header>
      <p className="border-b border-[#e3d9a8] bg-[#fdf8e1] px-4 py-2 text-center text-sm font-semibold text-[#6b5a10]">
        Sàn thương mại điện tử mô phỏng để thử TuTin: không có hàng thật, không thanh toán thật.
      </p>
      <main className="mx-auto flex max-w-2xl flex-col gap-4 px-4 py-5">{children}</main>
      <footer className="mx-auto max-w-2xl px-4 pb-10 text-center">
        <Link href="/" className="inline-flex min-h-12 items-center gap-2 text-base font-bold text-[#0f766e] underline underline-offset-4">
          <IconLogo className="size-5" /> Mở TuTin
        </Link>
      </footer>
    </div>
  );
}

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

export function ChoMauOrders() {
  const { orders, error } = useOrders();
  return (
    <Frame>
      <h1 className="text-2xl font-extrabold tracking-[-0.02em]">Đơn mua của bạn</h1>
      {error && <p className="rounded-xl bg-[#fde8e8] px-4 py-3 text-base text-[#a8232a]">{error}</p>}
      {!orders && !error && <p className="text-base text-[#55625f]">Đang tải đơn…</p>}
      <ul className="flex flex-col gap-3">
        {orders?.map((o) => {
          const Illo = ILLO_BY_KIND[o.illo];
          const chip = statusChip(o);
          return (
            <li key={o.id}>
              <Link href={`/cho-mau/don/${o.id}`} className="flex gap-3 rounded-xl border border-[#d9e3e0] bg-white p-3 transition-colors hover:border-[#0f766e]">
                <span className="flex size-20 shrink-0 items-center justify-center rounded-lg bg-[#f4f7f6] p-2">
                  <Illo className="size-full" />
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-sm font-semibold text-[#55625f]">
                    {o.shop} · {o.code}
                  </span>
                  <span className="text-base font-bold leading-snug">{o.product}</span>
                  <span className="text-sm text-[#55625f]">{o.variant.map(([k, v]) => `${k}: ${v}`).join(" · ")}</span>
                  <span className="mt-1 flex flex-wrap items-center gap-2">
                    <span className="text-base font-extrabold">{vnd(o.price_vnd)}</span>
                    <span className={`rounded-full px-2.5 py-0.5 text-sm font-bold ${chip.cls}`}>{chip.text}</span>
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </Frame>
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
    <section className="flex flex-col gap-3 rounded-xl border border-[#d9e3e0] bg-white p-4">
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
  const o = orders?.find((x) => x.id === id);
  const Illo = o ? ILLO_BY_KIND[o.illo] : undefined;
  const openReturn = o?.return && o.return.status !== "da_huy" ? o.return : undefined;

  return (
    <Frame back>
      {error && <p className="rounded-xl bg-[#fde8e8] px-4 py-3 text-base text-[#a8232a]">{error}</p>}
      {!orders && !error && <p className="text-base text-[#55625f]">Đang tải đơn…</p>}
      {orders && !o && <p className="text-base">Không tìm thấy đơn này.</p>}
      {o && Illo && (
        <>
          <section className="flex gap-4 rounded-xl border border-[#d9e3e0] bg-white p-4">
            <span className="flex size-24 shrink-0 items-center justify-center rounded-lg bg-[#f4f7f6] p-2">
              <Illo className="size-full" />
            </span>
            <div className="flex min-w-0 flex-col gap-1">
              <p className="text-sm font-semibold text-[#55625f]">
                {o.shop} · Đơn {o.code}
              </p>
              <h1 className="text-xl font-extrabold leading-snug tracking-[-0.01em]">{o.product}</h1>
              <p className="text-base text-[#55625f]">Phân loại: {o.variant.map(([k, v]) => `${k} ${v}`).join(", ")}</p>
              <p className="text-lg font-extrabold">{vnd(o.price_vnd)}</p>
            </div>
          </section>

          <section className="rounded-xl border border-[#d9e3e0] bg-white p-4">
            <dl className="grid grid-cols-[150px_1fr] gap-y-2 text-base">
              <dt className="font-semibold text-[#55625f]">Đã giao</dt>
              <dd className="font-semibold">{ddmm(o.delivered_at)}</dd>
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
    </Frame>
  );
}
