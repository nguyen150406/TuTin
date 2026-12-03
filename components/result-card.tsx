"use client";

import { useState, type ReactNode } from "react";
import { SHOP_LABEL, type CheckResult, type ShopType, type Source, type Verdict } from "@/lib/schema/check";
import { PLATFORM_LABEL, vnd } from "@/lib/ui/check-state";
import { isTryOnCategory } from "@/lib/schema/tryon";
import { ForYou } from "./personal/for-you";
import { TryOnEntry } from "./tryon/entry";
import { canWatch, WatchForm } from "./watch-form";
import { ReportDraft } from "./report-draft";
import { shouldOfferReport } from "@/lib/ui/report";
import { IconAlert, IconCheckCircle, IconChevron, IconCopy, IconExternal, IconHelp, IconMinus, IconPlus, IconShare, IconStar, IconStop, IconTag } from "./icons";
import { Followup } from "./followup";
import { ProductImage } from "./product-image";
import { btn, cardFlat, refChip } from "./ui";

// Thẻ kết quả thẩm định món hàng ("Xanh tin cậy"):
// - Kết luận là thẻ màu đặc theo kết luận (chữ trắng), kèm ô giá tốt nhất và ô số liệu dạng bento.
// - Số nguồn [1], [2] tự mở danh sách nguồn bên dưới khi bấm.

const VERDICT_UI: Record<Verdict, { label: string; icon: (p: { className?: string }) => ReactNode; bg: string; numCls: string }> = {
  nen_mua: { label: "Nên mua", icon: IconCheckCircle, bg: "bg-verdict-go", numCls: "bg-go text-white" },
  can_nhac: { label: "Cân nhắc", icon: IconAlert, bg: "bg-verdict-wait", numCls: "bg-wait text-white" },
  dung_mua: { label: "Đừng mua", icon: IconStop, bg: "bg-verdict-stop", numCls: "bg-stop text-white" },
  chua_du_du_lieu: { label: "Chưa đủ dữ liệu", icon: IconHelp, bg: "bg-verdict-unknown", numCls: "bg-unknown text-white" },
};

const TIER_LABEL: Record<number, string> = { 1: "Gian hàng chính hãng", 2: "Nhà bán lẻ lớn", 3: "Shop đánh giá cao" };

// F7: chip loại người bán. Xanh lá chỉ cho loại có bằng chứng; shop thường màu chờ; chưa rõ trung tính.
const SHOP_UI: Record<ShopType, string> = {
  mall_chinh_hang: "bg-go-soft text-go",
  nha_ban_le_lon: "bg-brand-soft text-brand",
  shop_thuong: "bg-wait-soft text-wait",
  khong_ro: "bg-surface-alt text-ink-2",
};

const KIND_LABEL: Record<Source["kind"], string> = {
  san: "Sàn",
  nha_ban_le: "Nhà bán lẻ",
  hang: "Trang hãng",
  review_doc_lap: "Review",
  bao: "Báo",
  co_quan_nha_nuoc: "Cơ quan nhà nước",
  khac: "Khác",
  anh_chup: "Ảnh chụp màn hình",
};

const SEVERITY_UI = {
  nang: { label: "Nặng", cls: "bg-stop text-white" },
  vua: { label: "Vừa", cls: "bg-wait text-white" },
  nhe: { label: "Nhẹ", cls: "bg-unknown-soft text-unknown" },
} as const;

const star1 = (n: number) => `${n.toLocaleString("vi-VN", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}★`;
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
          className={refChip}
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
        className="flex min-h-14 w-full items-center justify-between gap-3 py-3 text-left text-lg font-extrabold text-ink"
      >
        {title}
        <IconChevron className={`size-5 shrink-0 text-ink-3 transition-transform duration-200 ease-out ${isOpen ? "rotate-90" : ""}`} />
      </button>
      {isOpen && <div className="pb-5">{children}</div>}
    </div>
  );
}

/** Giá thấp nhất TuTin thấy cho món (giá trên trang hoặc nơi bán uy tín rẻ hơn). */
function lowestPrice(r: CheckResult): number | undefined {
  const all = [r.product.price?.vnd, ...r.cheaper.map((c) => c.price.vnd)].filter((v): v is number => typeof v === "number" && v > 0);
  return all.length ? Math.min(...all) : undefined;
}

