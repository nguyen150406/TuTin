"use client";

import Link from "next/link";
import { useState } from "react";
import { detectPlatform, PLATFORM_LABEL } from "@/lib/ui/check-state";
import { EXAMPLES, WARM_EXAMPLES } from "@/lib/ui/examples";
import type { CaseExtra } from "@/lib/ui/use-check";
import { IconArrowRight, IconBox, IconCheck, IconChevron, IconDocCheck, IconLink, IconSearch, IconShield, IconTag, IconUsers } from "./icons";
import { AfterSalesForm, PaymentForm } from "./protect-form";
import { btn, card, cardFlat } from "./ui";
import { VoiceButton } from "./voice";

// Trang chủ (SAA-39, docs/03 mục 3.1): một ô nhập, một nút, ví dụ "Thử nhanh" (lib/ui/examples.ts),
// và 4 việc TuTin làm (đúng thứ tự runner chạy – lib/agent/runner.ts) để người lần đầu hiểu "agent" làm gì.

const STEPS = [
  { icon: IconSearch, title: "Đọc trang sản phẩm", text: "Tên, giá, đánh giá, người bán." },
  { icon: IconTag, title: "So giá ở nhà bán lẻ lớn", text: "Tìm đúng món đó ở nơi uy tín, xem có rẻ hơn không." },
  { icon: IconShield, title: "Soi dấu hiệu lừa đảo", text: "Hứa chữa bệnh, kéo ra ngoài sàn, giá rẻ bất thường." },
  { icon: IconDocCheck, title: "Kiểm lại từng câu", text: "Câu nào không có nguồn bấm mở được thì bỏ." },
];

export type HomeTab = "mua" | "chuyen_tien" | "doi_tra";

const TABS: { id: HomeTab; label: string; icon: typeof IconTag }[] = [
  { id: "mua", label: "Mua hàng", icon: IconTag },
  { id: "chuyen_tien", label: "Chuyển tiền", icon: IconShield },
  { id: "doi_tra", label: "Đổi trả", icon: IconBox },
];

const PROTECT_STEPS = [
  { icon: IconShield, title: "Che thông tin riêng tư", text: "Số tài khoản, số điện thoại, mã OTP được che trước khi xử lý." },
  { icon: IconSearch, title: "Nhiều trợ lý cùng soi", text: "Thanh toán, lừa đảo, đổi trả, người thân – mỗi trợ lý một việc, chạy song song." },
  { icon: IconDocCheck, title: "Có bằng chứng mới nói", text: "Mỗi dấu hiệu trỏ về câu trong tin nhắn hoặc nguồn chính thức." },
  { icon: IconUsers, title: "Người thân hỗ trợ khi cần", text: "Chỉ báo người thân đã đồng ý, và chỉ khi bạn bấm gửi." },
];

/** Trang chủ có 3 việc. Tab "Mua hàng" là luồng thẩm định có sẵn; hai tab còn lại đi qua Orchestrator (chế độ bảo vệ). */
export function Home({ onSubmit, onCase, initial = "", initialTab = "mua" }: { onSubmit: (input: string) => void; onCase?: (input: string, extra: CaseExtra) => void; initial?: string; initialTab?: HomeTab }) {
  const [tab, setTab] = useState<HomeTab>(initialTab);
  return (
    <section className="flex flex-col gap-7">
      {onCase && (
        <div role="tablist" aria-label="Bạn cần TuTin giúp việc gì" className="grid grid-cols-3 gap-1 rounded-2xl border border-line bg-surface p-1">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className="flex min-h-12 items-center justify-center gap-2 whitespace-nowrap rounded-xl px-2 text-base font-semibold text-ink-2 transition-colors hover:text-ink aria-selected:bg-brand aria-selected:text-white"
            >
              <t.icon className="size-5 shrink-0 max-sm:hidden" />
              {t.label}
            </button>
          ))}
        </div>
      )}
      {tab === "mua" || !onCase ? <ProductHome onSubmit={onSubmit} initial={initial} /> : <ProtectHome tab={tab} onCase={onCase} />}
    </section>
  );
}

