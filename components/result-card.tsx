"use client";

import { useState, type ReactNode } from "react";
import type { CheckResult, Source, Verdict } from "@/lib/schema/check";
import { PLATFORM_LABEL, vnd } from "@/lib/ui/check-state";
import { isTryOnCategory } from "@/lib/schema/tryon";
import { TryOnEntry } from "./tryon/entry";
import { canWatch, WatchForm } from "./watch-form";
import { IconAlert, IconCheckCircle, IconChevron, IconExternal, IconHelp, IconShare, IconStop } from "./icons";

// Thẻ kết quả (SAA-41, docs/03 mục 3.4): kết luận + 3 lý do trước, chi tiết mở rộng sau.

const VERDICT_UI: Record<Verdict, { label: string; icon: (p: { className?: string }) => ReactNode; box: string; text: string }> = {
  nen_mua: { label: "Nên mua", icon: IconCheckCircle, box: "bg-green-50 border-green-200", text: "text-green-800" },
  can_nhac: { label: "Cân nhắc", icon: IconAlert, box: "bg-amber-50 border-amber-200", text: "text-amber-900" },
  dung_mua: { label: "Đừng mua", icon: IconStop, box: "bg-red-50 border-red-200", text: "text-red-800" },
  chua_du_du_lieu: { label: "Chưa đủ dữ liệu", icon: IconHelp, box: "bg-stone-100 border-stone-200", text: "text-stone-700" },
};

const TIER_LABEL: Record<number, string> = { 1: "Gian hàng chính hãng", 2: "Nhà bán lẻ lớn", 3: "Shop đánh giá cao" };

const KIND_LABEL: Record<Source["kind"], string> = {
  san: "Sàn",
  nha_ban_le: "Nhà bán lẻ",
  hang: "Trang hãng",
  review_doc_lap: "Review",
  bao: "Báo",
  co_quan_nha_nuoc: "Cơ quan nhà nước",
  khac: "Khác",
};

const SEVERITY_LABEL = { nang: "Nặng", vua: "Vừa", nhe: "Nhẹ" } as const;

const hhmm = (iso: string) => new Date(iso).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Ho_Chi_Minh" }); // cố định giờ VN: trang /r/[id] render cả ở server (UTC)

function Refs({ ids, order }: { ids: string[]; order: Map<string, number> }) {
  const nums = ids.map((id) => order.get(id)).filter((n): n is number => n !== undefined);
  if (!nums.length) return null;
  return (
    <span className="whitespace-nowrap text-base text-stone-500">
      {" "}
      {nums.map((n) => (
        <a key={n} href={`#nguon-${n}`} className="ml-0.5 rounded px-0.5 underline-offset-2 hover:underline" aria-label={`Nguồn ${n}`}>
          [{n}]
        </a>
      ))}
    </span>
  );
}

function Section({ title, children, defaultOpen = false }: { title: string; children: ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="border-t border-stone-200">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex min-h-12 w-full items-center gap-2 py-2 text-left text-lg font-semibold text-stone-800">
        <IconChevron className={`size-5 shrink-0 text-stone-500 transition-transform ${open ? "rotate-90" : ""}`} />
        {title}
      </button>
      {open && <div className="pb-4">{children}</div>}
    </div>
  );
}

