"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { errorView } from "@/lib/ui/check-state";
import { IMAGE_ONLY_INPUT } from "@/lib/ui/image";
import { useCheck, type CaseExtra } from "@/lib/ui/use-check";
import { AdviceCard } from "./advice-card";
import { CaseCard } from "./case-card";
import { Examples, Home, type HomeTab } from "./home";
import { IconAlert, IconUsers } from "./icons";
import { ModeSwitch } from "./mode-switch";
import { Progress } from "./progress";
import { ResultCard } from "./result-card";
import { btn, field, Shell, TextSizeToggle, Wordmark } from "./ui";

// Một trang, nhiều trạng thái: nhập → đang làm → (hỏi lại) → kết quả / lỗi (docs/03 mục 2).

function useLargeText(): [boolean, () => void] {
  const [large, setLarge] = useState(false);
  useEffect(() => {
    // Đọc lựa chọn đã lưu sau khi gắn vào trang (localStorage chỉ có ở trình duyệt).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLarge(localStorage.getItem("tutin:chu-lon") === "1");
  }, []);
  useEffect(() => {
    document.documentElement.style.fontSize = large ? "125%" : "";
  }, [large]);
  return [
    large,
    () => {
      localStorage.setItem("tutin:chu-lon", large ? "0" : "1");
      setLarge(!large);
    },
  ];
}

/** Người dùng gõ tên (không dán link): Bỏ qua = kiểm tiếp theo đúng tên đã gõ. Dán link: Bỏ qua = về trang chủ. */
const looksLikeLink = (s: string) => /https?:\/\/|www\.|\.vn\b|\.com\b|shp\.ee|tiktok/i.test(s);

