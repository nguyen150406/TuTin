"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { detectPlatform, PLATFORM_LABEL } from "@/lib/ui/check-state";
import { EXAMPLES, WARM_EXAMPLES } from "@/lib/ui/examples";
import { compressImage, dataUriBytes, ImageError } from "@/lib/ui/image";
import type { CaseExtra } from "@/lib/ui/use-check";
import { IconArrowRight, IconArrowUpRight, IconBox, IconChat, IconCheck, IconClock, IconDocCheck, IconImage, IconLock, IconSearch, IconSend, IconShield, IconTag, IconUsers, IconWallet, IconX } from "./icons";
import { PersonalTiles } from "./personal/on-device";
import { illoFor } from "./illos";
import { AfterSalesForm, PaymentForm } from "./protect-form";
import { btn } from "./ui";
import { VoiceButton } from "./voice";

// Trang chủ "Xanh tin cậy": dải đầu trang chuyển màu xanh (tiêu đề + chọn việc), thẻ nhập trắng nổi đè lên mép dải,
// bên dưới là lưới "Thử ngay" dạng bento và 3 cam kết. Desktop: tiêu đề trái, thẻ nhập phải ngay trong dải.

export type HomeTab = "mua" | "chuyen_tien" | "doi_tra";

const TABS: { id: HomeTab; label: string; icon: typeof IconTag }[] = [
  { id: "mua", label: "Mua hàng", icon: IconTag },
  { id: "chuyen_tien", label: "Chuyển tiền", icon: IconSend },
  { id: "doi_tra", label: "Đổi trả", icon: IconBox },
];

const PRODUCT_PROMISES = [
  { icon: IconSearch, title: "So giá ở nơi bán thật", text: "Đối chiếu Tiki, FPT Shop, CellphoneS, Thế Giới Di Động." },
  { icon: IconShield, title: "Lọc đánh giá ảo", text: "Đọc đánh giá người mua, chỉ ra đánh giá đáng ngờ và điểm còn lại." },
  { icon: IconChat, title: "Hỏi thêm, câu nào cũng có nguồn", text: "Hỏi tiếp về món vừa kiểm: bảo hành, mua ở đâu, có mẫu rẻ hơn không." },
  { icon: IconWallet, title: "Vừa túi tiền, đúng size", text: "Nói món đó còn vừa ngân sách tháng không, gợi ý size theo số đo của bạn." },
];

const PROTECT_PROMISES = [
  { icon: IconShield, title: "Che thông tin nhạy cảm", text: "Số tài khoản, SĐT, mã bí mật được che trước khi xử lý." },
  { icon: IconDocCheck, title: "Mọi dấu hiệu đều có căn cứ", text: "Trích dẫn đúng câu trong tin nhắn hoặc quy định đối chiếu." },
  { icon: IconUsers, title: "Báo người thân khi bạn bấm", text: "Chỉ gửi cho người đã đồng ý nhận cảnh báo." },
];

/** Tiêu đề chia 3 phần để tô màu cụm nhấn (pre + hi + post). */
const COPY: Record<HomeTab, { pre: string; hi: string; post: string; lead: string; foot: string }> = {
  mua: {
    pre: "Kiểm trước khi mua, khỏi lo ",
    hi: "mua nhầm.",
    post: "",
    lead: "Dán link hoặc gõ tên món. TuTin xem có nên mua không, và mua ở đâu rẻ mà uy tín.",
    foot: "Thường xong trong 10–20 giây. Không cần đăng nhập.",
  },
  chuyen_tien: {
    pre: "Kiểm tin nhắn và mã QR ",
    hi: "trước khi chuyển tiền.",
    post: "",
    lead: "Dán đoạn chat hoặc thêm ảnh mã QR. TuTin soi dấu hiệu lừa đảo trước khi bạn bấm chuyển.",
    foot: "TuTin không chuyển tiền, không chặn giao dịch và không truy cập tài khoản ngân hàng của bạn.",
  },
  doi_tra: {
    pre: "Hàng nhận bị ",
    hi: "sai, lỗi hoặc thiếu",
    post: " món?",
    lead: "Kể lại bạn đặt gì và nhận được gì. TuTin chỉ ra chỗ lệch, bằng chứng cần giữ và soạn sẵn khiếu nại.",
    foot: "Bản nháp do bạn tự đọc lại và gửi trong ứng dụng sàn.",
  },
};

