import type { Review } from "@/lib/cho-mau/products";
import { IconCheck, IconStar } from "../icons";

// Đánh giá thật của người mua (lấy kèm dữ liệu sản phẩm, đã bỏ tên người viết) + phân bố sao.

function Stars({ n, className = "size-4" }: { n: number; className?: string }) {
  return (
    <span className="inline-flex" aria-label={`${n} sao`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <IconStar key={i} className={`${className} ${i <= Math.round(n) ? "fill-[#f59e0b] text-[#f59e0b]" : "fill-[#e5e9e8] text-[#e5e9e8]"}`} />
      ))}
    </span>
  );
}

export function Reviews({ rating, count, stars, reviews }: { rating?: number; count: number; stars?: number[]; reviews: Review[] }) {
  if (!rating && !reviews.length) return null;
  const total = stars?.reduce((a, b) => a + b, 0) ?? 0;
  return (
    <section className="rounded-2xl border border-[#e1e8e6] bg-white p-4 md:p-6" aria-labelledby="rv-h">
      <h2 id="rv-h" className="mb-4 text-lg font-extrabold">
        Đánh giá sản phẩm
      </h2>
      <div className="grid gap-6 md:grid-cols-[16rem_minmax(0,1fr)]">
        <div className="flex flex-col gap-3">
          {rating ? (
            <div className="flex items-end gap-3">
              <span className="text-5xl font-extrabold tracking-[-0.03em] text-[#16302c]">{rating.toLocaleString("vi-VN")}</span>
              <span className="flex flex-col gap-1 pb-1">
                <Stars n={rating} />
                <span className="text-sm text-[#55625f]">{count.toLocaleString("vi-VN")} đánh giá</span>
              </span>
            </div>
          ) : null}
          {total > 0 && (
            <ul className="flex flex-col gap-1.5" aria-label="Phân bố sao">
              {stars!.map((n, i) => (
                <li key={i} className="flex items-center gap-2 text-sm text-[#55625f]">
                  <span className="w-7 shrink-0 tabular-nums">{5 - i}★</span>
                  <span className="h-2 flex-1 overflow-hidden rounded-full bg-[#eef2f1]">
                    <span className="block h-full rounded-full bg-[#f59e0b]" style={{ width: `${Math.round((n / total) * 100)}%` }} />
                  </span>
                  <span className="w-10 shrink-0 text-right tabular-nums">{Math.round((n / total) * 100)}%</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        {reviews.length > 0 ? (
          <ul className="flex flex-col divide-y divide-[#eef2f1]">
            {reviews.map((r, i) => (
              <li key={i} className="flex flex-col gap-1.5 py-3 first:pt-0">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-[#55625f]">
                  <Stars n={r.s} />
                  {r.m && (
                    <span className="inline-flex items-center gap-1 font-semibold text-[#0b5f56]">
                      <IconCheck className="size-4" /> Đã mua hàng
                    </span>
                  )}
                  {r.d && <span>Tháng {Number(r.d.slice(5))}/{r.d.slice(0, 4)}</span>}
                </div>
                <p className="text-base leading-relaxed text-[#2d4642]">{r.t}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-base text-[#55625f]">Chưa có nhận xét chi tiết.</p>
        )}
      </div>
      <p className="mt-4 text-sm text-[#7b8986]">Nhận xét lấy từ người mua thật trên Tiki (đã ẩn tên), chỉ để mô phỏng.</p>
    </section>
  );
}