function Ask({ question, quickReplies, onAnswer, onSkip }: { question: string; quickReplies: string[]; onAnswer: (t: string) => void; onSkip: () => void }) {
  const [text, setText] = useState("");
  return (
    <section className="flex flex-col gap-5 rounded-lg bg-surface p-5 shadow-card sm:p-6">
      <div className="flex flex-col gap-2">
        <h1 className="text-[1.75rem] font-extrabold leading-tight tracking-[-0.03em] text-ink">TuTin cần bạn giúp một chút</h1>
        <p className="text-lg leading-relaxed text-ink-2">{question}</p>
      </div>
      {quickReplies.length > 0 && (
        <ul aria-label="Gợi ý trả lời nhanh" className="flex flex-col gap-2">
          {quickReplies.map((r) => (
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
          Tên sản phẩm
        </label>
        <input
          id="answer"
          value={text}
          onChange={(e) => setText(e.target.value)}
          autoFocus={quickReplies.length === 0 /* có gợi ý: không bật bàn phím che mất gợi ý */}
          placeholder={quickReplies.length ? "Hoặc gõ tên hãng và mẫu" : "Ví dụ: Tai nghe Redmi Buds 6 Play"}
          className={`${field} min-h-14`}
        />
        <button type="submit" disabled={!text.trim()} className={btn.primary}>
          Tiếp tục kiểm tra
        </button>
        <button type="button" onClick={onSkip} className={`${btn.quiet} self-center text-lg`}>
          Bỏ qua
        </button>
      </form>
    </section>
  );
}

function ErrorView({
  code,
  input,
  isCase,
  image = false,
  onRetry,
  onNew,
  onPick,
}: {
  code?: string;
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
  return (
    <section className="flex flex-col gap-5 rounded-lg bg-surface p-5 shadow-card sm:p-6">
      <div role="alert" className="flex flex-col gap-3">
        <span className="flex size-12 items-center justify-center rounded-full bg-wait-soft text-wait">
          <IconAlert className="size-6" />
        </span>
        <p className="text-[1.625rem] font-extrabold leading-tight tracking-[-0.03em] text-ink">{t.title}</p>
        <p className="text-lg leading-relaxed text-ink-2">{t.next}</p>
      </div>
      {t.retry && (
        <button type="button" onClick={onRetry} className={btn.primary}>
          Thử lại
        </button>
      )}
      <button type="button" onClick={() => onNew(t.clearInput || isCase || input === IMAGE_ONLY_INPUT ? "" : (input ?? ""))} className={btn.secondary}>
        {isCase ? "Kiểm tra việc khác" : "Nhập link khác"}
      </button>
      {t.examples && !isCase && (
        <div className="mt-2">
          <Examples onPick={onPick} ready />
        </div>
      )}
    </section>
  );
}

export function CheckApp({ tryOn = false, watch = false, imageInput = false }: { tryOn?: boolean; watch?: boolean; imageInput?: boolean }) {
  const { state, start, answer, reset } = useCheck();
  const [large, toggleLarge] = useLargeText();
  const [draft, setDraft] = useState("");
  const [startedAt, setStartedAt] = useState<number | undefined>(undefined);
  const [tab, setTab] = useState<HomeTab>("mua");
  /** Lượt bảo vệ gần nhất (chữ + QR + gợi ý) để "Thử lại" gửi đủ, không chỉ chữ. */
  const [lastCase, setLastCase] = useState<{ input: string; extra: CaseExtra } | undefined>(undefined);
  /** Ảnh chụp màn hình của lượt gần nhất (F4), chỉ giữ trong bộ nhớ trang để "Kiểm tra lại" / "Thử lại" gửi lại được. */
  const [lastImage, setLastImage] = useState<string | undefined>(undefined);

  const begin = (input: string, image?: string) => {
    setLastCase(undefined);
    setLastImage(image);
    setTab("mua");
    setStartedAt(Date.now());
    setDraft(input);
    start(input, undefined, image);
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
    setTab(extra.hints?.task === "sau_mua" ? "doi_tra" : "chuyen_tien");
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

  // Mở trang với ?q=… (từ nút "Kiểm tra lại" ở /r/[id] hoặc nút Chia sẻ Android /chia-se) → chạy ngay.
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    const q = sp.get("q")?.trim();
    if (!q) return;
    window.history.replaceState(null, "", "/");
    // eslint-disable-next-line react-hooks/set-state-in-effect
    begin(q);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (state.phase === "idle")
    return (
      <main className="flex flex-1 flex-col">
        <Home
          onSubmit={begin}
          onCase={beginCase}
          imageInput={imageInput}
          initial={draft}
          initialTab={tab}
          header={
            <>
              <Wordmark light onClick={() => goHome()} />
              <div className="order-last w-full sm:order-none sm:w-auto">
                <ModeSwitch mode="mua" light />
              </div>
              <div className="flex items-center gap-2">
                <Link href="/nguoi-than" className="hidden min-h-12 items-center gap-2 rounded-full px-4 text-base font-semibold text-white/90 transition-colors hover:bg-white/10 lg:inline-flex">
                  <IconUsers className="size-5" /> Người thân nhận cảnh báo
                </Link>
                <TextSizeToggle light large={large} onToggle={toggleLarge} />
              </div>
            </>
          }
        />
      </main>
    );

  return (
    <Shell
      header={
        <>
          <Wordmark onClick={() => goHome()} />
          <div className="order-last w-full sm:order-none sm:w-auto">
            <ModeSwitch mode="mua" />
          </div>
          <TextSizeToggle large={large} onToggle={toggleLarge} />
        </>
      }
    >
      <main className="flex flex-1 flex-col">
        {state.phase === "running" && <Progress state={state} startedAt={startedAt} />}
        {state.phase === "ask" && state.question && (
          <Ask
            question={state.question.question}
            quickReplies={state.question.quick_replies}
            onAnswer={(t) => answer(t)}
            onSkip={() => (state.input && !looksLikeLink(state.input) ? answer(state.input) : goHome())}
          />
        )}
        {state.phase === "result" && state.result?.mode === "tham_dinh" && (
          <ResultCard
            result={state.result}
            onRecheck={again}
            onNew={() => goHome()}
            onRetryByName={() => begin(state.result?.mode === "tham_dinh" ? state.result.product.name : "")}
            shareUrl={state.checkId ? `${window.location.origin}/r/${state.checkId}` : undefined}
            tryOn={tryOn}
            checkId={state.checkId}
            watch={watch}
            gemini={imageInput}
          />
        )}
        {state.phase === "result" && state.result?.mode === "tu_van" && <AdviceCard advice={state.result} onCheck={begin} onNew={() => goHome()} />}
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
            input={state.input}
            isCase={Boolean(lastCase)}
            image={Boolean(lastImage)}
            onRetry={() => (lastCase ? beginCase(lastCase.input, lastCase.extra) : again())}
            onNew={goHome}
            onPick={begin}
          />
        )}
      </main>
    </Shell>
  );
}
