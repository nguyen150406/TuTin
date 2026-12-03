"use client";

import { useEffect, useRef, useState } from "react";
import { priceFit, vnd } from "@/lib/personal/budget";
import type { Profile } from "@/lib/personal/profile";
import { useBudget, usePurchases } from "@/lib/ui/budget";
import { errorView } from "@/lib/ui/check-state";
import { IMAGE_ONLY_INPUT } from "@/lib/ui/image";
import { homeEntry, sectionFromSearch, sectionHref, type HomeSection } from "@/lib/ui/buyer-nav";
import { profileForAnswer, profileForRequest } from "@/lib/ui/profile";
import { useCheck, type CaseExtra } from "@/lib/ui/use-check";
import { AdviceCard } from "./advice-card";
import { CaseCard } from "./case-card";
import { BuyerFrame } from "./buyer-frame";
import { Examples, Home } from "./home";
import { IconAlert } from "./icons";
import { Progress } from "./progress";
import { isTypedName, ResultCard } from "./result-card";
import { btn, field } from "./ui";

// Một trang, nhiều trạng thái: nhập → đang làm → (hỏi lại) → kết quả / lỗi (docs/03 mục 2).

/** Người dùng gõ tên (không dán link): Bỏ qua = kiểm tiếp theo đúng tên đã gõ. Dán link: Bỏ qua = về trang chủ. */
const looksLikeLink = (s: string) => /https?:\/\/|www\.|\.vn\b|\.com\b|shp\.ee|tiktok/i.test(s);

type AskKind = "ten" | "ngan_sach" | "nhu_cau";

const ASK_COPY: Record<AskKind, { title: string; label: string; withReplies: string; placeholder: string; submit: string; skip: string }> = {
  ten: { title: "TuTin cần bạn giúp một chút", label: "Tên sản phẩm", withReplies: "Hoặc gõ tên hãng và mẫu", placeholder: "Ví dụ: Tai nghe Redmi Buds 6 Play", submit: "Tiếp tục kiểm tra", skip: "Bỏ qua" },
  ngan_sach: { title: "Cho TuTin hỏi thêm một chút", label: "Số tiền bạn định chi", withReplies: "Hoặc gõ số tiền, ví dụ 700k", placeholder: "Ví dụ: dưới 700k", submit: "Tiếp tục tư vấn", skip: "Chưa nghĩ ra, chọn giúp mình" },
  nhu_cau: { title: "Cho TuTin hỏi thêm một chút", label: "Nhu cầu của bạn", withReplies: "Hoặc gõ: dùng làm gì, cho ai", placeholder: "Ví dụ: chạy bộ buổi sáng", submit: "Tiếp tục tư vấn", skip: "Bỏ qua câu này" },
};

