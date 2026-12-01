"use client";

import { useEffect, useState } from "react";
import { errorView } from "@/lib/ui/check-state";
import { useCheck, type CaseExtra } from "@/lib/ui/use-check";
import { CaseCard } from "./case-card";
import { Examples, Home, type HomeTab } from "./home";
import { IconAlert } from "./icons";
import { Progress } from "./progress";
import { ResultCard } from "./result-card";
import { AdviceCard } from "./advice-card";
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
    <section className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <h1 className="text-[1.75rem] font-extrabold leading-tight tracking-[-0.02em] text-ink">TuTin cần bạn giúp một chút</h1>
        <p className="text-lg leading-relaxed text-ink-2">{question}</p>
      </div>
      {quickReplies.length > 0 && (
        <ul aria-label="Gợi ý trả lời nhanh" className="flex flex-col gap-2">
          {quickReplies.map((r) => (
            <li key={r}>
              <button type="button" onClick={() => onAnswer(r)} className="flex min-h-13 w-full items-center rounded-xl border border-line-strong bg-surface px-4 py-3 text-left text-lg font-semibold leading-snug text-ink transition-colors hover:border-brand hover:bg-brand-soft">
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

function ErrorView({ code, input, onRetry, onNew, onPick }: { code?: string; input?: string; onRetry: () => void; onNew: (keep: string) => void; onPick: (url: string) => void }) {
  const t = errorView(code, input);
  return (
    <section className="flex flex-col gap-5">
      <div role="alert" className="flex flex-col gap-3">
        <span className="flex size-12 items-center justify-center rounded-full bg-wait-soft text-wait ring-1 ring-wait-line">
          <IconAlert className="size-6" />
        </span>
        <p className="text-[1.5rem] font-extrabold leading-tight tracking-[-0.01em] text-ink">{t.title}</p>
        <p className="text-lg leading-relaxed text-ink-2">{t.next}</p>
      </div>
      {t.retry && (
        <button type="button" onClick={onRetry} className={btn.primary}>
          Thử lại
        </button>
      )}
      <button type="button" onClick={() => onNew(t.clearInput ? "" : (input ?? ""))} className={btn.secondary}>
        Nhập link khác
      </button>
      {t.examples && (
        <div className="mt-2">
          <Examples onPick={onPick} ready />
        </div>
      )}
    </section>
  );
}

export function CheckApp({ tryOn = false, watch = false }: { tryOn?: boolean; watch?: boolean }) {
  const { state, start, answer, reset } = useCheck();
  const [large, toggleLarge] = useLargeText();
  const [draft, setDraft] = useState("");
  const [startedAt, setStartedAt] = useState<number | undefined>(undefined);
  const [tab, setTab] = useState<HomeTab>("mua");
  /** Lượt bảo vệ gần nhất (chữ + QR + gợi ý) để "Thử lại" gửi đủ, không chỉ chữ. */
  const [lastCase, setLastCase] = useState<{ input: string; extra: CaseExtra } | undefined>(undefined);

  const begin = (input: string) => {
    setLastCase(undefined);
    setTab("mua");
    setStartedAt(Date.now());
    setDraft(input);
    start(input);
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
    reset();
  };

  useEffect(() => {
    // Link giám khảo ?code=…: proxy.ts đã lưu cookie, bỏ mã khỏi thanh địa chỉ.
    // ?q=<link> (nút "Kiểm tra lại" trên trang chia sẻ /r/[id]) → chạy kiểm tra luôn.
    const url = new URL(window.location.href);
    const q = url.searchParams.get("q")?.trim();
    if (url.searchParams.has("code") || url.searchParams.has("q")) {
      url.searchParams.delete("code");
      url.searchParams.delete("q");
      window.history.replaceState(null, "", url);
    }
    // Địa chỉ trang chỉ đọc được trên trình duyệt (sau khi gắn) → bắt đầu lượt kiểm trong effect.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (q && !url.searchParams.has("id")) begin(q.slice(0, 2000));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chỉ chạy một lần khi mở trang
  }, []);

  return (
    <Shell
      header={
        <>
          <Wordmark onClick={() => goHome()} />
          <TextSizeToggle large={large} onToggle={toggleLarge} />
        </>
      }
    >
      <main className="flex flex-1 flex-col">
        {state.phase === "idle" && <Home onSubmit={begin} onCase={beginCase} initial={draft} initialTab={tab} />}
        {state.phase === "running" && <Progress state={state} startedAt={startedAt} />}
        {state.phase === "ask" && state.question && <Ask
            question={state.question.question}
            quickReplies={state.question.quick_replies}
            onAnswer={answer}
            onSkip={() => (state.input && !looksLikeLink(state.input) ? answer(state.input) : goHome(state.input ?? ""))}
          />}
        {state.phase === "result" && state.result?.mode === "tham_dinh" && (
          <ResultCard result={state.result} onRecheck={() => {
              const again = state.input ?? (state.result?.mode === "tham_dinh" ? state.result.product.url : undefined);
              if (again) begin(again);
            }}
            onNew={() => goHome()}
            onRetryByName={() => goHome("")}
            shareUrl={state.checkId ? `${window.location.origin}/r/${state.checkId}` : undefined}
            tryOn={tryOn}
            watch={watch}
            checkId={state.checkId}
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
            input={state.input || (lastCase ? " " : undefined)}
            onRetry={() => (lastCase ? beginCase(lastCase.input, lastCase.extra) : state.input && begin(state.input))}
            onNew={goHome}
            onPick={begin}
          />
        )}
      </main>
    </Shell>
  );
}