export function ResultCard({
  result,
  onRecheck,
  onNew,
  onRetryByName,
  shareUrl,
  tryOn = false,
  checkId,
  watch = false,
}: {
  result: CheckResult;
  onRecheck: () => void;
  onNew: () => void;
  onRetryByName: () => void;
  /** Link trang chia sẻ /r/[id] (SAA-36); không có thì dùng địa chỉ hiện tại. */
  shareUrl?: string;
  /** TRYON_ENABLED (docs/02 mục 14.2). */
  tryOn?: boolean;
  checkId?: string;
  /** Canh giá bật trên server (DB + email, SAA-34). */
  watch?: boolean;
}) {
  const ui = VERDICT_UI[result.verdict];
  const order = new Map(result.sources.map((s, i) => [s.id, i + 1]));
  const p = result.product;
  const best = result.cheaper[0];
  const watchable = watch && Boolean(checkId) && canWatch(result);
  /** Giờ đọc giá của một nguồn (SAA-31: mỗi chỗ rẻ hơn có thời điểm). */
  const at = (sourceId: string) => {
    const s = result.sources.find((x) => x.id === sourceId);
    return s ? hhmm(s.fetched_at) : undefined;
  };
  const [shared, setShared] = useState(false);

  const share = async () => {
    const text = `TuTin kiểm tra "${p.name}": ${ui.label}. ${result.headline}`;
    const url = shareUrl ?? window.location.href;
    try {
      if (navigator.share) await navigator.share({ title: "TuTin", text, url });
      else {
        await navigator.clipboard.writeText(`${text}\n${url}`);
        setShared(true);
      }
    } catch {
      /* người dùng hủy chia sẻ */
    }
  };

  const primaryBtn = "flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl px-6 text-lg font-semibold";
  const primary =
    result.verdict === "nen_mua" && (best?.url ?? p.url) ? (
      <a href={best?.url ?? p.url} target="_blank" rel="noopener noreferrer" className={`${primaryBtn} bg-teal-700 text-white hover:bg-teal-800`}>
        {best ? `Mở ${best.seller} (${vnd(best.price.vnd)})` : "Mở trang sản phẩm"}
        <IconExternal className="size-5" />
      </a>
    ) : result.verdict === "chua_du_du_lieu" ? (
      <button type="button" onClick={onRetryByName} className={`${primaryBtn} bg-teal-700 text-white hover:bg-teal-800`}>
        Thử lại bằng tên sản phẩm
      </button>
    ) : watchable && result.verdict === "can_nhac" ? (
      <WatchForm result={result} checkId={checkId!} primary />
    ) : (
      <button type="button" onClick={share} className={`${primaryBtn} ${result.verdict === "dung_mua" ? "bg-red-700 hover:bg-red-800" : "bg-teal-700 hover:bg-teal-800"} text-white`}>
        <IconShare className="size-5" />
        {shared ? "Đã sao chép, dán vào Zalo nhé" : "Gửi người thân xem"}
      </button>
    );

  return (
    <article className="flex flex-col gap-4">
      {/* Sản phẩm */}
      <div>
        <p className="text-base text-stone-500">
          {p.url || p.platform !== "khac" ? PLATFORM_LABEL[p.platform] : "Tìm theo tên"}
          {p.seller_name ? ` · ${p.seller_name}` : ""}
        </p>
        <h1 className="line-clamp-2 text-xl font-semibold text-stone-900">{p.name}</h1>
        {(p.price || p.rating) && (
          <p className="mt-1 text-lg text-stone-700">
            {p.price ? <span className="font-semibold">{vnd(p.price.vnd)}</span> : null}
            {p.price && p.rating ? " · " : ""}
            {p.rating ? `${p.rating.toLocaleString("vi-VN")}★${p.rating_count ? ` (${p.rating_count.toLocaleString("de-DE")} đánh giá)` : ""}` : ""}
          </p>
        )}
      </div>

      {/* Kết luận */}
      <div className={`rounded-2xl border p-4 ${ui.box}`}>
        <p className={`flex items-center gap-2 text-xl font-bold uppercase tracking-wide ${ui.text}`}>
          <ui.icon className="size-7" />
          {ui.label}
        </p>
        <p className="mt-2 text-lg font-medium text-stone-900">{result.headline}</p>
        {result.partial && (
          <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-base text-stone-700">
            Kết quả chưa đầy đủ do hết thời gian.
            <button type="button" onClick={onRecheck} className="min-h-11 font-semibold text-teal-800 underline underline-offset-2">
              Kiểm tra lại
            </button>
          </p>
        )}
      </div>

      {/* 3 lý do */}
      {result.reasons.length > 0 && (
        <ol className="flex flex-col gap-3">
          {result.reasons.map((r, i) => (
            <li key={i} className="flex gap-3 text-lg leading-7 text-stone-900">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-stone-200 text-base font-semibold text-stone-700">{i + 1}</span>
              <span>
                {r.text}
                <Refs ids={r.source_ids} order={order} />
              </span>
            </li>
          ))}
        </ol>
      )}

      {/* Điểm gắn module Thử đồ (B) – docs/02 mục 14.3: ngay dưới 3 lý do */}
      {tryOn && isTryOnCategory(p.category) && <TryOnEntry result={result} checkId={checkId} />}

      {/* Dấu hiệu đáng ngờ */}
      {result.scam_signals.length > 0 && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-amber-900">
            <IconAlert className="size-5" /> Dấu hiệu đáng ngờ
          </h2>
          <ul className="mt-2 flex flex-col gap-2">
            {result.scam_signals.map((s, i) => (
              <li key={i} className="text-base text-stone-800">
                <span className="font-semibold">Mức {SEVERITY_LABEL[s.severity].toLowerCase()}:</span> {s.evidence}
                <Refs ids={s.source_ids} order={order} />
              </li>
            ))}
          </ul>
        </div>
      )}

      {primary}
      {/* Nút chính không phải chia sẻ (Nên mua / Chưa đủ dữ liệu / Cân nhắc có canh giá) → vẫn cho gửi người thân */}
      {(result.verdict === "nen_mua" || result.verdict === "chua_du_du_lieu" || (watchable && result.verdict === "can_nhac")) && (
        <button type="button" onClick={share} className="flex min-h-12 items-center justify-center gap-2 rounded-2xl border-2 border-teal-700 px-6 text-lg font-semibold text-teal-800 hover:bg-teal-50">
          <IconShare className="size-5" />
          {shared ? "Đã sao chép, dán vào Zalo nhé" : "Gửi người thân xem"}
        </button>
      )}

      {watchable && result.verdict === "nen_mua" && <WatchForm result={result} checkId={checkId!} primary={false} />}

      {/* Phần mở rộng */}
      <div className="mt-2">
        {result.cheaper.length > 0 && (
          <Section title={p.price ? "Chỗ mua rẻ hơn mà uy tín" : "Nơi mua uy tín"} defaultOpen>
            <ul className="flex flex-col gap-3">
              {result.cheaper.map((c) => (
                <li key={c.url} className="rounded-xl border border-stone-200 bg-white p-3">
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="text-lg font-semibold text-stone-900">{c.seller}</p>
                    <p className="text-lg font-bold text-stone-900">{vnd(c.price.vnd)}</p>
                  </div>
                  <p className="text-base text-stone-600">
                    {TIER_LABEL[c.tier]}
                    {p.price && p.price.vnd > c.price.vnd ? ` · rẻ hơn ${vnd(p.price.vnd - c.price.vnd)}` : ""}
                    {c.price.variant ? ` · ${c.price.variant}` : ""}
                  </p>
                  <p className="text-base text-stone-600">
                    {[c.trust_reason.toLowerCase() !== TIER_LABEL[c.tier].toLowerCase() && c.trust_reason, at(c.source_id) && `giá lúc ${at(c.source_id)}`].filter(Boolean).join(" · ")}
                  </p>
                  <a href={c.url} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex min-h-11 items-center gap-1 text-base font-semibold text-teal-800 underline underline-offset-2">
                    Mở trang <IconExternal className="size-4" />
                  </a>
                </li>
              ))}
            </ul>
          </Section>
        )}

        {result.review_insight && (result.review_insight.on_platform || result.review_insight.independent_summary) && (
          <Section title="Review nói gì">
            <p className="text-lg text-stone-800">
              {[result.review_insight.on_platform && `Trên sàn ${result.review_insight.on_platform}`, result.review_insight.independent_summary].filter(Boolean).join(" · ")}
              <Refs ids={result.review_insight.source_ids} order={order} />
            </p>
          </Section>
        )}

        {result.alternatives.length > 0 && (
          <Section title="Món thay thế">
            <ul className="flex flex-col gap-2">
              {result.alternatives.map((a, i) => (
                <li key={i} className="text-lg text-stone-800">
                  <span className="font-semibold">{a.name}</span>
                  {a.price ? ` · ${vnd(a.price.vnd)}` : ""} – {a.why_better}
                  <Refs ids={a.source_ids} order={order} />
                </li>
              ))}
            </ul>
          </Section>
        )}

        {result.seller_questions && result.seller_questions.length > 0 && (
          <Section title="Hỏi shop trước khi mua">
            <ul className="flex flex-col gap-2">
              {result.seller_questions.map((q, i) => (
                <li key={i} className="flex items-start justify-between gap-3 text-lg text-stone-800">
                  <span>{q}</span>
                  <button type="button" onClick={() => navigator.clipboard?.writeText(q)} className="min-h-11 shrink-0 rounded-lg border border-stone-300 px-3 text-base text-stone-700">
                    Sao chép
                  </button>
                </li>
              ))}
            </ul>
          </Section>
        )}

        {result.sources.length > 0 && (
          <Section title={`Nguồn (${result.sources.length})`}>
            <ol className="flex flex-col gap-2">
              {result.sources.map((s, i) => (
                <li key={s.id} id={`nguon-${i + 1}`} className="text-base text-stone-700">
                  <span className="font-semibold text-stone-500">[{i + 1}]</span>{" "}
                  <a href={s.url} target="_blank" rel="noopener noreferrer" className="text-teal-800 underline underline-offset-2">
                    {s.title}
                  </a>
                  <span className="text-stone-500">
                    {" "}
                    · {KIND_LABEL[s.kind]} · lúc {hhmm(s.fetched_at)}
                  </span>
                </li>
              ))}
            </ol>
          </Section>
        )}
      </div>

      <button type="button" onClick={onNew} className="min-h-12 rounded-2xl border-2 border-stone-300 px-6 text-lg font-semibold text-stone-800 hover:bg-stone-100">
        Kiểm tra món khác
      </button>

      <p className="text-sm leading-6 text-stone-500">
        Kết quả mang tính tham khảo. TuTin có thể nhận hoa hồng khi bạn mua qua link, nhưng hoa hồng không ảnh hưởng thứ tự gợi ý.
      </p>
    </article>
  );
}
