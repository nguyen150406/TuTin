import type { Metadata } from "next";
import { Suspense } from "react";
import { momoConfig, redirectOutcome } from "@/lib/ban-hang/momo";

export const metadata: Metadata = { title: "Kết quả thanh toán MoMo", robots: { index: false } };

// Trang khách được MoMo đưa về sau khi trả tiền (redirectUrl). Chỉ để hiển thị: đơn chỉ được ghi khi MoMo xác nhận với
// máy chủ (thông báo có chữ ký hoặc hỏi lại MoMo), không dựa vào tham số trên địa chỉ trang này. Chữ "thành công" và số tiền
// chỉ hiện khi chữ ký MoMo trên địa chỉ đúng – để không ai dùng trang trên tên miền TuTin làm biên nhận giả.
async function Result({ searchParams }: { searchParams: PageProps<"/ban-hang/momo-xong">["searchParams"] }) {
  const r = redirectOutcome(await searchParams, momoConfig());
  const ok = r.state === "thanh_cong";
  const tone = ok ? "bg-trust-soft text-trust-dark" : r.state === "that_bai" ? "bg-warn-soft text-warn" : "bg-info-soft text-info";
  return (
    <main className="tm mx-auto flex w-full max-w-md flex-1 items-center px-4 py-12">
      <section className="card w-full p-6 text-center">
        <span className={`mx-auto mb-4 grid h-16 w-16 place-items-center rounded-3xl text-3xl ${tone}`} aria-hidden>
          {ok ? "✓" : r.state === "that_bai" ? "!" : "…"}
        </span>
        <h1 className="text-xl font-extrabold">{r.title}</h1>
        <p className="mt-2 text-ink-soft">{r.message}</p>
        {r.orderId && <p className="mt-3 font-mono text-xs text-ink-mute">Mã đơn: {r.orderId}</p>}
        <p className="mt-4 text-xs text-ink-mute">Bạn có thể đóng trang này.</p>
      </section>
    </main>
  );
}

export default function MomoDonePage({ searchParams }: PageProps<"/ban-hang/momo-xong">) {
  return (
    <Suspense>
      <Result searchParams={searchParams} />
    </Suspense>
  );
}