/** Câu TuTin hỏi lại: tên mẫu (lọc tên), hoặc ngân sách / nhu cầu khi tư vấn (F6). */
export function Ask({
  question,
  quickReplies,
  onAnswer,
  onSkip,
  kind = "ten",
  remaining,
}: {
  question: string;
  quickReplies: string[];
  onAnswer: (t: string) => void;
  onSkip: () => void;
  kind?: AskKind;
  /** Ngân sách tháng còn lại trên máy (khi hỏi ngân sách): thêm một lựa chọn nhanh. */
  remaining?: number;
}) {
  const [text, setText] = useState("");
  const copy = ASK_COPY[kind];
  const replies = kind === "ngan_sach" && remaining && remaining >= 50_000 ? [`Dưới ${vnd(remaining)} (ngân sách tháng còn lại)`, ...quickReplies] : quickReplies;
  return (
    <section className="flex flex-col gap-5 rounded-lg bg-surface p-5 shadow-card sm:p-6">
      <div className="flex flex-col gap-2">
        <h1 className="text-[1.75rem] font-extrabold leading-tight tracking-[-0.03em] text-ink">{copy.title}</h1>
        <p className="text-lg leading-relaxed text-ink-2">{question}</p>
      </div>
      {replies.length > 0 && (
        <ul aria-label="Gợi ý trả lời nhanh" className="flex flex-col gap-2">
          {replies.map((r) => (
            <li key={r}>
              <button type="button" onClick={() => onAnswer(r)} className="flex min-h-13 w-full items-center rounded-2xl bg-surface-alt px-4 py-3 text-left text-lg font-semibold leading-snug text-ink transition-colors hover:bg-sky">
                {r}
              </button>
            </li>
          ))}
        </ul>
      )}
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) onAnswer(text.trim());
        }}
      >
        <label htmlFor="answer" className="sr-only">
          {copy.label}
        </label>
        <input
          id="answer"
          value={text}
          onChange={(e) => setText(e.target.value)}
          autoFocus={replies.length === 0 /* có gợi ý: không bật bàn phím che mất gợi ý */}
          placeholder={replies.length ? copy.withReplies : copy.placeholder}
          maxLength={200}
          className={`${field} min-h-14`}
        />
        <button type="submit" disabled={!text.trim()} className={btn.primary}>
          {copy.submit}
        </button>
        <button type="button" onClick={onSkip} className={`${btn.quiet} self-center text-lg`}>
          {copy.skip}
        </button>
      </form>
    </section>
  );
}

export function ErrorView({
  code,
  message,
  input,
  isCase,
  image = false,
  onRetry,
  onNew,
  onPick,
}: {
  code?: string;
  /** Lời máy chủ gửi kèm lỗi: chỉ hiện với lỗi tư vấn không có lựa chọn (lý do cụ thể, vd mức giá quá thấp). */
  message?: string;
  input?: string;
  isCase: boolean;
  /** Lượt gửi ảnh chụp màn hình (F4): lời nhắn lỗi nói về ảnh. */
  image?: boolean;
  onRetry: () => void;
  onNew: (keep: string) => void;
  onPick: (url: string) => void;
}) {
  // Với lượt bảo vệ chỉ gửi mã QR (input rỗng), truyền ký tự giữ chỗ để nút Thử lại vẫn hiện đúng.
  const t = errorView(code, input === IMAGE_ONLY_INPUT ? "" : input || (isCase ? "(qr)" : undefined), image);
  const advice = t.key === "khong_co_lua_chon";
  return (
    <section className="flex flex-col gap-5 rounded-lg bg-surface p-5 shadow-card sm:p-6">
      <div role="alert" className="flex flex-col gap-3">
        <span className="flex size-12 items-center justify-center rounded-full bg-wait-soft text-wait">
          <IconAlert className="size-6" />
        </span>
        <p className="text-[1.625rem] font-extrabold leading-tight tracking-[-0.03em] text-ink">{t.title}</p>
        <p className="text-lg leading-relaxed text-ink-2">{advice && message ? message : t.next}</p>
      </div>
      {t.retry && (
        <button type="button" onClick={onRetry} className={btn.primary}>
          Thử lại
        </button>
      )}
      <button type="button" onClick={() => onNew(t.clearInput || isCase || input === IMAGE_ONLY_INPUT ? "" : (input ?? ""))} className={btn.secondary}>
        {isCase ? "Kiểm tra việc khác" : advice ? "Sửa câu hỏi" : "Nhập link khác"}
      </button>
      {t.examples && !isCase && (
        <div className="mt-2">
          <Examples onPick={onPick} ready />
        </div>
      )}
    </section>
  );
}

