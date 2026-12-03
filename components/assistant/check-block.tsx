"use client";

import { useEffect, useRef, useState } from "react";
import type { Block } from "@/lib/assistant/types";
import { patchMsg, chatState } from "@/lib/ui/chat";
import { errorView, planStatus } from "@/lib/ui/check-state";
import { getFamilyKey } from "@/lib/ui/family-key";
import { useCheck } from "@/lib/ui/use-check";
import { AdviceCard } from "../advice-card";
import { CaseCard } from "../case-card";
import { IconAlert, IconCheck, IconLogo } from "../icons";
import { ResultCard } from "../result-card";

// Chạy một lượt kiểm chứng (link sản phẩm / tin nhắn chuyển tiền / đổi trả) ngay trong khung chat bằng bộ máy
// /api/check sẵn có. Mã lượt được lưu vào tin nhắn: mở lại khung chat thì lấy lại kết quả, không chạy lại.

type CheckB = Extract<Block, { type: "check" }>;

export function CheckBlock({ block, msgId, index, checkId }: { block: CheckB; msgId: string; index: number; checkId?: string }) {
  const [resume] = useState(checkId);
  const { state, start, answer } = useCheck({ syncUrl: false, resumeId: resume });
  const started = useRef(Boolean(resume));
  const [reply, setReply] = useState("");

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const hints = block.hints ? { ...block.hints, ...(block.hints.cho_mau_order ? { family_owner: getFamilyKey(true) } : {}) } : undefined;
    start(block.input, hints ? { hints } : undefined);
  }, [block, start]);

  // Lưu mã lượt vào tin nhắn (để dựng lại sau khi chuyển trang).
  useEffect(() => {
    if (!state.checkId || checkId === state.checkId) return;
    const m = chatState().msgs.find((x) => x.id === msgId);
    patchMsg(msgId, { checks: { ...(m?.checks ?? {}), [index]: state.checkId } });
  }, [state.checkId, checkId, msgId, index]);

  if (state.phase === "result" && state.result) {
    const share = state.checkId ? `${window.location.origin}/r/${state.checkId}` : undefined;
    return (
      <div className="tutin-embed flex flex-col gap-2 [&>section]:rounded-2xl">
        {state.result.mode === "tham_dinh" && <ResultCard result={state.result} onRecheck={() => start(block.input)} onNew={() => document.getElementById("tl-input")?.focus()} onRetryByName={() => state.result?.mode === "tham_dinh" && start(state.result.product.name)} shareUrl={share} checkId={state.checkId} />}
        {state.result.mode === "tu_van" && <AdviceCard advice={state.result} onCheck={(q) => start(q)} onNew={() => document.getElementById("tl-input")?.focus()} />}
        {state.result.mode === "bao_ve" && <CaseCard result={state.result} checkId={state.checkId} shareUrl={share} onNew={() => document.getElementById("tl-input")?.focus()} onCheckProduct={(q) => start(q)} />}
      </div>
    );
  }

  if (state.phase === "error") {
    const t = errorView(state.error?.code, block.input);
    return (
      <div role="alert" className="flex flex-col gap-2 rounded-2xl border border-[#f2c9a0] bg-[#fff7ed] p-3 text-[#7c2d12]">
        <p className="flex items-center gap-2 text-base font-bold">
          <IconAlert className="size-5" /> {t.title}
        </p>
        <p className="text-sm">{t.next}</p>
        {t.retry && (
          <button type="button" onClick={() => start(block.input, block.hints ? { hints: { ...block.hints, ...(block.hints.cho_mau_order ? { family_owner: getFamilyKey(true) } : {}) } } : undefined)} className="min-h-10 self-start rounded-lg bg-[#7c2d12] px-3 text-sm font-bold text-white">
            Thử lại
          </button>
        )}
      </div>
    );
  }

  if (state.phase === "ask" && state.question) {
    return (
      <div className="flex flex-col gap-2 rounded-2xl border border-[#c9daf0] bg-white p-3">
        <p className="text-base font-semibold text-[#0f2854]">{state.question.question}</p>
        <div className="flex flex-wrap gap-1.5">
          {state.question.quick_replies.map((r) => (
            <button key={r} type="button" onClick={() => answer(r)} className="min-h-10 rounded-full border border-[#c9daf0] px-3 text-sm font-semibold text-[#1c4d8d] hover:border-[#1c4d8d]">
              {r}
            </button>
          ))}
        </div>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (reply.trim()) answer(reply.trim());
          }}
        >
          <input value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Trả lời TuTin" aria-label="Trả lời TuTin" className="min-h-11 flex-1 rounded-lg border border-[#c9daf0] px-3 text-base outline-none focus:border-[#1c4d8d]" />
          <button type="submit" disabled={!reply.trim()} className="min-h-11 rounded-lg bg-[#1c4d8d] px-4 text-base font-bold text-white disabled:opacity-50">
            Gửi
          </button>
        </form>
      </div>
    );
  }

  // Đang chạy: các bước gọn.
  const plan = state.plan.length ? planStatus(state) : [];
  const steps = plan.length ? plan.map((p) => ({ id: p.step.id, label: p.step.label, status: p.status })) : state.steps.map((s) => ({ id: s.id, label: s.label, status: s.status === "done" ? "done" : s.status === "error" ? "error" : "running" }));
  return (
    <div className="flex flex-col gap-2 rounded-2xl border border-[#c9daf0] bg-white p-3" role="status">
      <p className="flex items-center gap-2 text-base font-bold text-[#0f2854]">
        <IconLogo className="size-5 text-[#1c4d8d]" /> {block.label}
      </p>
      <ol className="flex flex-col gap-1.5">
        {steps.slice(-6).map((s) => (
          <li key={s.id} className="flex items-start gap-2 text-sm text-[#2b3f61]">
            {s.status === "done" ? (
              <IconCheck className="mt-0.5 size-4 shrink-0 text-[#0b6b3a]" />
            ) : s.status === "error" ? (
              <IconAlert className="mt-0.5 size-4 shrink-0 text-[#b45309]" />
            ) : s.status === "running" ? (
              <span className="mt-0.5 size-4 shrink-0 animate-spin rounded-full border-2 border-[#bde8f5] border-t-[#1c4d8d] motion-reduce:animate-none" />
            ) : (
              <span className="mt-1.5 size-2 shrink-0 rounded-full bg-[#c9daf0]" />
            )}
            <span className={s.status === "pending" || s.status === "skipped" ? "text-[#8193ad]" : ""}>{s.label}</span>
          </li>
        ))}
        {!steps.length && <li className="text-sm text-[#55657f]">Đang bắt đầu…</li>}
      </ol>
    </div>
  );
}
