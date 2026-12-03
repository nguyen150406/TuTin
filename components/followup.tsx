"use client";

import { useEffect, useRef, useState } from "react";
import { historyForServer, loadHistory, saveHistory, type Turn } from "@/lib/ui/followup-history";
import { IconArrowRight, IconChat, IconExternal, IconRefresh } from "./icons";
import { btn, cardFlat, field } from "./ui";

// F2 hỏi tiếp trên kết quả: agent trả lời từ kết quả + bằng chứng đã đọc (có thể tìm thêm 2 lần), câu nào có số
// mà không có trong nguồn thì server đã bỏ. Lịch sử chỉ nằm trên máy (localStorage theo id), server không lưu câu hỏi.

const SUGGESTIONS = ["Mua ở đâu an toàn nhất?", "Bảo hành thế nào?", "Có mẫu nào rẻ hơn mà tốt không?"];

type Err = { code: string; message: string };

export function Followup({ checkId, onRecheck, gemini = false }: { checkId: string; onRecheck: () => void; gemini?: boolean }) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [q, setQ] = useState("");
  const [asking, setAsking] = useState<string>();
  const [err, setErr] = useState<Err>();
  const endRef = useRef<HTMLDivElement>(null);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- đọc localStorage sau khi gắn vào trang (SSR không có)
  useEffect(() => setTurns(loadHistory(checkId)), [checkId]);

  const ask = async (question: string) => {
    const v = question.trim();
    if (!v || asking) return;
    setAsking(v);
    setErr(undefined);
    try {
      const res = await fetch(`/api/check/${checkId}/hoi`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: v.slice(0, 300), history: historyForServer(turns) }),
      });
      const body = (await res.json().catch(() => ({}))) as { answer?: string; sources?: Turn["sources"]; code?: string; message?: string };
      if (!res.ok || !body.answer) {
        setErr({ code: body.code ?? "loi_he_thong", message: body.message ?? "TuTin chưa trả lời được, bạn hỏi lại nhé." });
        return;
      }
      setTurns(saveHistory(checkId, [...turns, { q: v, a: body.answer, sources: body.sources ?? [] }]));
      setQ("");
      requestAnimationFrame(() => endRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }));
    } catch {
      setErr({ code: "mat_mang", message: "Không gửi được câu hỏi. Bạn kiểm tra mạng rồi hỏi lại nhé." });
    } finally {
      setAsking(undefined);
    }
  };

  const expired = err?.code === "het_han";

  return (
    <section aria-label="Hỏi thêm về món này" className={`${cardFlat} flex flex-col gap-4 p-5`}>
      <div className="flex items-start gap-3">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand">
          <IconChat className="size-5" />
        </span>
        <div className="min-w-0">
          <h2 className="text-lg font-extrabold text-ink">Hỏi thêm về món này</h2>
          <p className="text-base leading-relaxed text-ink-2">TuTin trả lời từ các trang vừa đọc, câu nào cũng có nguồn.</p>
        </div>
      </div>

      {turns.length > 0 && (
        <ol className="flex flex-col gap-3" aria-live="polite">
          {turns.map((t, i) => (
            <li key={i} className="flex flex-col gap-2">
              <p className="self-end rounded-2xl rounded-br-md bg-navy px-4 py-2.5 text-base leading-relaxed text-white max-w-[85%]">{t.q}</p>
              <div className="self-start rounded-2xl rounded-bl-md bg-surface-alt px-4 py-3 text-lg leading-relaxed text-ink max-w-[92%]">
                {t.a}
                {t.sources && t.sources.length > 0 && (
                  <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
                    {t.sources.map((s) => (
                      <li key={s.url}>
                        <a href={s.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-10 items-center gap-1 text-base font-semibold text-brand-ink underline decoration-brand/30 underline-offset-4 hover:decoration-brand">
                          {s.title}
                          <IconExternal className="size-3.5" />
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </li>
          ))}
        </ol>
      )}

      {asking && (
        <div className="flex flex-col gap-2" aria-live="polite">
          <p className="self-end rounded-2xl rounded-br-md bg-navy px-4 py-2.5 text-base leading-relaxed text-white max-w-[85%]">{asking}</p>
          <p className="self-start rounded-2xl rounded-bl-md bg-surface-alt px-4 py-3 text-base text-ink-2 motion-safe:animate-pulse">TuTin đang tìm câu trả lời…</p>
        </div>
      )}
      <div ref={endRef} />

      {err && (
        <div role="status" className="flex flex-col gap-3 rounded-2xl bg-wait-soft px-4 py-3 text-base leading-relaxed text-wait">
          <p>{err.message}</p>
          {expired && (
            <button type="button" onClick={onRecheck} className={`${btn.outline} self-start`}>
              <IconRefresh className="size-5" />
              Kiểm tra lại
            </button>
          )}
        </div>
      )}

      {!expired && (
        <>
          {turns.length === 0 && !asking && (
            <div className="flex flex-wrap gap-2">
              {SUGGESTIONS.map((s) => (
                <button key={s} type="button" onClick={() => void ask(s)} className="min-h-12 rounded-full border-2 border-line bg-surface px-4 text-base font-semibold text-ink transition-colors hover:border-brand hover:bg-brand-soft">
                  {s}
                </button>
              ))}
            </div>
          )}
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void ask(q);
            }}
          >
            <label htmlFor={`hoi-${checkId}`} className="sr-only">
              Câu hỏi của bạn
            </label>
            <input id={`hoi-${checkId}`} value={q} onChange={(e) => setQ(e.target.value)} maxLength={300} placeholder="Gõ câu hỏi, vd: pin dùng bao lâu?" className={`${field} min-h-13 flex-1`} />
            <button type="submit" disabled={!q.trim() || Boolean(asking)} className={`${btn.primary} min-h-13 shrink-0 px-5`} aria-label="Gửi câu hỏi">
              Hỏi
              <IconArrowRight className="size-5" />
            </button>
          </form>
        </>
      )}

      <p className="text-sm leading-relaxed text-ink-3">
        Câu hỏi được gửi cho {gemini ? "Google Gemini" : "mô hình AI"} để trả lời. TuTin không lưu câu hỏi, lịch sử chỉ nằm trên máy bạn.
      </p>
    </section>
  );
}