export function CheckApp({ tryOn = false, watch = false, imageInput = false, family = false }: { tryOn?: boolean; watch?: boolean; imageInput?: boolean; family?: boolean }) {
  const { state, start, answer, reset } = useCheck();
  /** Hồ sơ gửi kèm lượt tư vấn đang chạy (F6): gửi lại khi trả lời câu hỏi lại; có thì kết quả ghi "đã chọn theo hồ sơ". */
  const [profile, setProfile] = useState<Profile | undefined>(undefined);
  const budget = useBudget();
  const purchases = usePurchases();
  const [draft, setDraft] = useState("");
  const [startedAt, setStartedAt] = useState<number | undefined>(undefined);
  /** Mục đang mở của menu trái trên `/` (đọc từ `?muc=`; đổi mục thì thêm một bước vào lịch sử để nút quay lại về mục trước). */
  const [section, setSection] = useState<HomeSection>("kiem");
  const sectionRef = useRef<HomeSection>("kiem");
  useEffect(() => {
    sectionRef.current = section;
  }, [section]);
  /** Lượt bảo vệ gần nhất (chữ + QR + gợi ý) để "Thử lại" gửi đủ, không chỉ chữ. */
  const [lastCase, setLastCase] = useState<{ input: string; extra: CaseExtra } | undefined>(undefined);
  /** Ảnh chụp màn hình của lượt gần nhất (F4), chỉ giữ trong bộ nhớ trang để "Kiểm tra lại" / "Thử lại" gửi lại được. */
  const [lastImage, setLastImage] = useState<string | undefined>(undefined);

  const begin = (input: string, image?: string) => {
    setLastCase(undefined);
    setLastImage(image);
    // Kiểm một món từ thẻ bảo vệ ("Kiểm món này") thì sang mục Kiểm một món; từ Tư vấn thì giữ mục Tư vấn.
    if (section === "chuyen_tien" || section === "doi_tra") {
      setSection("kiem");
      if (typeof window !== "undefined") window.history.replaceState(null, "", sectionHref("kiem"));
    }
    setStartedAt(Date.now());
    setDraft(input);
    const p = image ? undefined : profileForRequest(input);
    setProfile(p);
    start(input, undefined, image, p);
  };
  /** Trả lời câu TuTin hỏi lại. Câu tư vấn hỏi lại mà câu gốc không gửi hồ sơ ("áo khoác nữ" máy chủ mới chuyển sang tư vấn)
   * thì gửi hồ sơ từ lượt này, và kết quả ghi "đã chọn theo hồ sơ". */
  const reply = (t: string) => {
    const p = profile ?? profileForAnswer(state.question?.kind);
    if (p !== profile) setProfile(p);
    answer(t, p);
  };
  /** Chạy lại lượt thẩm định gần nhất: kèm ảnh nếu còn; lượt chỉ có ảnh mà ảnh đã mất (tải lại trang) thì về trang chủ. */
  const again = () => {
    const input = state.input ?? "";
    if (lastImage) begin(input === IMAGE_ONLY_INPUT ? "" : input, lastImage);
    else if (input && input !== IMAGE_ONLY_INPUT) begin(input);
    else goHome();
  };

  /** Chế độ bảo vệ: đi qua Orchestrator (lib/agents/orchestrator.ts). */
  const beginCase = (input: string, extra: CaseExtra) => {
    setLastCase({ input, extra });
    setSection(extra.hints?.task === "sau_mua" ? "doi_tra" : "chuyen_tien");
    setStartedAt(Date.now());
    start(input, extra);
  };

  const goHome = (keep = "") => {
    setDraft(keep);
    setStartedAt(undefined);
    if (typeof window !== "undefined") {
      if (window.location.hash) window.history.replaceState(null, "", window.location.pathname + window.location.search);
      window.scrollTo({ top: 0 });
    }
    reset();
  };

  /** Bấm một mục trên menu (hoặc logo → Kiểm một món): về ô nhập của mục đó, thêm bước lịch sử nếu đổi mục. */
  const openSection = (s: HomeSection) => {
    goHome();
    setSection(s);
    if (sectionFromSearch(window.location.search) !== s) window.history.pushState(null, "", sectionHref(s));
  };

  // Mở trang với ?q=… (từ nút "Kiểm tra lại" ở /r/[id] hoặc nút Chia sẻ Android /chia-se) → chạy ngay.
  // Không có ?q thì mở đúng mục theo ?muc=. Nút quay lại / tiến của trình duyệt đổi mục và về ô nhập; đổi #neo trong
  // trang (cùng mục) thì bỏ qua để không xoá kết quả đang xem.
  useEffect(() => {
    const entry = homeEntry(window.location.search);
    if (entry.kind === "q") {
      window.history.replaceState(null, "", "/");
      // eslint-disable-next-line react-hooks/set-state-in-effect
      begin(entry.q);
    } else {
      // Next (cacheComponents) giữ trang chủ ẩn khi sang Ngân sách / Hồ sơ…; quay lại bằng menu thì trang hiện lại với
      // kết quả cũ. Không có ?id= nghĩa là người dùng chọn một mục: về ô nhập của mục đó.
      if (entry.kind === "fresh") {
        setDraft("");
        setStartedAt(undefined);
        reset();
      }
      setSection(entry.section);
    }
    const onPop = () => {
      const s = sectionFromSearch(window.location.search);
      if (s === sectionRef.current) return;
      setSection(s);
      setDraft("");
      setStartedAt(undefined);
      reset();
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const idle = state.phase === "idle";
  return (
    <BuyerFrame active={section} family={family} showTitle={idle} onHome={() => openSection("kiem")} onSection={openSection}>
      {idle ? (
        <main className="flex flex-col">
          <Home key={section} section={section} onSubmit={begin} onCase={beginCase} imageInput={imageInput} family={family} initial={draft} />
        </main>
      ) : (
        <main className="flex w-full max-w-3xl flex-col">
          {state.phase === "running" && <Progress state={state} startedAt={startedAt} />}
          {state.phase === "ask" && state.question && (
            <Ask
              question={state.question.question}
              quickReplies={state.question.quick_replies}
              kind={state.question.kind}
              remaining={state.question.kind === "ngan_sach" ? priceFit(budget, purchases, 0, new Date()).remaining : undefined}
              onAnswer={(t) => reply(t)}
              onSkip={() =>
                state.question?.kind === "ngan_sach"
                  ? reply("Chưa có ngân sách")
                  : state.question?.kind === "nhu_cau"
                    ? reply("Bỏ qua")
                    : state.input && !looksLikeLink(state.input)
                      ? answer(state.input)
                      : goHome()
              }
            />
          )}
          {state.phase === "result" && state.result?.mode === "tham_dinh" && (
            <ResultCard
              result={state.result}
              onRecheck={again}
              onNew={() => goHome()}
              onRetryByName={() => {
                const r = state.result;
                if (r?.mode !== "tham_dinh") return;
                // Gõ tên mà chưa đủ dữ liệu: chạy lại đúng tên đó chỉ ra y hệt → về ô nhập, giữ chữ đã gõ để sửa.
                if (isTypedName(r)) goHome(state.input && state.input !== IMAGE_ONLY_INPUT ? state.input : r.product.name);
                else begin(r.product.name);
              }}
              shareUrl={state.checkId ? `${window.location.origin}/r/${state.checkId}` : undefined}
              tryOn={tryOn}
              checkId={state.checkId}
              watch={watch}
              gemini={imageInput}
            />
          )}
          {state.phase === "result" && state.result?.mode === "tu_van" && <AdviceCard advice={state.result} onCheck={begin} onNew={() => goHome()} personalized={Boolean(profile)} />}
          {state.phase === "result" && state.result?.mode === "bao_ve" && (
            <CaseCard
              result={state.result}
              checkId={state.checkId}
              shareUrl={state.checkId ? `${window.location.origin}/r/${state.checkId}` : undefined}
              onNew={() => goHome()}
              onCheckProduct={begin}
            />
          )}
          {state.phase === "error" && (
            <ErrorView
              code={state.error?.code}
              message={state.error?.message}
              input={state.input}
              isCase={Boolean(lastCase)}
              image={Boolean(lastImage)}
              onRetry={() => (lastCase ? beginCase(lastCase.input, lastCase.extra) : again())}
              onNew={goHome}
              onPick={begin}
            />
          )}
        </main>
      )}
    </BuyerFrame>
  );
}
