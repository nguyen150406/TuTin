"use client";

import Link from "next/link";
import { useState } from "react";
import { detectPlatform, PLATFORM_LABEL } from "@/lib/ui/check-state";
import { EXAMPLES, WARM_EXAMPLES } from "@/lib/ui/examples";
import type { CaseExtra } from "@/lib/ui/use-check";
import { IconArrowRight, IconBox, IconCheck, IconChevron, IconDocCheck, IconLink, IconSearch, IconShield, IconTag, IconUsers } from "./icons";
import { AfterSalesForm, PaymentForm } from "./protect-form";
import { btn, cardFlat } from "./ui";
import { VoiceButton } from "./voice";

// Trang chủ "Báo Tiêu Dùng": desktop chia 2 cột bất đối xứng (5/7) có đường kẻ biên tập;
// mobile xếp dọc gọn với dải 3 tab ≥ 48px và vùng nhập nằm ngay đầu màn.

export type HomeTab = "mua" | "chuyen_tien" | "doi_tra";

const TABS: { id: HomeTab; label: string; hint: string; icon: typeof IconTag }[] = [
  { id: "mua", label: "Mua hàng", hint: "So giá nơi uy tín & soi shop", icon: IconTag },
  { id: "chuyen_tien", label: "Chuyển tiền", hint: "Đọc tin nhắn & ảnh mã QR", icon: IconShield },
  { id: "doi_tra", label: "Đổi trả", hint: "Đối chiếu lỗi & soạn khiếu nại", icon: IconBox },
];

const PRODUCT_PROMISES = [
  { icon: IconSearch, title: "So giá ở nơi bán thật", text: "Đối chiếu Tiki, FPT Shop, CellphoneS, Thế Giới Di Động." },
  { icon: IconShield, title: "Soi dấu hiệu đáng ngờ", text: "Kiểm tra theo quy tắc rõ ràng, không suy đoán." },
  { icon: IconDocCheck, title: "Chỉ nói khi có nguồn", text: "Mỗi lý do đều gắn số nguồn bấm mở được." },
];

const PROTECT_PROMISES = [
  { icon: IconShield, title: "Che thông tin nhạy cảm", text: "Số tài khoản, SĐT, mã bí mật được che trước khi xử lý." },
  { icon: IconDocCheck, title: "Mọi dấu hiệu đều có căn cứ", text: "Trích dẫn đúng câu trong tin nhắn hoặc quy định đối chiếu." },
  { icon: IconUsers, title: "Báo người thân khi bạn bấm", text: "Chỉ gửi cho người đã đồng ý nhận cảnh báo." },
];

const COPY: Record<HomeTab, { title: string; lead: string; foot: string }> = {
  mua: {
    title: "Đừng để mua nhầm trước khi kịp kiểm tra.",
    lead: "Dán link hoặc gõ tên món. TuTin xem giúp có nên mua không, và mua ở đâu rẻ mà uy tín.",
    foot: "Thường xong trong 10–20 giây. Không cần đăng nhập.",
  },
  chuyen_tien: {
    title: "Kiểm kỹ tin nhắn và mã QR trước khi chuyển tiền.",
    lead: "Dán đoạn chat hoặc thêm ảnh mã QR. TuTin soi dấu hiệu lừa đảo trước khi bạn bấm chuyển.",
    foot: "TuTin không chuyển tiền, không chặn giao dịch và không truy cập tài khoản ngân hàng của bạn.",
  },
  doi_tra: {
    title: "Hàng nhận bị sai, bị lỗi hoặc thiếu món?",
    lead: "Kể lại bạn đặt gì và nhận được gì. TuTin chỉ ra chỗ lệch, bằng chứng cần giữ và soạn sẵn khiếu nại.",
    foot: "Bản nháp do bạn tự đọc lại và gửi trong ứng dụng sàn.",
  },
};