function ProtectHome({ tab, onCase }: { tab: Exclude<HomeTab, "mua">; onCase: (input: string, extra: CaseExtra) => void }) {
  return (
    <div className="flex flex-col gap-9">
      <div className="flex flex-col gap-3">
        <h1 className="text-[2rem] font-extrabold leading-[1.15] tracking-[-0.025em] text-ink sm:text-[2.5rem]">{tab === "chuyen_tien" ? "Sắp chuyển tiền?" : "Hàng nhận bị sai, bị lỗi?"}</h1>
        <p className="max-w-[36ch] text-lg leading-relaxed text-ink-2">
          {tab === "chuyen_tien"
            ? "Dán tin nhắn hoặc thêm ảnh mã QR. TuTin soi dấu hiệu lừa đảo trước khi bạn mất tiền."
            : "Kể TuTin nghe bạn đặt gì, nhận gì. TuTin chỉ ra chỗ sai, bằng chứng còn thiếu và soạn sẵn khiếu nại."}
        </p>
      </div>
      {tab === "chuyen_tien" ? <PaymentForm onSubmit={onCase} /> : <AfterSalesForm onSubmit={onCase} />}
      <div className="flex flex-col gap-4">
        <h2 className="text-lg font-bold text-ink">TuTin làm gì khi bạn bấm Kiểm tra</h2>
        <ol className="flex flex-col">
          {PROTECT_STEPS.map((s, i) => (
            <li key={s.title} className="relative flex gap-4 pb-5 last:pb-0">
              {i < PROTECT_STEPS.length - 1 && <span aria-hidden className="absolute left-5 top-11 bottom-1 w-px bg-line-strong" />}
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full border border-line bg-surface text-brand">
                <s.icon className="size-5" />
              </span>
              <div className="min-w-0 pt-1.5">
                <p className="text-lg font-semibold leading-snug text-ink">{s.title}</p>
                <p className="text-base leading-relaxed text-ink-2">{s.text}</p>
              </div>
            </li>
          ))}
        </ol>
        <p className="text-base leading-relaxed text-ink-3">TuTin không chuyển tiền, không chặn giao dịch, không truy cập tài khoản ngân hàng của bạn.</p>
        <Link href="/nguoi-than" className={`${btn.quiet} self-start text-lg`}>
          <IconUsers className="size-5" /> Người thân nhận cảnh báo
        </Link>
      </div>
    </div>
  );
}

function ProductHome({ onSubmit, initial = "" }: { onSubmit: (input: string) => void; initial?: string }) {
  const [text, setText] = useState(initial);
  const [voiceError, setVoiceError] = useState<string>();
  const platform = detectPlatform(text);
  const submit = () => {
    const t = text.trim();
    if (t) onSubmit(t);
  };

  return (
    <section className="flex flex-col gap-9">
      <div className="flex flex-col gap-3">
        <h1 className="text-[2rem] font-extrabold leading-[1.15] tracking-[-0.025em] text-ink sm:text-[2.5rem]">Phân vân món nào?</h1>
        <p className="max-w-[34ch] text-lg leading-relaxed text-ink-2">Dán link hoặc gõ tên món. TuTin xem giúp có nên mua không, và mua ở đâu rẻ mà uy tín.</p>
      </div>

      <form
        className={`${card} flex flex-col p-2 transition-[border-color,box-shadow] duration-150 focus-within:border-brand focus-within:shadow-[0_0_0_4px_rgb(11_93_71_/_0.12),var(--shadow-card)]`}
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <label htmlFor="check-input" className="sr-only">
          Link hoặc tên sản phẩm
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
          rows={3}
          autoFocus
          placeholder="Dán link Shopee, TikTok Shop, Lazada, Tiki… hoặc gõ tên món"
          className="w-full resize-none rounded-xl bg-transparent px-3 pb-2 pt-3 text-lg leading-relaxed text-ink placeholder:text-ink-3 focus:outline-none focus-visible:outline-none"
        />
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-1 pt-2">
          <VoiceButton onText={(t) => setText(t)} onError={setVoiceError} />
          <span className="mr-auto px-2 text-base text-ink-3 empty:hidden sm:empty:block" aria-live="polite">
            {platform ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-soft px-3 py-1 font-semibold text-brand-ink">
                <IconCheck className="size-4" />
                {PLATFORM_LABEL[platform]}
              </span>
            ) : text.trim() && !/https?:\/\//i.test(text) ? (
              <span className="inline-flex items-center gap-1.5 py-1">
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
          <p role="status" className="mx-2 mb-1 mt-2 rounded-xl bg-wait-soft px-3 py-2 text-base leading-relaxed text-wait">
            {voiceError}
          </p>
        )}
      </form>

      <Examples onPick={onSubmit} />

      <div className="flex flex-col gap-4">
        <h2 className="text-lg font-bold text-ink">TuTin làm gì khi bạn bấm Kiểm tra</h2>
        <ol className="flex flex-col">
          {STEPS.map((s, i) => (
            <li key={s.title} className="relative flex gap-4 pb-5 last:pb-0">
              {i < STEPS.length - 1 && <span aria-hidden className="absolute left-5 top-11 bottom-1 w-px bg-line-strong" />}
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full border border-line bg-surface text-brand">
                <s.icon className="size-5" />
              </span>
              <div className="min-w-0 pt-1.5">
                <p className="text-lg font-semibold leading-snug text-ink">{s.title}</p>
                <p className="text-base leading-relaxed text-ink-2">{s.text}</p>
              </div>
            </li>
          ))}
        </ol>
        <p className="text-base leading-relaxed text-ink-3">Thường xong trong 10–20 giây. Không cần đăng nhập.</p>
      </div>
    </section>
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
