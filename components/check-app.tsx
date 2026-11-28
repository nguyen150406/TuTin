"use client";

import { useEffect, useState } from "react";
import { detectPlatform, ERROR_TEXT } from "@/lib/ui/check-state";
import { useCheck } from "@/lib/ui/use-check";
import { Home } from "./home";
import { IconAlert } from "./icons";
import { Progress } from "./progress";
import { ResultCard } from "./result-card";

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

function Ask({ question, onAnswer, onSkip }: { question: string; onAnswer: (t: string) => void; onSkip: () => void }) {
  const [text, setText] = useState("");
  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold text-stone-900">TuTin cần bạn giúp một chút</h1>
      <p className="text-lg text-stone-800">{question}</p>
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
          autoFocus
          placeholder="Ví dụ: Tai nghe Redmi Buds 6 Play"
          className="min-h-14 rounded-2xl border-2 border-stone-300 bg-white px-4 text-lg text-stone-900 placeholder:text-stone-400 focus:border-teal-700 focus:outline-none"
        />
        <button type="submit" disabled={!text.trim()} className="min-h-14 rounded-2xl bg-teal-700 px-6 text-lg font-semibold text-white hover:bg-teal-800 disabled:opacity-50">
          Tiếp tục kiểm tra
        </button>
        <button type="button" onClick={onSkip} className="min-h-12 text-lg font-semibold text-stone-700 underline underline-offset-2">
          Bỏ qua
        </button>
      </form>
    </section>
  );
}

function ErrorView({ code, onRetry, onNew }: { code: string; onRetry?: () => void; onNew: () => void }) {
  const t = ERROR_TEXT[code] ?? ERROR_TEXT.loi_he_thong;
  return (
    <section className="flex flex-col gap-4" role="alert">
      <p className="flex items-center gap-2 text-xl font-bold text-stone-900">
        <IconAlert className="size-7 text-amber-700" />
        {t.title}
      </p>
      <p className="text-lg text-stone-700">{t.next}</p>
      {onRetry && (
        <button type="button" onClick={onRetry} className="min-h-14 rounded-2xl bg-teal-700 px-6 text-lg font-semibold text-white hover:bg-teal-800">
          Thử lại
        </button>
      )}
      <button type="button" onClick={onNew} className="min-h-12 rounded-2xl border-2 border-stone-300 px-6 text-lg font-semibold text-stone-800 hover:bg-stone-100">
        Nhập link khác
      </button>
    </section>
  );
}

export function CheckApp({ tryOn = false }: { tryOn?: boolean }) {
  const { state, start, answer, reset } = useCheck();
  const [large, toggleLarge] = useLargeText();
  const [draft, setDraft] = useState("");
  const [startedAt, setStartedAt] = useState<number | undefined>(undefined);


  const begin = (input: string) => {
    setStartedAt(Date.now());
    setDraft(input);
    start(input);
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
    <div className="mx-auto flex w-full max-w-lg flex-1 flex-col px-5 pb-12 pt-4">
      <header className="mb-6 flex items-center justify-between">
        <button type="button" onClick={() => goHome()} className="min-h-11 text-2xl font-extrabold tracking-tight text-teal-800">
          TuTin
        </button>
        <button type="button" onClick={toggleLarge} aria-pressed={large} className="min-h-11 rounded-full border border-stone-300 px-4 text-base font-medium text-stone-700 hover:bg-stone-100">
          {large ? "Chữ thường" : "Chữ lớn"}
        </button>
      </header>

      <main className="flex flex-1 flex-col">
        {state.phase === "idle" && <Home onSubmit={begin} initial={draft} />}
        {state.phase === "running" && <Progress state={state} startedAt={startedAt} />}
        {state.phase === "ask" && state.question && <Ask question={state.question.question} onAnswer={answer} onSkip={() => goHome(state.input ?? "")} />}
        {state.phase === "result" && state.result?.mode === "tham_dinh" && (
          <ResultCard result={state.result} onRecheck={() => {
              const again = state.input ?? (state.result?.mode === "tham_dinh" ? state.result.product.url : undefined);
              if (again) begin(again);
            }}
            onNew={() => goHome()}
            onRetryByName={() => goHome("")}
            shareUrl={state.checkId ? `${window.location.origin}/r/${state.checkId}` : undefined}
            tryOn={tryOn}
            checkId={state.checkId}
          />
        )}
        {state.phase === "error" && (
          <ErrorView
            code={state.error?.code === "link_khong_ho_tro" && state.input && !detectPlatform(state.input) ? "khong_co_link" : String(state.error?.code ?? "loi_he_thong")}
            onRetry={state.input && state.error?.code !== "link_khong_ho_tro" ? () => begin(state.input!) : undefined}
            onNew={() => goHome(state.error?.code === "link_khong_ho_tro" ? "" : (state.input ?? ""))}
          />
        )}
      </main>
    </div>
  );
}
