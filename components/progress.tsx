"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { detectPlatform, PLATFORM_LABEL, planStatus, sourcesSeen, type PlanItemStatus, type UiState } from "@/lib/ui/check-state";
import { IconAlert, IconCheck, IconWifiOff } from "./icons";
import { card } from "./ui";

// Màn "TuTin đang làm" theo phong cách Báo Tiêu Dùng: đường tiến trình biên tập rõ ràng.

const SLOW_MS = 25_000;

function Marker({ status }: { status: PlanItemStatus }) {
  if (status === "done")
    return (
      <span className="relative z-10 flex size-8 shrink-0 items-center justify-center rounded-md bg-brand text-white">
        <IconCheck className="size-4" />
        <span className="sr-only">Xong</span>
      </span>
    );
  if (status === "running")
    return (
      <span className="relative z-10 flex size-8 shrink-0 items-center justify-center rounded-md border border-brand bg-surface">
        <span className="size-5 animate-spin rounded-full border-[2.5px] border-brand-soft border-t-brand motion-reduce:animate-none" />
        <span className="sr-only">Đang làm</span>
      </span>
    );
  if (status === "error")
    return (
      <span className="relative z-10 flex size-8 shrink-0 items-center justify-center rounded-md border border-wait-line bg-wait-soft text-wait">
        <IconAlert className="size-4" />
        <span className="sr-only">Không làm được</span>
      </span>
    );
  return (
    <span className="relative z-10 flex size-8 shrink-0 items-center justify-center rounded-md border border-line-strong bg-paper">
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

  return (
    <section className="flex flex-col gap-6" aria-live="polite">
      <div className="flex flex-col gap-1.5 border-b border-line pb-4">
        <h1 className="font-serif text-[1.875rem] font-semibold leading-tight tracking-[-0.02em] text-ink">TuTin đang kiểm tra giúp bạn</h1>
        {platform && <p className="text-base font-medium text-ink-3">Nguồn đang xem: {PLATFORM_LABEL[platform]}</p>}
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
                    <span aria-hidden className={`absolute left-4 top-8 bottom-0 w-px -translate-x-1/2 ${status === "done" ? "bg-brand" : "bg-line"}`} />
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
        <p className="mt-5 flex items-center justify-between border-t border-line pt-4 text-base text-ink-3">
          <span>{seen > 0 ? `Đã xem ${seen} nguồn` : doneCount > 0 ? `Xong ${doneCount} việc` : "Đang bắt đầu"}</span>
          <span className="tabular-nums">{seconds} giây</span>
        </p>
      </div>

      {!online && (
        <p role="status" className="flex items-start gap-3 rounded-md border border-wait-line bg-wait-soft p-4 text-lg leading-relaxed text-wait">
          <IconWifiOff className="mt-1 size-5 shrink-0" />
          Điện thoại đang mất mạng. TuTin vẫn kiểm tra tiếp, có mạng lại là thấy kết quả.
        </p>
      )}
      {online && now - t0 > SLOW_MS && <p className="text-base leading-relaxed text-ink-2">Việc này cần kiểm tra kỹ hơn một chút, gần xong rồi.</p>}
    </section>
  );
}
