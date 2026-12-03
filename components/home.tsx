"use client";

import { useState } from "react";
import { detectPlatform, PLATFORM_LABEL } from "@/lib/ui/check-state";
import { EXAMPLES, WARM_EXAMPLES } from "@/lib/ui/examples";
import { compressImage, dataUriBytes, ImageError } from "@/lib/ui/image";
import type { CaseExtra } from "@/lib/ui/use-check";
import { adviceInput, type HomeSection } from "@/lib/ui/buyer-nav";
import { IconArrowRight, IconArrowUpRight, IconChat, IconCheck, IconClock, IconDocCheck, IconImage, IconLock, IconSearch, IconShield, IconSparkle, IconUsers, IconWallet, IconX } from "./icons";
import { PersonalTiles } from "./personal/on-device";
import { ProfileInUse } from "./personal/profile-in-use";
import { illoFor } from "./illos";
import { AfterSalesForm, PaymentForm } from "./protect-form";
import { btn } from "./ui";
import { VoiceButton } from "./voice";

// Trang chủ người mua (spec 03/12, phương án A): nội dung từng mục của menu trái. Khung, đầu trang, tiêu đề mục do
// BuyerFrame lo; ở đây chỉ còn thẻ nhập và các khối bên dưới của mục đang mở.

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

/** Câu chân dưới form của hai mục bảo vệ. */
const FOOT = {
  chuyen_tien: "TuTin không chuyển tiền, không chặn giao dịch và không truy cập tài khoản ngân hàng của bạn.",
  doi_tra: "Bản nháp do bạn tự đọc lại và gửi trong ứng dụng sàn.",
} as const;

/** Câu mẫu của mục Tư vấn: bấm là chạy ngay. */
const ADVICE_SAMPLES = ["Cần mua tai nghe bluetooth dưới 1 triệu", "Cần mua áo khoác nữ dưới 500k", "Cần mua nồi chiên không dầu cho gia đình 4 người"];

const inputCard = "rounded-lg bg-surface p-4 shadow-card sm:p-6";

/**
 * Nội dung trang chủ theo mục của menu trái (khung BuyerFrame lo đầu trang, menu, tiêu đề mục).
 * Kiểm một món giữ nguyên luồng thẩm định; Tư vấn gửi câu "Cần mua …"; hai mục bảo vệ qua Orchestrator.
 */
export function Home({
  section = "kiem",
  onSubmit,
  onCase,
  initial = "",
  imageInput = false,
}: {
  section?: HomeSection;
  onSubmit: (input: string, image?: string) => void;
  onCase?: (input: string, extra: CaseExtra) => void;
  initial?: string;
  /** Cho gửi ảnh chụp màn hình (F4) – chỉ khi server chạy Gemini. */
  imageInput?: boolean;
  /** Giữ cho tương thích; mục Người thân giờ nằm trong menu trái. */
  family?: boolean;
}) {
  if ((section === "chuyen_tien" || section === "doi_tra") && onCase)
    return (
      <section className="flex flex-col gap-6">
        <div className={inputCard}>{section === "chuyen_tien" ? <PaymentForm onSubmit={onCase} gemini={imageInput} /> : <AfterSalesForm onSubmit={onCase} gemini={imageInput} />}</div>
        <p className="text-base leading-relaxed text-ink-3">{FOOT[section]}</p>
        <Promises items={PROTECT_PROMISES} />
      </section>
    );

  if (section === "tu_van")
    return (
      <section className="flex flex-col gap-8">
        <div className={`${inputCard} flex flex-col gap-4`}>
          <ProfileInUse />
          <ProductHome mode="tu_van" onSubmit={onSubmit} initial={initial} gemini={imageInput} />
        </div>
        <div className="flex flex-col gap-3">
          <h2 className="text-xl font-extrabold tracking-[-0.02em] text-ink">Thử hỏi</h2>
          <ul className="grid gap-2.5 @2xl:grid-cols-3">
            {ADVICE_SAMPLES.map((q) => (
              <li key={q}>
                <button
                  type="button"
                  onClick={() => onSubmit(q)}
                  className="group flex h-full min-h-16 w-full items-center gap-3 rounded-lg bg-surface p-4 text-left shadow-card transition-transform duration-150 hover:-translate-y-0.5"
                >
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand">
                    <IconSparkle className="size-5" />
                  </span>
                  <span className="min-w-0 flex-1 text-lg font-semibold leading-snug text-ink">{q}</span>
                  <IconArrowRight className="size-5 shrink-0 text-ink-3 transition-transform group-hover:translate-x-0.5" />
                </button>
              </li>
            ))}
          </ul>
        </div>
        <section aria-labelledby="cua-ban" className="flex flex-col gap-3">
          <h2 id="cua-ban" className="text-xl font-extrabold tracking-[-0.02em] text-ink">
            Của bạn
          </h2>
          <PersonalTiles />
        </section>
      </section>
    );

  return (
    <section className="flex flex-col gap-8">
      <div className="flex flex-col gap-3">
        <div data-slot="the-nhap" className={inputCard}>
          <ProductHome onSubmit={onSubmit} initial={initial} imageInput={imageInput} gemini={imageInput} />
        </div>
        <ul aria-label="Cam kết" className="flex flex-wrap items-center gap-x-4 gap-y-1 px-1 text-sm font-semibold text-ink-3">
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
      </div>

      <section aria-labelledby="cua-ban" className="flex flex-col gap-3">
        <h2 id="cua-ban" className="text-xl font-extrabold tracking-[-0.02em] text-ink">
          Của bạn
        </h2>
        <PersonalTiles />
      </section>

      <Examples onPick={onSubmit} />
      <Promises items={PRODUCT_PROMISES} />
    </section>
  );
}

