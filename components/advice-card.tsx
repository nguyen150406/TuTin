"use client";

import { profileBrief, type Profile } from "@/lib/personal/profile";
import { sizeForProduct } from "@/lib/personal/size";
import type { AdviceResult } from "@/lib/schema/check";
import { vnd } from "@/lib/ui/check-state";
import { IconAlert, IconCheckCircle, IconExternal, IconHelp, IconStop, IconUser } from "./icons";
import { BudgetChip } from "./personal/for-you";
import { ProductImage } from "./product-image";
import { btn, card, cardFlat, refChip } from "./ui";

// Kết quả chế độ tư vấn (SAA-33): tờ gợi ý tối đa 3 lựa chọn theo phong cách Báo Tiêu Dùng.

const VERDICT = {
  nen_mua: { label: "Nên mua", icon: IconCheckCircle, cls: "border border-go-line bg-go-soft text-go" },
  can_nhac: { label: "Cân nhắc", icon: IconAlert, cls: "border border-wait-line bg-wait-soft text-wait" },
  dung_mua: { label: "Đừng mua", icon: IconStop, cls: "bg-stop text-white" },
  chua_du_du_lieu: { label: "Chưa đủ dữ liệu", icon: IconHelp, cls: "border border-unknown-line bg-unknown-soft text-unknown" },
} as const;

/** profile: hồ sơ đã gửi kèm lượt tư vấn này (không có = không dùng hồ sơ). Dùng để ghi "đã chọn theo" và tính size trên máy. */
export function AdviceCard({ advice, onCheck, onNew, profile }: { advice: AdviceResult; onCheck: (url: string) => void; onNew: () => void; profile?: Profile }) {
  const brief = profile ? profileBrief(profile) : "";
  return (
    <article className="flex flex-col gap-6">
      <header className="flex flex-col gap-2 border-b border-line pb-4">
        <h1 className="text-[1.75rem] font-extrabold tracking-[-0.03em] leading-snug text-ink">{advice.need_summary}</h1>
        <p className="text-lg leading-relaxed text-ink-2">
          {advice.options.length} lựa chọn TuTin đã kiểm người bán, điểm đánh giá và giá ở nơi khác.
        </p>
        {brief && (
          <p className="flex items-start gap-2 self-start rounded-2xl bg-brand-soft px-3 py-1.5 text-base leading-snug text-brand-ink">
            <IconUser className="mt-0.5 size-4 shrink-0" />
            <span>
              <span className="font-bold">Đã chọn theo hồ sơ: {brief}</span> <span className="text-ink-2">(gửi kèm câu hỏi, không lưu)</span>
            </span>
          </p>
        )}
      </header>

      <ol className="flex flex-col gap-5">
        {advice.options.map((o, i) => {
          const v = VERDICT[o.verdict];
          const best = o.cheaper[0];
          const order = new Map(o.sources.map((s, n) => [s.id, n + 1]));
          const size = profile && (o.product.category === "quan_ao" || o.product.category === "giay") ? sizeForProduct(profile, { name: o.product.name, category: o.product.category }) : undefined;
          return (
            <li key={o.product.url ?? i} className={`${card} overflow-hidden`}>
              <div className="flex flex-col gap-3 p-5">
                <div className="flex items-center justify-between gap-3">
                  <span className={`inline-flex items-center gap-1.5 rounded px-3 py-1 text-base font-bold ${v.cls}`}>
                    <v.icon className="size-4" />
                    {v.label}
                  </span>
                  <span className="text-base font-semibold text-ink-3">Lựa chọn {i + 1}</span>
                </div>
                <div className="flex items-start gap-4">
                  <ProductImage src={o.product.image_urls?.[0]} alt={o.product.name} className="size-24 sm:size-32" />
                  <div className="flex min-w-0 flex-col gap-2">
                    <h2 className="line-clamp-2 text-[1.375rem] font-extrabold tracking-[-0.03em] leading-snug text-ink">{o.product.name}</h2>
                    <p className="flex flex-wrap items-baseline gap-x-3 text-lg text-ink-2">
                      {o.product.price && <span className="text-xl font-bold tabular-nums text-ink">{vnd(o.product.price.vnd)}</span>}
                      {o.product.price && <BudgetChip price={Math.min(o.product.price.vnd, best?.price.vnd ?? Infinity)} />}
                      {o.product.seller_name && <span>{o.product.seller_name} trên Tiki</span>}
                    </p>
                    {size && (
                      <p className="inline-flex items-center gap-1.5 self-start rounded-full bg-brand-soft px-3 py-1 text-base font-bold text-brand-ink" title={size.reason}>
                        <IconUser className="size-4" />
                        Size gợi ý cho bạn: {size.value}
                      </p>
                    )}
                  </div>
                </div>
                <p className="text-lg font-semibold leading-relaxed text-ink">{o.headline}</p>
              </div>
              <div className="perforation flex flex-col gap-4 px-5 pb-5 pt-5">
                <ul className="flex flex-col gap-2.5">
                  {o.reasons.map((r, n) => (
                    <li key={n} className="flex gap-2.5 text-lg leading-relaxed text-ink">
                      <span aria-hidden className="mt-3 size-1.5 shrink-0 rounded-full bg-ink-3" />
                      <span className="min-w-0">
                        {r.text}
                        {r.source_ids.map((id) => {
                          const s = o.sources.find((x) => x.id === id);
                          return s ? (
                            <a
                              key={id}
                              href={s.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={`Nguồn ${order.get(id)}: ${s.title}`}
                              className={refChip}
                            >
                              {order.get(id)}
                            </a>
                          ) : null;
                        })}
                      </span>
                    </li>
                  ))}
                </ul>
                {best && (
                  <p className="rounded-2xl bg-go-soft px-4 py-3 text-lg leading-relaxed text-go">
                    Rẻ hơn ở <span className="font-bold">{best.seller}</span>: <span className="font-bold tabular-nums">{vnd(best.price.vnd)}</span>
                  </p>
                )}
                <div className="flex flex-col gap-2.5 sm:flex-row">
                  {o.product.url && (
                    <button type="button" onClick={() => onCheck(o.product.url!)} className={`${btn.primary} sm:flex-1`}>
                      Kiểm tra kỹ món này
                    </button>
                  )}
                  {(best?.url ?? o.product.url) && (
                    <a href={best?.url ?? o.product.url} target="_blank" rel="noopener noreferrer" className={`${btn.outline} sm:flex-1`}>
                      Mở {best ? best.seller : "trang Tiki"} <IconExternal className="size-5" />
                    </a>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ol>

      {advice.assumptions.length > 0 && (
        <section className={`${cardFlat} p-5`}>
          <h2 className="text-lg font-bold text-ink">TuTin đã tự giả định</h2>
          <ul className="mt-2 flex flex-col gap-1.5">
            {advice.assumptions.map((a, i) => (
              <li key={i} className="text-base leading-relaxed text-ink-2">
                {a}
              </li>
            ))}
          </ul>
        </section>
      )}

      <button type="button" onClick={onNew} className={`${btn.secondary} w-full`}>
        Hỏi món khác
      </button>
      <p className="text-base leading-relaxed text-ink-3">Kết quả mang tính tham khảo. Thứ tự gợi ý không dùng dữ liệu hoa hồng.</p>
    </article>
  );
}
