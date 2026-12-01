"use client";

import { useState, type ReactNode } from "react";
import type { CheckResult, Source, Verdict } from "@/lib/schema/check";
import { PLATFORM_LABEL, vnd } from "@/lib/ui/check-state";
import { isTryOnCategory } from "@/lib/schema/tryon";
import { TryOnEntry } from "./tryon/entry";
import { canWatch, WatchForm } from "./watch-form";
import { ReportDraft } from "./report-draft";
import { shouldOfferReport } from "@/lib/ui/report";
import { IconAlert, IconCheckCircle, IconChevron, IconCopy, IconExternal, IconHelp, IconShare, IconStop } from "./icons";
import { btn, card, cardFlat } from "./ui";

// Thẻ kết quả thẩm định món hàng theo hệ thiết kế "Báo Tiêu Dùng":
// - Kết luận Đừng mua dùng nền đỏ đặc + chữ trắng để ngăn mua nhầm.
// - Số nguồn [1], [2] tự mở danh sách nguồn bên dưới khi bấm.

const VERDICT_UI: Record<Verdict, { label: string; icon: (p: { className?: string }) => ReactNode; header: string; iconWrap: string; titleCls: string; subCls: string; numCls: string }> = {
  nen_mua: {
    label: "Nên mua",
    icon: IconCheckCircle,
    header: "bg-go-soft verdict-double-rule text-ink",
    iconWrap: "bg-go text-white",
    titleCls: "text-go",
    subCls: "text-ink",
    numCls: "bg-go-soft text-go border border-go-line",
  },
  can_nhac: {
    label: "Cân nhắc",
    icon: IconAlert,
    header: "bg-wait-soft verdict-double-rule text-ink",
    iconWrap: "bg-wait text-white",
    titleCls: "text-wait",
    subCls: "text-ink",
    numCls: "bg-wait-soft text-wait border border-wait-line",
  },
  dung_mua: {
    label: "Đừng mua",
    icon: IconStop,
    header: "bg-stop text-white",
    iconWrap: "bg-white/15 text-white",
    titleCls: "text-white",
    subCls: "text-white/95",
    numCls: "bg-stop-soft text-stop border border-stop-line",
  },
  chua_du_du_lieu: {
    label: "Chưa đủ dữ liệu",
    icon: IconHelp,
    header: "bg-unknown-soft verdict-double-rule text-ink",
    iconWrap: "bg-unknown text-white",
    titleCls: "text-unknown",
    subCls: "text-ink",
    numCls: "bg-unknown-soft text-unknown border border-unknown-line",
  },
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

const SEVERITY_UI = {
  nang: { label: "Nặng", cls: "bg-stop text-white" },
  vua: { label: "Vừa", cls: "border border-wait-line bg-wait-soft text-wait" },
  nhe: { label: "Nhẹ", cls: "border border-unknown-line bg-unknown-soft text-unknown" },
} as const;

const hhmm = (iso: string) => new Date(iso).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Ho_Chi_Minh" });

function Refs({ ids, order, onJump }: { ids: string[]; order: Map<string, number>; onJump?: () => void }) {
  const nums = ids.map((id) => order.get(id)).filter((n): n is number => n !== undefined);
  if (!nums.length) return null;
  return (
    <span className="whitespace-nowrap">
      {nums.map((n) => (
        <a
          key={n}
          href={`#nguon-${n}`}
          onClick={onJump}
          aria-label={`Nguồn ${n}`}
          className="ml-1.5 inline-flex min-h-7 min-w-7 items-center justify-center rounded border border-line-strong bg-surface-alt px-1.5 align-baseline font-mono text-sm font-semibold text-brand-ink transition-colors hover:border-brand hover:bg-brand-soft"
        >
          {n}
        </a>
      ))}
    </span>
  );
}

function Section({
  title,
  children,
  defaultOpen = false,
  open: controlledOpen,
  onToggle,
}: {
  title: string;
  children: ReactNode;
  defaultOpen?: boolean;
  open?: boolean;
  onToggle?: (next: boolean) => void;
}) {
  const [localOpen, setLocalOpen] = useState(defaultOpen);
  const isOpen = controlledOpen ?? localOpen;
  const toggle = () => {
    const next = !isOpen;
    if (onToggle) onToggle(next);
    else setLocalOpen(next);
  };
  return (
    <div className="border-t border-line first:border-t-0">
      <button
        type="button"
        onClick={toggle}
        aria-expanded={isOpen}
        className="flex min-h-14 w-full items-center justify-between gap-3 py-3 text-left text-lg font-bold text-ink"
      >
        {title}
        <IconChevron className={`size-5 shrink-0 text-ink-3 transition-transform duration-200 ease-out ${isOpen ? "rotate-90" : ""}`} />
      </button>
      {isOpen && <div className="pb-5">{children}</div>}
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
  const at = (sourceId: string) => {
    const s = result.sources.find((x) => x.id === sourceId);
    return s ? hhmm(s.fetched_at) : undefined;
  };
  const hasMore =
    result.cheaper.length > 0 ||
    Boolean(result.review_insight?.on_platform || result.review_insight?.independent_summary || result.review_insight?.checked) ||
    result.alternatives.length > 0 ||
    Boolean(result.seller_questions?.length) ||
    result.sources.length > 0;
  const [shared, setShared] = useState(false);
  const [copied, setCopied] = useState<number | undefined>(undefined);
  const [sourcesOpen, setSourcesOpen] = useState(result.sources.length > 0 && result.sources.length <= 4);
  const openSources = () => setSourcesOpen(true);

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

  const shareLabel = shared ? "Đã sao chép, dán vào Zalo nhé" : "Gửi người thân xem";
  const buyUrl = result.verdict === "nen_mua" ? (best?.url ?? p.url) : undefined;
  const watchPrimary = watchable && result.verdict === "can_nhac";
  /** Nút chính đã là "Gửi người thân" thì không hiện thêm nút phụ cùng chữ (lỗi 2 nút giống nhau, 01/12). */
  const primaryIsShare = !buyUrl && result.verdict !== "chua_du_du_lieu" && !watchPrimary;
  const insight = result.insight;
  const primary =
    buyUrl ? (
      <a href={buyUrl} target="_blank" rel="noopener noreferrer" className={`${btn.primary} w-full`}>
        {best ? `Mua ở ${best.seller} · ${vnd(best.price.vnd)}` : "Mở trang sản phẩm"}
        <IconExternal className="size-5" />
      </a>
    ) : result.verdict === "chua_du_du_lieu" ? (
      <button type="button" onClick={onRetryByName} className={`${btn.primary} w-full`}>
        Thử lại bằng tên sản phẩm
      </button>
    ) : watchPrimary ? (
      <WatchForm result={result} checkId={checkId!} primary />
    ) : (
      <button type="button" onClick={share} className={`${result.verdict === "dung_mua" ? btn.danger : btn.primary} w-full`}>
        <IconShare className="size-5" />
        {shareLabel}
      </button>
    );

  return (
    <article className="flex flex-col gap-6">
      {/* Sản phẩm */}
      <header className="flex flex-col gap-1.5 border-b border-line pb-4">
        <p className="text-base font-medium text-ink-3">
          {p.url || p.platform !== "khac" ? PLATFORM_LABEL[p.platform] : "Tìm theo tên"}
          {p.seller_name ? ` · ${p.seller_name}` : ""}
        </p>
        <h1 className="line-clamp-3 font-serif text-[1.625rem] font-semibold leading-snug tracking-[-0.015em] text-ink">{p.name}</h1>
        {(p.price || p.rating) && (
          <p className="flex flex-wrap items-baseline gap-x-4 text-lg text-ink-2">
            {p.price ? <span className="text-xl font-bold tabular-nums text-ink">{vnd(p.price.vnd)}</span> : null}
            {p.rating ? (
              <span>
                {p.rating.toLocaleString("vi-VN")}★{p.rating_count ? ` · ${p.rating_count.toLocaleString("de-DE")} đánh giá` : ""}
              </span>
            ) : null}
          </p>
        )}
      </header>

      {/* Phiếu kết luận */}
      <section aria-label="Kết luận" className={`${card} stamp overflow-hidden`}>
        <div className={`${ui.header} px-5 py-6`}>
          <div className="flex items-start gap-3.5">
            <span className={`mt-0.5 flex size-11 shrink-0 items-center justify-center rounded-md ${ui.iconWrap}`}>
              <ui.icon className="size-6" />
            </span>
            <div className="min-w-0">
              <p className={`font-serif text-[1.875rem] font-bold leading-[1.15] tracking-[-0.015em] ${ui.titleCls}`}>{ui.label}</p>
              <p className={`mt-2 text-lg font-semibold leading-relaxed ${ui.subCls}`}>{result.headline}</p>
            </div>
          </div>
          {result.partial && (
            <p className={`mt-3 flex flex-wrap items-center gap-x-3 text-base ${result.verdict === "dung_mua" ? "text-white/95" : "text-ink-2"}`}>
              Kết quả chưa đầy đủ vì hết thời gian.
              <button type="button" onClick={onRecheck} className={`${result.verdict === "dung_mua" ? "font-semibold underline underline-offset-4 min-h-12" : `${btn.quiet} text-base`}`}>
                Kiểm tra lại
              </button>
            </p>
          )}
        </div>
        {result.reasons.length > 0 && (
          <div className="px-5 py-5">
            <h2 className="sr-only">Lý do</h2>
            <ol className="flex flex-col gap-4">
              {result.reasons.map((r, i) => (
                <li key={i} className="flex gap-3 text-lg leading-relaxed text-ink">
                  <span className={`mt-0.5 flex size-7 shrink-0 items-center justify-center rounded text-base font-bold ${ui.numCls}`}>{i + 1}</span>
                  <span className="min-w-0">
                    {r.text}
                    <Refs ids={r.source_ids} order={order} onJump={openSources} />
                  </span>
                </li>
              ))}
            </ol>
          </div>
        )}
      </section>

      {/* Phân tích món: điểm mạnh, điểm cần lưu ý, hợp với ai – mỗi ý có nguồn */}
      {insight && (insight.pros.length > 0 || insight.cons.length > 0) && (
        <section aria-label="Món này thế nào" className={`${cardFlat} flex flex-col gap-5 p-5`}>
          <h2 className="text-lg font-bold text-ink">Món này thế nào</h2>
          {insight.pros.length > 0 && (
            <div className="flex flex-col gap-2.5">
              <h3 className="text-base font-semibold text-go">Điểm mạnh</h3>
              <ul className="flex flex-col gap-2.5">
                {insight.pros.map((r, i) => (
                  <li key={i} className="flex gap-2.5 text-lg leading-relaxed text-ink">
                    <IconCheckCircle className="mt-1 size-5 shrink-0 text-go" />
                    <span className="min-w-0">
                      {r.text}
                      <Refs ids={r.source_ids} order={order} onJump={openSources} />
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {insight.cons.length > 0 && (
            <div className="flex flex-col gap-2.5">
              <h3 className="text-base font-semibold text-wait">Cần lưu ý</h3>
              <ul className="flex flex-col gap-2.5">
                {insight.cons.map((r, i) => (
                  <li key={i} className="flex gap-2.5 text-lg leading-relaxed text-ink">
                    <IconAlert className="mt-1 size-5 shrink-0 text-wait" />
                    <span className="min-w-0">
                      {r.text}
                      <Refs ids={r.source_ids} order={order} onJump={openSources} />
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {insight.best_for && (
            <p className="rounded-md border border-line bg-paper px-4 py-3 text-lg leading-relaxed text-ink">
              <span className="font-semibold">Hợp với: </span>
              {insight.best_for}
            </p>
          )}
        </section>
      )}

      {/* Điểm gắn module Thử đồ (B) – docs/02 mục 14.3: ngay dưới 3 lý do */}
      {tryOn && isTryOnCategory(p.category) && <TryOnEntry result={result} checkId={checkId} />}

      {/* Dấu hiệu đáng ngờ */}
      {result.scam_signals.length > 0 && (
        <section className="rounded-lg border border-wait-line bg-wait-soft p-5">
          <h2 className="flex items-center gap-2 text-lg font-bold text-wait">
            <IconAlert className="size-5" /> Dấu hiệu đáng ngờ
          </h2>
          <ul className="mt-3 flex flex-col gap-3">
            {result.scam_signals.map((s, i) => (
              <li key={i} className="flex items-start gap-3 text-base leading-relaxed text-ink">
                <span className={`mt-0.5 shrink-0 rounded px-2 py-0.5 text-sm font-bold ${SEVERITY_UI[s.severity].cls}`}>{SEVERITY_UI[s.severity].label}</span>
                <span className="min-w-0">
                  {s.evidence}
                  <Refs ids={s.source_ids} order={order} onJump={openSources} />
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Hành động */}
      <div className="flex flex-col gap-3">
        {primary}
        {/* Nút chính không phải chia sẻ (Nên mua / Chưa đủ dữ liệu / Cân nhắc có canh giá) → vẫn cho gửi người thân */}
        {!primaryIsShare && (
          <button type="button" onClick={share} className={`${btn.outline} w-full`}>
            <IconShare className="size-5" />
            {shareLabel}
          </button>
        )}
        {watchable && result.verdict === "nen_mua" && <WatchForm result={result} checkId={checkId!} primary={false} />}
        {shouldOfferReport(result) && <ReportDraft result={result} shareUrl={shareUrl} />}
      </div>

      {/* Phần mở rộng */}
      {hasMore && (
        <div className={`${cardFlat} px-5`}>
          {result.cheaper.length > 0 && (
            <Section title={p.price ? "Chỗ mua rẻ hơn mà uy tín" : "Nơi mua uy tín"} defaultOpen>
              <ul className="-mx-1 flex flex-col divide-y divide-line">
                {result.cheaper.map((c) => {
                  const save = p.price && p.price.vnd > c.price.vnd ? p.price.vnd - c.price.vnd : 0;
                  const note = [c.trust_reason.toLowerCase() !== TIER_LABEL[c.tier].toLowerCase() && c.trust_reason, at(c.source_id) && `giá lúc ${at(c.source_id)}`, c.price.variant]
                    .filter(Boolean)
                    .join(" · ");
                  return (
                    <li key={c.url} className="flex flex-col gap-1 px-1 py-4 first:pt-1">
                      <div className="flex items-baseline justify-between gap-4">
                        <p className="min-w-0 text-lg font-bold text-ink">{c.seller}</p>
                        <p className="shrink-0 text-xl font-bold tabular-nums text-ink">{vnd(c.price.vnd)}</p>
                      </div>
                      <div className="flex items-baseline justify-between gap-4 text-base">
                        <p className="min-w-0 text-ink-2">{TIER_LABEL[c.tier]}</p>
                        {save > 0 && <p className="shrink-0 font-semibold tabular-nums text-go">rẻ hơn {vnd(save)}</p>}
                      </div>
                      {note && <p className="text-base text-ink-3">{note}</p>}
                      <a href={c.url} target="_blank" rel="noopener noreferrer" className={`${btn.quiet} self-start text-base`}>
                        Mở trang {c.seller} <IconExternal className="size-4" />
                      </a>
                    </li>
                  );
                })}
              </ul>
            </Section>
          )}

          {result.review_insight && (result.review_insight.on_platform || result.review_insight.independent_summary || result.review_insight.checked) && (
            <Section title="Review nói gì">
              <div className="flex flex-col gap-3">
                {(result.review_insight.on_platform || result.review_insight.independent_summary) && (
                  <p className="text-lg leading-relaxed text-ink">
                    {[result.review_insight.on_platform && `Trên sàn ${result.review_insight.on_platform}`, result.review_insight.independent_summary].filter(Boolean).join(" · ")}
                    {!result.review_insight.checked && <Refs ids={result.review_insight.source_ids} order={order} onJump={openSources} />}
                  </p>
                )}
                {result.review_insight.checked && (
                  <p className="text-lg leading-relaxed text-ink">
                    {result.review_insight.checked}
                    <Refs ids={result.review_insight.source_ids} order={order} onJump={openSources} />
                  </p>
                )}
              </div>
            </Section>
          )}

          {result.alternatives.length > 0 && (
            <Section title="Món thay thế">
              <ul className="flex flex-col gap-3">
                {result.alternatives.map((a, i) => (
                  <li key={i} className="text-lg leading-relaxed text-ink">
                    <span className="font-bold">{a.name}</span>
                    {a.price ? <span className="tabular-nums"> · {vnd(a.price.vnd)}</span> : ""} – {a.why_better}
                    <Refs ids={a.source_ids} order={order} onJump={openSources} />
                  </li>
                ))}
              </ul>
            </Section>
          )}

          {result.seller_questions && result.seller_questions.length > 0 && (
            <Section title="Hỏi shop trước khi mua">
              <ul className="flex flex-col gap-3">
                {result.seller_questions.map((q, i) => (
                  <li key={i} className="flex items-start justify-between gap-3 text-lg leading-relaxed text-ink">
                    <span className="min-w-0">{q}</span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(q).then(() => setCopied(i), () => undefined);
                      }}
                      className="inline-flex min-h-12 shrink-0 items-center gap-1.5 rounded-md border border-line-strong bg-surface px-3.5 text-base font-semibold text-ink transition-colors hover:border-ink hover:bg-surface-alt"
                    >
                      <IconCopy className="size-4" />
                      {copied === i ? "Đã chép" : "Chép"}
                    </button>
                  </li>
                ))}
              </ul>
            </Section>
          )}

          {result.sources.length > 0 && (
            <Section title={`Nguồn TuTin đã đọc (${result.sources.length})`} open={sourcesOpen} onToggle={setSourcesOpen}>
              <ol className="flex flex-col gap-3">
                {result.sources.map((s, i) => (
                  <li key={s.id} id={`nguon-${i + 1}`} className="flex gap-3 text-base leading-relaxed">
                    <span className="mt-0.5 inline-flex min-h-7 min-w-7 shrink-0 items-center justify-center rounded border border-line-strong bg-surface-alt px-1.5 font-mono text-sm font-semibold text-ink">{i + 1}</span>
                    <span className="min-w-0">
                      <a href={s.url} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-ink underline decoration-brand/30 underline-offset-4 hover:decoration-brand">
                        {s.title}
                      </a>
                      <span className="block text-ink-3">
                        {KIND_LABEL[s.kind]} · đọc lúc {hhmm(s.fetched_at)}
                      </span>
                    </span>
                  </li>
                ))}
              </ol>
            </Section>
          )}
        </div>
      )}

      <button type="button" onClick={onNew} className={`${btn.secondary} w-full`}>
        Kiểm tra món khác
      </button>

      <p className="text-base leading-relaxed text-ink-3">
        Kết quả mang tính tham khảo. TuTin có thể nhận hoa hồng khi bạn mua qua link, nhưng hoa hồng không ảnh hưởng thứ tự gợi ý.
      </p>
    </article>
  );
}