/** "TuTin làm gì khi bạn bấm Kiểm tra": lưới viền mảnh, 4 ý thành 2×2 khi đủ rộng, 3 ý thành 1 hàng. */
function Promises({ items }: { items: typeof PRODUCT_PROMISES }) {
  return (
    <div className="flex flex-col gap-3">
      <h2 className="text-xl font-extrabold tracking-[-0.02em] text-ink">TuTin làm gì khi bạn bấm Kiểm tra</h2>
      <ol className={`grid gap-px overflow-hidden rounded-lg bg-line shadow-card ${items.length > 3 ? "@xl:grid-cols-2" : "@3xl:grid-cols-3"}`}>
        {items.map((s) => (
          <li key={s.title} className="flex items-start gap-3.5 bg-surface p-4 sm:p-5">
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
  );
}

/** Thẻ nhập: kiểm một món (link / tên / ảnh) hoặc hỏi tư vấn (`mode="tu_van"`: không ảnh, câu gửi đi luôn là câu tư vấn). */
/** gemini: máy chủ chạy Gemini – ghi rõ nội dung ô nhập được gửi cho Google. */
function ProductHome({ onSubmit, initial = "", imageInput: withImage = false, mode = "kiem", gemini = false }: { onSubmit: (input: string, image?: string) => void; initial?: string; imageInput?: boolean; mode?: "kiem" | "tu_van"; gemini?: boolean }) {
  const advice = mode === "tu_van";
  const imageInput = withImage && !advice;
  const [text, setText] = useState(initial);
  const [voiceError, setVoiceError] = useState<string>();
  /** Ảnh chụp màn hình đã nén (data URI), chỉ ở trên máy tới khi bấm Kiểm tra. */
  const [image, setImage] = useState<string>();
  const [reading, setReading] = useState(false);
  const platform = detectPlatform(text);
  const ready = (text.trim().length > 0 || Boolean(image)) && !reading;
  const submit = () => {
    const v = text.trim();
    if (ready) onSubmit(advice ? adviceInput(v) : v, image);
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
        {advice ? "Bạn cần mua gì, tầm giá bao nhiêu" : imageInput ? "Link, tên món hoặc ảnh chụp màn hình" : "Link sản phẩm hoặc tên món hàng"}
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
        placeholder={advice ? "Ví dụ: cần mua tai nghe chạy bộ dưới 1 triệu" : image ? "Hỏi thêm nếu cần, vd: shop này có đáng tin không" : "Dán link Shopee, TikTok Shop, Lazada, Tiki… hoặc gõ tên món"}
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
        ) : !advice && text.trim() && !/https?:\/\//i.test(text) ? (
          <span className="inline-flex items-center gap-1.5 py-1 font-semibold text-ink-2">
            <IconSearch className="size-4" />
            Tìm theo tên
          </span>
        ) : null}
      </p>

      <div className="flex flex-wrap items-center gap-2">
        <VoiceButton onText={(t) => setText(t)} onError={setVoiceError} />
        {!advice && (
          <button type="button" onClick={paste} className="inline-flex min-h-13 items-center rounded-full bg-surface-alt px-4 text-base font-bold text-ink transition-colors hover:bg-line">
            Dán link
          </button>
        )}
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
          {advice ? "Tư vấn cho tôi" : "Kiểm tra"}
          <IconArrowRight className="size-5" />
        </button>
      </div>

      <p className="text-sm leading-snug text-ink-3">
        {advice ? "Câu hỏi của bạn (kèm hồ sơ khi đang dùng)" : "Link hoặc tên món"} được gửi cho {gemini ? "Google Gemini" : "mô hình AI"} {advice ? "để chọn món" : "để phân tích"}.
      </p>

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