const LEAD_WITH_IMAGE = "Dán link, gõ tên món hoặc gửi ảnh chụp livestream. TuTin xem có nên mua không, và mua ở đâu rẻ mà uy tín.";

/** Trang chủ có 3 việc. Tab "Mua hàng" giữ nguyên luồng thẩm định; hai tab còn lại qua Orchestrator bảo vệ. */
export function Home({
  onSubmit,
  onCase,
  initial = "",
  initialTab = "mua",
  header,
  imageInput = false,
  family = false,
}: {
  onSubmit: (input: string, image?: string) => void;
  onCase?: (input: string, extra: CaseExtra) => void;
  initial?: string;
  initialTab?: HomeTab;
  /** Đầu trang chung (AppHeader tone="dark"), hiển thị trên nền xanh đậm. */
  header?: ReactNode;
  /** Cho gửi ảnh chụp màn hình (F4) – chỉ khi server chạy Gemini. */
  imageInput?: boolean;
  /** Máy chủ gửi được email cho người thân → hiện thẻ "Người thân nhận cảnh báo" (không thì là lối cụt). */
  family?: boolean;
}) {
  const [tab, setTab] = useState<HomeTab>(initialTab);
  const effectiveTab: HomeTab = onCase ? tab : "mua";
  const copy = COPY[effectiveTab];
  const promises = effectiveTab === "mua" ? PRODUCT_PROMISES : PROTECT_PROMISES;

  return (
    <section className="flex flex-1 flex-col">
      <div className="relative">
        <div aria-hidden className="bg-hero absolute inset-x-0 top-0 bottom-24 overflow-hidden rounded-b-[2.25rem] lg:bottom-0 lg:rounded-b-[3rem]">
          <span className="rings -right-28 -top-24 w-[24rem] lg:right-[38%] lg:-top-40 lg:w-[44rem]" />
        </div>
        <div className="relative mx-auto w-full max-w-6xl px-4 pt-3 sm:px-6 sm:pt-5 lg:pb-16">
          {header}
          <div className="mt-5 grid gap-6 lg:mt-12 lg:grid-cols-12 lg:items-center lg:gap-14">
            <div className="flex flex-col gap-4 text-white lg:col-span-6">
              <h1 className="text-[2rem] font-extrabold leading-[1.15] tracking-[-0.035em] sm:text-[2.5rem] lg:text-[3.5rem] lg:leading-[1.06] lg:tracking-[-0.04em]">
                {copy.pre}
                <span className="text-sky">{copy.hi}</span>
                {copy.post}
              </h1>
              <p className="max-w-[42ch] text-lg leading-relaxed text-white/85">{effectiveTab === "mua" && imageInput ? LEAD_WITH_IMAGE : copy.lead}</p>
            </div>
            <div className="lg:col-span-6">
              {/* Thẻ nhập: ba việc là tab gắn ở đầu thẻ (khác kiểu công tắc Người mua | Người bán ở đầu trang). */}
              <div data-slot="the-nhap" className="overflow-hidden rounded-lg bg-surface shadow-card">
                {onCase && (
                  <div role="tablist" aria-label="Bạn cần TuTin giúp việc gì" className="grid grid-cols-3 border-b border-line">
                    {TABS.map((t) => {
                      const active = effectiveTab === t.id;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => setTab(t.id)}
                          className={`relative flex min-h-14 items-center justify-center gap-2 px-2 text-base font-bold transition-colors ${
                            active ? "text-brand-ink" : "text-ink-3 hover:bg-surface-alt hover:text-ink"
                          }`}
                        >
                          <t.icon className="size-5 shrink-0 max-[429px]:hidden" />
                          <span className="text-center leading-tight">{t.label}</span>
                          {active && <span aria-hidden className="absolute inset-x-3 bottom-0 h-[3px] rounded-full bg-brand" />}
                        </button>
                      );
                    })}
                  </div>
                )}
                <div className="p-4 sm:p-6">
                  {effectiveTab === "mua" || !onCase ? (
                    <ProductHome onSubmit={onSubmit} initial={initial} imageInput={imageInput} />
                  ) : effectiveTab === "chuyen_tien" ? (
                    <PaymentForm onSubmit={onCase} gemini={imageInput} />
                  ) : (
                    <AfterSalesForm onSubmit={onCase} gemini={imageInput} />
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-4 pb-16 pt-4 sm:px-6 lg:pt-8">
        {effectiveTab === "mua" ? (
          <ul aria-label="Cam kết" className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-sm font-semibold text-ink-3 lg:justify-start">
            <li className="flex items-center gap-1.5">
              <IconClock className="size-4" /> 10–20 giây
            </li>
            <li className="flex items-center gap-1.5">
              <IconLock className="size-4" /> Không cần đăng nhập
            </li>
            <li className="flex items-center gap-1.5">
              <IconCheck className="size-4" /> Có nguồn
            </li>
          </ul>
        ) : (
          <p className="text-base leading-relaxed text-ink-3">{copy.foot}</p>
        )}

        {effectiveTab === "mua" && (
          <section aria-labelledby="cua-ban" className="flex flex-col gap-3">
            <h2 id="cua-ban" className="text-xl font-extrabold tracking-[-0.02em] text-ink">
              Của bạn
            </h2>
            <PersonalTiles />
          </section>
        )}

        {effectiveTab === "mua" && <Examples onPick={onSubmit} />}

        <div className="flex flex-col gap-3">
          <h2 className="text-xl font-extrabold tracking-[-0.02em] text-ink">TuTin làm gì khi bạn bấm Kiểm tra</h2>
          <ol className={`grid rounded-lg bg-surface px-4 shadow-card max-lg:divide-y max-lg:divide-line lg:divide-x lg:divide-line lg:px-0 lg:py-2 ${promises.length > 3 ? "lg:grid-cols-4" : "lg:grid-cols-3"}`}>
            {promises.map((s) => (
              <li key={s.title} className="flex items-start gap-3.5 py-4 lg:px-6">
                <span className="mt-0.5 flex size-11 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand">
                  <s.icon className="size-5" />
                </span>
                <div className="min-w-0">
                  <p className="text-lg font-bold leading-snug text-ink">{s.title}</p>
                  <p className="mt-0.5 text-base leading-relaxed text-ink-2">{s.text}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>

        {onCase && family && (
          <Link href="/nguoi-than" className="group flex items-center gap-4 rounded-lg bg-hero p-5 text-white shadow-card lg:max-w-xl">
            <span className="min-w-0 flex-1">
              <span className="block text-lg font-extrabold">Người thân nhận cảnh báo</span>
              <span className="mt-0.5 block text-base text-white/80">Mời con cháu nhận email khi bạn gặp tin nhắn đáng ngờ.</span>
            </span>
            <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-sky text-navy transition-transform group-hover:translate-x-0.5">
              <IconArrowRight className="size-5" />
            </span>
          </Link>
        )}
      </div>
    </section>
  );
}

function ProductHome({ onSubmit, initial = "", imageInput = false }: { onSubmit: (input: string, image?: string) => void; initial?: string; imageInput?: boolean }) {
  const [text, setText] = useState(initial);
  const [voiceError, setVoiceError] = useState<string>();
  /** Ảnh chụp màn hình đã nén (data URI), chỉ ở trên máy tới khi bấm Kiểm tra. */
  const [image, setImage] = useState<string>();
  const [reading, setReading] = useState(false);
  const platform = detectPlatform(text);
  const ready = (text.trim().length > 0 || Boolean(image)) && !reading;
  const submit = () => {
    const v = text.trim();
    if (ready) onSubmit(v, image);
  };
  const attach = async (file: Blob | null | undefined) => {
    if (!file) return;
    setReading(true);
    setVoiceError(undefined);
    try {
      setImage(await compressImage(file));
    } catch (e) {
      setVoiceError(e instanceof ImageError ? e.message : "Trình duyệt chưa đọc được ảnh này.");
    } finally {
      setReading(false);
    }
  };
  const paste = async () => {
    try {
      const t = (await navigator.clipboard.readText()).trim();
      if (t) setText(t);
    } catch {
      setVoiceError("Trình duyệt chưa cho đọc bộ nhớ tạm. Bạn nhấn giữ vào ô và chọn Dán nhé.");
    }
  };

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <label htmlFor="check-input" className="text-base font-bold text-ink-3">
        {imageInput ? "Link, tên món hoặc ảnh chụp màn hình" : "Link sản phẩm hoặc tên món hàng"}
      </label>
      <textarea
        id="check-input"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onPaste={(e) => {
          // Dán ảnh chụp màn hình thẳng vào ô (máy tính, một số điện thoại).
          if (!imageInput) return;
          const file = [...e.clipboardData.items].find((i) => i.kind === "file" && i.type.startsWith("image/"))?.getAsFile();
          if (file) {
            e.preventDefault();
            void attach(file);
          }
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            submit();
          }
        }}
        rows={3}
        autoFocus
        placeholder={image ? "Hỏi thêm nếu cần, vd: shop này có đáng tin không" : "Dán link Shopee, TikTok Shop, Lazada, Tiki… hoặc gõ tên món"}
        className="w-full resize-none rounded-2xl border-2 border-transparent bg-paper px-4 py-3 text-lg leading-relaxed text-ink placeholder:text-[#8fa1ba] transition-[border-color,box-shadow,background-color] duration-150 focus:border-brand focus:bg-surface focus:shadow-[0_0_0_4px_rgb(73_136_196_/_0.22)] focus:outline-none"
      />

      {image && (
        <div className="flex items-center gap-3 rounded-2xl bg-brand-soft p-2.5 pr-2">
          {/* eslint-disable-next-line @next/next/no-img-element -- ảnh data URI trên máy, không qua next/image */}
          <img src={image} alt="Ảnh chụp màn hình bạn chọn" className="h-20 w-14 shrink-0 rounded-lg bg-white object-cover ring-1 ring-line" />
          <div className="min-w-0 flex-1">
            <p className="text-base font-bold text-brand-ink">Ảnh chụp · {Math.max(1, Math.round(dataUriBytes(image) / 1024))} KB</p>
            <p className="text-sm leading-snug text-ink-2">Ảnh được gửi cho Google Gemini để đọc, TuTin không lưu ảnh.</p>
          </div>
          <button type="button" onClick={() => setImage(undefined)} aria-label="Bỏ ảnh" className="flex size-12 shrink-0 items-center justify-center rounded-full text-ink-2 transition-colors hover:bg-white hover:text-ink">
            <IconX className="size-5" />
          </button>
        </div>
      )}

      <p className="min-h-0 text-base empty:hidden" aria-live="polite">
        {image && !platform ? (
          <span className="inline-flex items-center gap-1.5 py-1 font-semibold text-ink-2">
            <IconImage className="size-4" />
            Đọc ảnh rồi tìm nơi bán
          </span>
        ) : platform ? (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-soft px-3 py-1.5 font-bold text-brand-ink">
            <IconCheck className="size-4" />
            {PLATFORM_LABEL[platform]}
          </span>
        ) : text.trim() && !/https?:\/\//i.test(text) ? (
          <span className="inline-flex items-center gap-1.5 py-1 font-semibold text-ink-2">
            <IconSearch className="size-4" />
            Tìm theo tên
          </span>
        ) : null}
      </p>

      <div className="flex flex-wrap items-center gap-2">
        <VoiceButton onText={(t) => setText(t)} onError={setVoiceError} />
        <button type="button" onClick={paste} className="inline-flex min-h-13 items-center rounded-full bg-surface-alt px-4 text-base font-bold text-ink transition-colors hover:bg-line">
          Dán link
        </button>
        {imageInput && (
          <label className="inline-flex min-h-13 cursor-pointer items-center gap-2 rounded-full bg-surface-alt px-4 text-base font-bold text-ink transition-colors hover:bg-line has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand">
            <IconImage className="size-5" />
            {reading ? "Đang nén ảnh…" : image ? "Đổi ảnh" : "Ảnh chụp"}
            <input
              type="file"
              accept="image/*"
              className="sr-only"
              onChange={(e) => {
                const input = e.currentTarget;
                void attach(input.files?.[0]).finally(() => (input.value = ""));
              }}
            />
          </label>
        )}
        <button type="submit" disabled={!ready} className={`${btn.primary} flex-1 whitespace-nowrap max-sm:basis-full`}>
          Kiểm tra
          <IconArrowRight className="size-5" />
        </button>
      </div>

      {voiceError && (
        <p role="status" className="rounded-2xl bg-wait-soft px-4 py-3 text-base leading-relaxed text-wait">
          {voiceError}
        </p>
      )}
    </form>
  );
}