/** Thẻ "Cho bạn" (ngân sách, "Tôi đã mua", size) chỉ có nghĩa khi đã biết món và không khuyên tránh. */
export const showPersonal = (r: CheckResult) => r.verdict !== "dung_mua" && r.verdict !== "chua_du_du_lieu";

/** Kiểm theo tên người dùng gõ (không link, không ảnh): "thử lại bằng tên" chỉ chạy lại y hệt → mời sửa tên. */
export const isTypedName = (r: CheckResult) => !r.product.url && r.product.platform === "khac" && !r.sources.some((s) => s.kind === "anh_chup");

export function ResultCard({
  result,
  onRecheck,
  onNew,
  onRetryByName,
  shareUrl,
  tryOn = false,
  checkId,
  watch = false,
  gemini = false,
}: {
  result: CheckResult;
  onRecheck: () => void;
  onNew: () => void;
  /** Chưa đủ dữ liệu: link sàn → kiểm lại bằng tên món; gõ tên (isTypedName) → về ô nhập, giữ tên để sửa. */
  onRetryByName: () => void;
  /** Link trang chia sẻ /r/[id] (SAA-36); không có thì dùng địa chỉ hiện tại. */
  shareUrl?: string;
  /** TRYON_ENABLED (docs/02 mục 14.2). */
  tryOn?: boolean;
  checkId?: string;
  /** Canh giá bật trên server (DB + email, SAA-34). */
  watch?: boolean;
  /** Server chạy Gemini: ghi rõ câu hỏi tiếp gửi cho Google (spec mục 3). */
  gemini?: boolean;
}) {
  const ui = VERDICT_UI[result.verdict];
  const order = new Map(result.sources.map((s, i) => [s.id, i + 1]));
  const p = result.product;
  const fromShot = result.sources.some((s) => s.kind === "anh_chup");
  // Model hay mở đầu kết luận bằng chính nhãn ("Đừng mua: …") trong khi nhãn đã in to ngay trên.
  const headline = stripLabel(result.headline, ui.label);
  const best = result.cheaper[0];
  const watchable = watch && Boolean(checkId) && canWatch(result);
  const at = (sourceId: string) => {
    const s = result.sources.find((x) => x.id === sourceId);
    return s ? hhmm(s.fetched_at) : undefined;
  };
  const ri = result.review_insight;
  const hasMore =
    result.cheaper.length > 0 ||
    Boolean(ri?.on_platform || ri?.independent_summary) ||
    result.alternatives.length > 0 ||
    Boolean(result.seller_questions?.length) ||
    result.sources.length > 0;
  const [shared, setShared] = useState(false);
  const [copied, setCopied] = useState<number | undefined>(undefined);
  const [sourcesOpen, setSourcesOpen] = useState(result.sources.length > 0 && result.sources.length <= 4);
  const openSources = () => setSourcesOpen(true);

  const share = async () => {
    const text = `TuTin kiểm tra "${p.name}": ${ui.label}. ${headline}`;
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
        {isTypedName(result) ? "Sửa tên rồi kiểm lại" : "Thử lại bằng tên sản phẩm"}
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
      <header className="flex items-center gap-3.5">
        <ProductImage
          src={p.image_urls?.[0]}
          alt={p.name}
          className="size-20"
          fallback={
            <span className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-brand-soft text-brand">
              <IconTag className="size-6" />
            </span>
          }
        />
        <div className="min-w-0">
          <h1 className="line-clamp-2 text-[1.25rem] font-extrabold leading-snug tracking-[-0.02em] text-ink">{p.name}</h1>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-1 text-base font-medium text-ink-3">
            <span>
              {p.url || p.platform !== "khac" ? PLATFORM_LABEL[p.platform] : fromShot ? "Từ ảnh chụp" : "Tìm theo tên"}
              {p.seller_name ? ` · ${p.seller_name}` : ""}
            </span>
            {p.price ? <span className="font-bold tabular-nums text-ink-2">· {vnd(p.price.vnd)}</span> : null}
          </p>
          {result.shop && (
            <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1.5 text-base leading-relaxed text-ink-2">
              <span className={`inline-flex shrink-0 items-center rounded-full px-3 py-1 text-sm font-extrabold ${SHOP_UI[result.shop.type]}`}>{SHOP_LABEL[result.shop.type]}</span>
              <span className="min-w-0">
                {result.shop.reason}
                <Refs ids={result.shop.source_ids} order={order} onJump={openSources} />
              </span>
            </p>
          )}
        </div>
      </header>

      {/* Phiếu kết luận */}
      <section aria-label="Kết luận" className="stamp flex flex-col gap-3">
        <div className={`${ui.bg} relative overflow-hidden rounded-lg px-5 pb-6 pt-5 text-white shadow-card`}>
          <span aria-hidden className="rings -right-24 -top-24 w-72" />
          <span className="relative inline-flex items-center gap-1.5 rounded-full bg-white/20 px-3 py-1 text-sm font-extrabold">
            <ui.icon className="size-4" /> Kết luận
          </span>
          <p className="relative mt-3 text-[2.5rem] font-extrabold leading-none tracking-[-0.045em] sm:text-[2.75rem]">{ui.label}</p>
          <p className="relative mt-2.5 text-lg font-semibold leading-relaxed text-white/95">{headline}</p>
          {result.partial && (
            <p className="relative mt-3 flex flex-wrap items-center gap-x-3 text-base text-white/95">
              Phần phân tích bị gián đoạn, kiểm lại thường sẽ có kết luận.
              <button type="button" onClick={onRecheck} className="min-h-12 font-bold underline underline-offset-4">
                Kiểm tra lại
              </button>
            </p>
          )}
        </div>

        {(best || p.rating || result.sources.length > 0) && (
          <div className="grid grid-cols-2 gap-3">
            {best && (
              <div className="relative col-span-2 overflow-hidden rounded-lg bg-hero p-5 text-white shadow-card">
                <span aria-hidden className="rings -right-20 -top-28 w-72" />
                <p className="relative text-base font-medium text-white/80">Giá tốt nhất · {best.seller}</p>
                <div className="relative mt-1 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[2rem] font-extrabold tabular-nums tracking-[-0.035em]">{vnd(best.price.vnd)}</p>
                  {p.price && p.price.vnd > best.price.vnd && (
                    <span className="rounded-full bg-sky px-3 py-1 text-base font-extrabold tabular-nums text-navy">−{vnd(p.price.vnd - best.price.vnd)}</span>
                  )}
                </div>
                <p className="relative mt-1 text-base text-white/80">{TIER_LABEL[best.tier]}</p>
              </div>
            )}
            {p.rating ? (
              <div className={`${cardFlat} p-4`}>
                <p className="text-base font-medium text-ink-3">Đánh giá</p>
                <p className="mt-1 flex items-baseline gap-1 text-[2rem] font-extrabold leading-none tracking-[-0.04em] text-ink">
                  {p.rating.toLocaleString("vi-VN")}
                  <IconStar className="size-5 text-[#f5a623]" />
                </p>
                {p.rating_count ? <p className="mt-1.5 text-base text-ink-3">{p.rating_count.toLocaleString("de-DE")} lượt</p> : null}
                {/* Điểm của mẫu đã đọc có thể khác điểm sàn: luôn in cả hai số của mẫu để không tưởng lọc làm tụt điểm sàn */}
                {ri?.adjusted_rating !== undefined && ri.avg_all !== undefined && ri.read && ri.suspicious && star1(ri.avg_all) !== star1(ri.adjusted_rating) ? (
                  <p className="mt-1 text-base font-semibold text-ink-2">
                    {ri.read} đánh giá đã đọc: {star1(ri.avg_all)} → {star1(ri.adjusted_rating)} sau lọc
                  </p>
                ) : null}
              </div>
            ) : null}
            {result.sources.length > 0 && (
              <div className={`${cardFlat} p-4 ${p.rating ? "" : "col-span-2"}`}>
                <p className="text-base font-medium text-ink-3">Đã kiểm</p>
                <p className="mt-1 text-[2rem] font-extrabold leading-none tracking-[-0.04em] text-ink">
                  {result.sources.length}
                  <span className="ml-1 text-base font-bold tracking-normal text-ink-3">nguồn</span>
                </p>
                <p className="mt-1.5 text-base text-ink-3">{result.scam_signals.length ? `${result.scam_signals.length} dấu hiệu đáng ngờ` : "Không thấy dấu hiệu lừa đảo"}</p>
              </div>
            )}
          </div>
        )}

        {result.reasons.length > 0 && (
          <div className={`${cardFlat} p-5`}>
            <h2 className="text-lg font-extrabold text-ink">Vì sao</h2>
            <ol className="mt-3 flex flex-col gap-4">
              {result.reasons.map((r, i) => (
                <li key={i} className="flex gap-3 text-lg leading-relaxed text-ink">
                  <span className={`mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full text-sm font-extrabold ${ui.numCls}`}>{i + 1}</span>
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

      {/* Cá nhân hóa (trên máy): vừa ngân sách tháng không, "Tôi đã mua món này", size theo hồ sơ */}
      {showPersonal(result) && (
        <ForYou name={p.name} price={lowestPrice(result)} category={p.category} checkId={checkId} url={p.url} />
      )}

      {/* Phân tích món: điểm mạnh, điểm cần lưu ý, hợp với ai – mỗi ý có nguồn */}
      {insight && (insight.pros.length > 0 || insight.cons.length > 0) && (
        <section aria-label="Món này thế nào" className={`${cardFlat} flex flex-col gap-5 p-5`}>
          <h2 className="text-lg font-extrabold text-ink">Món này thế nào</h2>
          {insight.pros.length > 0 && (
            <div className="flex flex-col gap-2.5">
              <h3 className="text-base font-semibold text-go">Điểm mạnh</h3>
              <ul className="flex flex-col gap-2.5">
                {insight.pros.map((r, i) => (
                  <li key={i} className="flex gap-2.5 text-lg leading-relaxed text-ink">
                    <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-go text-white"><IconPlus className="size-3.5" /></span>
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
                    <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-wait text-white"><IconMinus className="size-3.5" /></span>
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
            <p className="rounded-2xl bg-brand-soft px-4 py-3 text-lg leading-relaxed text-ink">
              <span className="font-semibold">Hợp với: </span>
              {insight.best_for}
            </p>
          )}
        </section>
      )}

      {/* F1: TuTin đọc đánh giá của người mua, agent gắn nhãn đáng ngờ, code tính điểm sau lọc */}
      {/* Chưa đủ dữ liệu mà chưa đọc được đánh giá nào: ô này chỉ lặp lại "chưa đọc được", bỏ đi cho gọn */}
      {ri?.checked && !(result.verdict === "chua_du_du_lieu" && !ri.read) && (
        <section aria-label="Đánh giá của người mua" className={`${cardFlat} flex flex-col gap-3 p-5`}>
          <h2 className="text-lg font-extrabold text-ink">Đánh giá của người mua</h2>
          <p className="text-lg leading-relaxed text-ink">
            {ri.checked}
            <Refs ids={ri.source_ids} order={order} onJump={openSources} />
          </p>
          {ri.flagged && ri.flagged.length > 0 && (
            <div className="flex flex-col gap-2.5">
              <h3 className="text-base font-semibold text-wait">Đánh giá đáng ngờ</h3>
              <ul className="flex flex-col gap-2.5">
                {ri.flagged.map((f, i) => (
                  <li key={i} className="rounded-2xl bg-wait-soft px-4 py-3 text-base leading-relaxed text-ink">
                    <span className="font-semibold">“{f.quote}”</span>
                    <span className="mt-0.5 block text-ink-2">{f.why}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {/* Điểm gắn module Thử đồ (B) – docs/02 mục 14.3: ngay dưới 3 lý do */}
      {tryOn && isTryOnCategory(p.category) && <TryOnEntry result={result} checkId={checkId} />}

      {/* Dấu hiệu đáng ngờ */}
      {result.scam_signals.length > 0 && (
        <section className="rounded-lg bg-wait-soft p-5">
          <h2 className="flex items-center gap-2 text-lg font-bold text-wait">
            <IconAlert className="size-5" /> Dấu hiệu đáng ngờ
          </h2>
          <ul className="mt-3 flex flex-col gap-3">
            {result.scam_signals.map((s, i) => (
              <li key={i} className="flex items-start gap-3 text-base leading-relaxed text-ink">
                <span className={`mt-0.5 shrink-0 rounded-full px-2.5 py-0.5 text-sm font-bold ${SEVERITY_UI[s.severity].cls}`}>{SEVERITY_UI[s.severity].label}</span>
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

      {/* F2: hỏi tiếp về món vừa kiểm (cần id lượt kiểm để server lấy bằng chứng 24 giờ) */}
      {checkId && <Followup checkId={checkId} onRecheck={onRecheck} gemini={gemini} />}

      {/* Phần mở rộng */}
      {hasMore && (
        <div className={`${cardFlat} px-5`}>
          {result.cheaper.length > 0 && (
            <Section title={p.price ? "Chỗ mua rẻ hơn mà uy tín" : "Nơi mua uy tín"} defaultOpen>
              <ul className="-mx-3 flex flex-col gap-1">
                {result.cheaper.map((c) => {
                  const save = p.price && p.price.vnd > c.price.vnd ? p.price.vnd - c.price.vnd : 0;
                  const note = [trustNote(c.trust_reason, TIER_LABEL[c.tier]), at(c.source_id) && `giá lúc ${at(c.source_id)}`, c.price.variant]
                    .filter(Boolean)
                    .join(" · ");
                  return (
                    <li key={c.url} className={`flex gap-3 px-3 py-4 ${c === best ? "rounded-2xl bg-brand-soft" : ""}`}>
                      <span className={`mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl text-base font-extrabold ${c === best ? "bg-navy text-white" : "bg-surface-alt text-ink"}`}>
                        {result.cheaper.indexOf(c) + 1}
                      </span>
                      <div className="flex min-w-0 flex-1 flex-col gap-1">
                        <div className="flex items-baseline justify-between gap-4">
                          <p className="min-w-0 text-lg font-bold text-ink">{c.seller}</p>
                          <p className="shrink-0 text-lg font-extrabold tabular-nums text-ink">{vnd(c.price.vnd)}</p>
                        </div>
                        <div className="flex items-baseline justify-between gap-4 text-base">
                          <p className="min-w-0 text-ink-2">{TIER_LABEL[c.tier]}</p>
                          {save > 0 && <p className="shrink-0 font-bold tabular-nums text-go">rẻ hơn {vnd(save)}</p>}
                        </div>
                        {note && <p className="text-base text-ink-3">{note}</p>}
                        <a href={c.url} target="_blank" rel="noopener noreferrer" className={`${btn.quiet} self-start text-base`}>
                          Mở trang {c.seller} <IconExternal className="size-4" />
                        </a>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </Section>
          )}

          {ri && (ri.on_platform || ri.independent_summary) && (
            <Section title="Review nói gì">
              <p className="text-lg leading-relaxed text-ink">
                {[ri.on_platform && `Trên sàn ${ri.on_platform}`, ri.independent_summary].filter(Boolean).join(" · ")}
                <Refs ids={ri.source_ids} order={order} onJump={openSources} />
              </p>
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
                      className="inline-flex min-h-12 shrink-0 items-center gap-1.5 rounded-full bg-surface-alt px-4 text-base font-bold text-ink transition-colors hover:bg-line"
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
                  <li key={s.id} id={`nguon-${i + 1}`} className="flex scroll-mt-28 gap-3 text-base leading-relaxed lg:scroll-mt-6">
                    <span className="mt-0.5 inline-flex min-h-7 min-w-7 shrink-0 items-center justify-center rounded-lg bg-surface-alt px-1.5 font-mono text-sm font-bold text-brand-ink">{i + 1}</span>
                    <span className="min-w-0">
                      {/^https?:\/\//i.test(s.url) ? (
                        <a href={s.url} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-ink underline decoration-brand/30 underline-offset-4 hover:decoration-brand">
                          {s.title}
                        </a>
                      ) : (
                        // Nguồn không phải trang web (chữ đọc từ ảnh bạn gửi, F4): không có link để mở.
                        <span className="font-semibold text-brand-ink">{s.title}</span>
                      )}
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

/** Lý do tin được bỏ phần trùng nhãn mức người bán in ngay trên ("Nhà bán lẻ lớn uy tín" dưới "Nhà bán lẻ lớn"). */
function trustNote(reason: string, tierLabel: string): string | undefined {
  const r = reason.trim();
  if (!r.toLowerCase().startsWith(tierLabel.toLowerCase())) return r || undefined;
  const rest = r.slice(tierLabel.length).replace(/^[\s,.;:–-]+/, "");
  // Phần còn lại chỉ là chữ đệm ("uy tín", "lớn") → bỏ; còn chi tiết ("4,9★ / 300 đánh giá") thì giữ cả câu.
  return rest.length >= 8 ? r : undefined;
}

function stripLabel(headline: string, label: string): string {
  const h = headline.trim();
  if (!h.toLowerCase().startsWith(label.toLowerCase())) return h;
  const rest = h.slice(label.length).replace(/^\s*[:\-–—,.]\s*/, "");
  return rest && rest !== h.slice(label.length) ? rest.charAt(0).toUpperCase() + rest.slice(1) : h;
}
