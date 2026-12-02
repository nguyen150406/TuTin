"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { detectPlatform, PLATFORM_LABEL, planStatus, sourcesSeen, type PlanItemStatus, type UiState } from "@/lib/ui/check-state";
import { IconAlert, IconCheck, IconWifiOff } from "./icons";
import { card } from "./ui";

// Màn "TuTin đang làm" ("Xanh tin cậy"): thẻ xanh có vòng tiến độ + dòng thời gian từng bước.

const SLOW_MS = 25_000;

function Marker({ status }: { status: PlanItemStatus }) {
  if (status === "done")
    return (
      <span className="relative z-10 flex size-8 shrink-0 items-center justify-center rounded-full bg-go text-white">
        <IconCheck className="size-4" />
        <span className="sr-only">Xong</span>
      </span>
    );
  if (status === "running")
    return (
      <span className="relative z-10 flex size-8 shrink-0 items-center justify-center rounded-full border-2 border-brand bg-brand-soft">
        <span className="size-4 animate-spin rounded-full border-[2.5px] border-sky border-t-brand motion-reduce:animate-none" />
        <span className="sr-only">Đang làm</span>
      </span>
    );
  if (status === "error")
    return (
      <span className="relative z-10 flex size-8 shrink-0 items-center justify-center rounded-full bg-wait-soft text-wait">
        <IconAlert className="size-4" />
        <span className="sr-only">Không làm được</span>
      </span>
    );
  return (
    <span className="relative z-10 flex size-8 shrink-0 items-center justify-center rounded-full border-2 border-dashed border-line-strong bg-surface">
      <span className={`size-2.5 rounded-full ${status === "skipped" ? "bg-line-strong" : "bg-ink-3/40"}`} />
      <span className="sr-only">{status === "skipped" ? "Bỏ qua" : "Chờ"}</span>
    </span>
  );
}

function subscribeOnline(cb: () => void): () => void {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
}
const useOnline = () => useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);

/** Vòng tiến độ: phần trăm số bước đã xong (không phải thời gian dự đoán). */
function Ring({ pct }: { pct: number }) {
  const c = 2 * Math.PI * 46;
  return (
    <div className="relative size-24 shrink-0 sm:size-28">
      <svg viewBox="0 0 112 112" aria-hidden className="size-full -rotate-90">
        <circle cx="56" cy="56" r="46" fill="none" stroke="rgb(189 232 245 / 0.22)" strokeWidth="10" />
        <circle
          cx="56"
          cy="56"
          r="46"
          fill="none"
          stroke="#bde8f5"
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={`${(pct / 100) * c} ${c}`}
          className="transition-[stroke-dasharray] duration-700 ease-out motion-reduce:transition-none"
        />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-[1.625rem] font-extrabold tabular-nums tracking-[-0.04em]">
        {pct}%<span className="sr-only"> số bước đã xong</span>
      </span>
    </div>
  );
}

export function Progress({ state, startedAt }: { state: UiState; startedAt?: number }) {
  const [t0] = useState(() => startedAt ?? Date.now());
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, []);
  const seconds = Math.max(0, Math.round((now - t0) / 1000));
  const rows = planStatus(state);
  const platform = state.input ? detectPlatform(state.input) : undefined;
  const seen = sourcesSeen(state.steps);
  const doneCount = state.steps.filter((x) => x.status === "done").length;
  const online = useOnline();
  const finished = rows.filter((r) => r.status === "done" || r.status === "skipped" || r.status === "error").length;
  const pct = rows.length ? Math.max(6, Math.round((finished / rows.length) * 100)) : 6;

  return (
    <section className="flex flex-col gap-6" aria-live="polite">
      <div className="relative overflow-hidden rounded-lg bg-hero p-5 text-white shadow-card sm:p-6">
        <span aria-hidden className="rings -right-24 -top-28 w-80" />
        <div className="relative flex items-center gap-5">
          <Ring pct={pct} />
          <div className="min-w-0">
            <h1 className="text-[1.5rem] font-extrabold leading-tight tracking-[-0.03em] sm:text-[1.75rem]">TuTin đang kiểm tra giúp bạn</h1>
            {platform && <p className="mt-1 text-base font-medium text-white/80">Nguồn đang xem: {PLATFORM_LABEL[platform]}</p>}
            <p className="mt-1.5 text-base font-bold tabular-nums text-sky">Đã chạy {seconds} giây</p>
          </div>
        </div>
      </div>

      <div className={`${card} p-5`}>
        {rows.length === 0 ? (
          <p className="flex items-center gap-3 text-lg text-ink">
            <Marker status="running" /> Đang đọc nội dung…
          </p>
        ) : (
          <ol className="flex flex-col">
            {rows.map(({ step, status, children }, i) => {
              const last = [children.find((c) => c.status === "running"), ...[...children].reverse().filter((c) => c.detail)].find(
                (c) => c && !(c.status === "running" && c.label === step.label),
              );
              const active = status === "running";
              return (
                <li key={step.id} className="relative flex gap-4 pb-5 last:pb-0">
                  {i < rows.length - 1 && (
                    <span aria-hidden className={`absolute left-4 top-8 bottom-0 w-0.5 -translate-x-1/2 ${status === "done" ? "bg-go" : "bg-line"}`} />
                  )}
                  <Marker status={status} />
                  <div className="min-w-0 flex-1 pt-0.5">
                    <p className={`text-lg leading-7 ${active ? "font-bold text-ink" : status === "pending" || status === "skipped" ? "text-ink-3" : "font-medium text-ink"}`}>{step.label}</p>
                    {last && (active || status === "done" || status === "error") && (
                      <p className={`truncate text-base ${active ? "font-medium text-brand-ink" : "text-ink-3"}`}>{last.status === "running" ? `${last.label}…` : last.detail}</p>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
        <p className="mt-5 border-t border-line pt-4 text-base font-semibold text-ink-3">
          <span>{seen > 0 ? `Đã xem ${seen} nguồn` : doneCount > 0 ? `Xong ${doneCount} việc` : "Đang bắt đầu"}</span>
        </p>
      </div>

      {!online && (
        <p role="status" className="flex items-start gap-3 rounded-lg bg-wait-soft p-4 text-lg leading-relaxed text-wait">
          <IconWifiOff className="mt-1 size-5 shrink-0" />
          Điện thoại đang mất mạng. TuTin vẫn kiểm tra tiếp, có mạng lại là thấy kết quả.
        </p>
      )}
      {online && now - t0 > SLOW_MS && <p className="text-base leading-relaxed text-ink-2">Việc này cần kiểm tra kỹ hơn một chút, gần xong rồi.</p>}
    </section>
  );
}