/** Ví dụ Thử nhanh dạng bento – trang chủ (đủ 4) và màn lỗi hết lượt / quá tải (`ready`: chỉ ví dụ có sẵn kết quả, docs/03 mục 4). */
export function Examples({ onPick, ready = false }: { onPick: (url: string) => void; ready?: boolean }) {
  const list = ready ? WARM_EXAMPLES : EXAMPLES;
  const bento = !ready && list.length === 4;
  return (
    <div className="flex flex-col gap-3">
      <h2 className="text-xl font-extrabold tracking-[-0.02em] text-ink">{ready ? "Chưa có link? Thử một món" : "Thử ngay"}</h2>
      <ul className="grid grid-cols-2 gap-2.5 lg:grid-cols-4 lg:gap-3.5">
        {list.map((ex, i) => {
          const Illo = illoFor(ex.label);
          const big = bento && i === 0;
          const wide = bento && i === 3;
          return (
            <li key={ex.url} className={big ? "row-span-2 lg:row-span-1" : wide ? "col-span-2 lg:col-span-1" : ""}>
              <button
                type="button"
                onClick={() => onPick(ex.url)}
                className={`group relative flex h-full w-full overflow-hidden rounded-lg p-4 text-left shadow-card transition-transform duration-150 hover:-translate-y-0.5 ${
                  big ? "min-h-64 flex-col bg-gradient-to-b from-brand-soft to-sky lg:min-h-56" : wide ? "min-h-28 flex-row items-center gap-4 bg-hero text-white lg:min-h-56 lg:flex-col lg:items-start lg:gap-0" : "min-h-32 flex-col bg-surface lg:min-h-56"
                }`}
              >
                {big && <span className="self-start rounded-full bg-navy max-sm:mt-10 sm:mr-10 px-2.5 py-1 text-xs font-extrabold text-white">So giá nơi uy tín</span>}
                <Illo className={big ? "my-auto size-28 self-center lg:size-24" : wide ? "size-14 shrink-0 rounded-2xl bg-white/90 p-1.5 lg:my-auto lg:size-20 lg:self-center" : "size-12 lg:my-auto lg:size-20 lg:self-center"} />
                <span className={`min-w-0 text-base font-bold leading-snug ${wide ? "flex-1 pr-8 lg:mt-2 lg:flex-none lg:pr-0" : "mt-2 pr-6 lg:pr-0"}`}>{ex.label}</span>
                <span
                  aria-hidden
                  className={`absolute right-3 top-3 flex size-9 items-center justify-center rounded-full transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 ${wide ? "bg-sky text-navy" : "bg-white text-navy shadow-card"}`}
                >
                  <IconArrowUpRight className="size-4" />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
