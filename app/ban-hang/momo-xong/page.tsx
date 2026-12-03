import type { Metadata } from "next";
import { Suspense } from "react";

export const metadata: Metadata = { title: "Kết quả thanh toán MoMo", robots: { index: false } };

// Trang khách được MoMo đưa về sau khi trả tiền (redirectUrl). Chỉ để hiển thị: đơn chỉ được ghi khi MoMo xác nhận với
// máy chủ (thông báo có chữ ký hoặc hỏi lại MoMo), không dựa vào tham số trên địa chỉ trang này.
async function Result({ searchParams }: { searchParams: PageProps<"/ban-hang/momo-xong">["searchParams"] }) {
  const q = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const ok = one(q.resultCode) === "0";
  const amount = Number(one(q.amount));
  const orderId = one(q.orderId).replace(/[^\w.-]/g, "").slice(0, 40);
  return (
    <main className="tm mx-auto flex w-full max-w-md flex-1 items-center px-4 py-12">
      <section className="card w-full p-6 text-center">
        <span className={`mx-auto mb-4 grid h-16 w-16 place-items-center rounded-3xl text-3xl ${ok ? "bg-trust-soft text-trust-dark" : "bg-warn-soft text-warn"}`} aria-hidden>
          {ok ? "✓" : "!"}
        </span>
        <h1 className="text-xl font-extrabold">{ok ? "Thanh toán thành công" : "Thanh toán chưa thành công"}</h1>
        <p className="mt-2 text-ink-soft">
          {ok
            ? `Cảm ơn bạn! Shop đã nhận ${Number.isFinite(amount) && amount > 0 ? `${amount.toLocaleString("vi-VN")}đ` : "khoản thanh toán"} qua MoMo.`
            : "Giao dịch đã bị hủy hoặc chưa hoàn tất. Bạn có thể mở lại link thanh toán shop gửi để thử lại."}
        </p>
        {orderId && <p className="mt-3 font-mono text-xs text-ink-mute">Mã đơn: {orderId}</p>}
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