/** Trang chủ có 3 việc. Tab "Mua hàng" giữ nguyên luồng thẩm định; hai tab còn lại qua Orchestrator bảo vệ. */
export function Home({ onSubmit, onCase, initial = "", initialTab = "mua" }: { onSubmit: (input: string) => void; onCase?: (input: string, extra: CaseExtra) => void; initial?: string; initialTab?: HomeTab }) {
  const [tab, setTab] = useState<HomeTab>(initialTab);
  const effectiveTab: HomeTab = onCase ? tab : "mua";
  const copy = COPY[effectiveTab];
  const promises = effectiveTab === "mua" ? PRODUCT_PROMISES : PROTECT_PROMISES;

  return (
    <section className="flex flex-col gap-6 lg:grid lg:grid-cols-12 lg:items-start lg:gap-0">
      {/* Cột trái (Desktop): luận điểm biên tập + chỉ mục 3 việc + liên kết người thân */}
      <div className="flex flex-col gap-5 lg:col-span-5 lg:border-r lg:border-line lg:pr-8">
        {onCase && (
          <div role="tablist" aria-label="Bạn cần TuTin giúp việc gì" className="grid grid-cols-3 overflow-hidden rounded-md border border-line-strong bg-surface-alt lg:hidden">
            {TABS.map((t) => {
              const active = effectiveTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTab(t.id)}
                  className={`flex min-h-13 items-center justify-center gap-1.5 border-b-[3px] px-1.5 text-base font-bold transition-colors ${
                    active ? "border-accent bg-surface text-ink" : "border-transparent text-ink-2 hover:text-ink"
                  }`}
                >
                  <t.icon className="hidden size-4 shrink-0 sm:inline" />
                  <span className="whitespace-nowrap">{t.label}</span>
                </button>
              );
            })}
          </div>
        )}

        <div className="flex flex-col gap-3">
          <h1 className="font-serif text-[2rem] font-semibold leading-[1.18] tracking-[-0.02em] text-ink sm:text-[2.375rem]">{copy.title}</h1>
          <p className="max-w-[38ch] text-lg leading-relaxed text-ink-2">{copy.lead}</p>
        </div>

        {onCase && (
          <div role="tablist" aria-label="Chọn việc cần kiểm tra" className="hidden border-t border-ink lg:flex lg:flex-col">
            {TABS.map((t) => {
              const active = effectiveTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTab(t.id)}
                  className={`flex min-h-14 w-full items-center justify-between gap-3 border-b px-3 py-3 text-left transition-colors ${
                    active ? "border-b-2 border-accent bg-surface-alt text-ink" : "border-line text-ink-2 hover:bg-surface-alt/60 hover:text-ink"
                  }`}
                >
                  <span className="flex shrink-0 items-center gap-2.5 whitespace-nowrap text-lg font-bold">
                    <t.icon className={`size-5 shrink-0 ${active ? "text-accent" : "text-ink-3"}`} />
                    {t.label}
                  </span>
                  <span className="text-right text-base text-ink-3">{t.hint}</span>
                </button>
              );
            })}
          </div>
        )}

        <div className="hidden flex-col gap-3 border-t border-line pt-4 lg:flex">
          <p className="text-base leading-relaxed text-ink-3">{copy.foot}</p>
          {onCase && (
            <Link href="/nguoi-than" className={`${btn.quiet} self-start text-lg`}>
              <IconUsers className="size-5" /> Người thân nhận cảnh báo
            </Link>
          )}
        </div>
      </div>

      {/* Cột phải (Desktop) / Thân chính (Mobile): tờ làm việc trắng */}
      <div className="flex flex-col gap-7 lg:col-span-7 lg:pl-8">
        <div className="rounded-lg border border-line-strong bg-surface p-4 sm:p-6">
          {effectiveTab === "mua" || !onCase ? (
            <ProductHome onSubmit={onSubmit} initial={initial} />
          ) : effectiveTab === "chuyen_tien" ? (
            <PaymentForm onSubmit={onCase} />
          ) : (
            <AfterSalesForm onSubmit={onCase} />
          )}
        </div>

        {effectiveTab === "mua" && <Examples onPick={onSubmit} />}

        <div className="flex flex-col gap-4 border-t border-line pt-5">
          <h2 className="text-lg font-bold text-ink">TuTin làm gì khi bạn bấm Kiểm tra</h2>
          <ol className="flex flex-col divide-y divide-line border-y border-line bg-surface px-4 rounded-lg">
            {promises.map((s) => (
              <li key={s.title} className="flex items-start gap-3.5 py-4">
                <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-md border border-line bg-paper text-brand">
                  <s.icon className="size-5" />
                </span>
                <div className="min-w-0">
                  <p className="text-lg font-bold leading-snug text-ink">{s.title}</p>
                  <p className="mt-0.5 text-base leading-relaxed text-ink-2">{s.text}</p>
                </div>
              </li>
            ))}
          </ol>
          <div className="flex flex-col gap-2 lg:hidden">
            <p className="text-base leading-relaxed text-ink-3">{copy.foot}</p>
            {onCase && (
              <Link href="/nguoi-than" className={`${btn.quiet} self-start text-lg`}>
                <IconUsers className="size-5" /> Người thân nhận cảnh báo
              </Link>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

function ProductHome({ onSubmit, initial = "" }: { onSubmit: (input: string) => void; initial?: string }) {
  const [text, setText] = useState(initial);
  const [voiceError, setVoiceError] = useState<string>();
  const platform = detectPlatform(text);
  const submit = () => {
    const v = text.trim();
    if (v) onSubmit(v);
  };

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <div className="flex flex-col gap-2">
        <label htmlFor="check-input" className="text-base font-bold text-ink">
          Link sản phẩm hoặc tên món hàng
        </label>
        <textarea
          id="check-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              submit();
            }
          }}
          rows={4}
          autoFocus
          placeholder="Dán link Shopee, TikTok Shop, Lazada, Tiki… hoặc gõ tên món"
          className="w-full resize-none rounded-md border border-line-strong bg-paper px-4 py-3 text-lg leading-relaxed text-ink placeholder:text-ink-3 transition-[border-color,box-shadow,background-color] duration-150 focus:border-brand focus:bg-surface focus:shadow-[0_0_0_3px_rgb(22_42_69_/_0.14)] focus:outline-none"
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <VoiceButton onText={(t) => setText(t)} onError={setVoiceError} />
        <span className="mr-auto text-base text-ink-3 empty:hidden" aria-live="polite">
          {platform ? (
            <span className="inline-flex items-center gap-1.5 rounded-md border border-brand/20 bg-brand-soft px-3 py-1.5 font-semibold text-brand-ink">
              <IconCheck className="size-4" />
              {PLATFORM_LABEL[platform]}
            </span>
          ) : text.trim() && !/https?:\/\//i.test(text) ? (
            <span className="inline-flex items-center gap-1.5 py-1 text-ink-2">
              <IconSearch className="size-4" />
              Tìm theo tên
            </span>
          ) : null}
        </span>
        <button type="submit" disabled={!text.trim()} className={`${btn.primary} max-sm:w-full`}>
          Kiểm tra
          <IconArrowRight className="size-5" />
        </button>
      </div>

      {voiceError && (
        <p role="status" className="rounded-md border border-wait-line bg-wait-soft px-4 py-3 text-base leading-relaxed text-wait">
          {voiceError}
        </p>
      )}
    </form>
  );
}

/** Ví dụ Thử nhanh – trang chủ (đủ 3) và màn lỗi hết lượt / quá tải (`ready`: chỉ ví dụ có sẵn kết quả, docs/03 mục 4). */
export function Examples({ onPick, ready = false }: { onPick: (url: string) => void; ready?: boolean }) {
  return (
    <div className="flex flex-col gap-3">
      <h2 className="text-lg font-bold text-ink">{ready ? "Chưa có link? Thử một món" : "Chưa có link? Thử một món hoặc hỏi tư vấn"}</h2>
      <ul className={`${cardFlat} divide-y divide-line overflow-hidden`}>
        {(ready ? WARM_EXAMPLES : EXAMPLES).map((ex) => (
          <li key={ex.url}>
            <button
              type="button"
              onClick={() => onPick(ex.url)}
              className="group flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-brand-soft focus-visible:bg-brand-soft"
            >
              {ex.advice ? <IconSearch className="size-5 shrink-0 text-ink-3 group-hover:text-brand" /> : <IconLink className="size-5 shrink-0 text-ink-3 group-hover:text-brand" />}
              <span className="min-w-0 flex-1 text-lg text-ink">{ex.label}</span>
              <IconChevron className="size-5 shrink-0 text-ink-3 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-brand" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
