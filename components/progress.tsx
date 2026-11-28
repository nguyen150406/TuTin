"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { detectPlatform, PLATFORM_LABEL, planStatus, sourcesSeen, type PlanItemStatus, type UiState } from "@/lib/ui/check-state";
import { IconAlert, IconCheck } from "./icons";

// Màn "TuTin đang làm" (SAA-40, docs/03 mục 3.3): kế hoạch + từng bước theo thời gian thực.

const SLOW_MS = 25_000;

function Marker({ status }: { status: PlanItemStatus }) {
  if (status === "done")
    return (
      <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-teal-700 text-white">
        <IconCheck className="size-4" />
        <span className="sr-only">Xong</span>
      </span>
    );
  if (status === "running")
    return (
      <span className="flex size-7 shrink-0 items-center justify-center">
        <span className="size-5 animate-spin rounded-full border-[3px] border-teal-200 border-t-teal-700 motion-reduce:animate-none" />
        <span className="sr-only">Đang làm</span>
      </span>
    );
  if (status === "error")
    return (
      <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-800">
        <IconAlert className="size-4" />
        <span className="sr-only">Không làm được</span>
      </span>
    );
  if (status === "skipped")
    return (
      <span className="flex size-7 shrink-0 items-center justify-center text-stone-400">
        –<span className="sr-only">Bỏ qua</span>
      </span>
    );
  return (
    <span className="flex size-7 shrink-0 items-center justify-center">
      <span className="size-5 rounded-full border-2 border-stone-300" />
      <span className="sr-only">Chờ</span>
    </span>
  );
}

/** Trạng thái mạng của trình duyệt (sự kiện online / offline). Lúc dựng ở server coi như có mạng. */
function subscribeOnline(cb: () => void): () => void {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
}
const useOnline = () => useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);

/** startedAt không có khi mở lại trang bằng ?id=… → tính giờ từ lúc màn này hiện. */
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
  const online = useOnline();

  return (
    <section className="flex flex-col gap-5" aria-live="polite">
      <div>
        <p className="text-base text-stone-500">{platform ? PLATFORM_LABEL[platform] : "Đang kiểm tra"}</p>
        <h1 className="text-2xl font-bold text-stone-900">TuTin đang kiểm tra giúp bạn</h1>
      </div>

      <div className="rounded-2xl border border-stone-200 bg-white p-4">
        <h2 className="text-base font-semibold text-stone-700">Kế hoạch của TuTin</h2>
        {rows.length === 0 ? (
          <p className="mt-3 flex items-center gap-3 text-lg text-stone-700">
            <Marker status="running" /> Đang đọc link…
          </p>
        ) : (
          <ol className="mt-3 flex flex-col gap-3">
            {rows.map(({ step, status, children }) => {
              // Dòng phụ: việc đang làm, hoặc kết quả gần nhất; bỏ nếu chỉ lặp lại tên bước.
              const last = [children.find((c) => c.status === "running"), ...[...children].reverse().filter((c) => c.detail)].find(
                (c) => c && !(c.status === "running" && c.label === step.label),
              );
              return (
                <li key={step.id} className="flex gap-3">
                  <Marker status={status} />
                  <div className="min-w-0">
                    <p className={`text-lg leading-7 ${status === "pending" || status === "skipped" ? "text-stone-400" : "text-stone-900"}`}>{step.label}</p>
                    {last && (status === "running" || status === "done" || status === "error") && (
                      <p className="truncate text-base text-stone-500">{last.status === "running" ? `${last.label}…` : last.detail}</p>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </div>

      <p className="text-base text-stone-500">
        {seen > 0 ? `Đã xem ${seen} nguồn · ` : ""}
        {seconds} giây
      </p>
      {!online && (
        <p role="status" className="flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-lg text-amber-900">
          <IconAlert className="mt-1 size-5 shrink-0" />
          Điện thoại đang mất mạng. TuTin vẫn kiểm tra tiếp, có mạng lại là thấy kết quả.
        </p>
      )}
      {online && now - t0 > SLOW_MS && <p className="text-base text-stone-600">Món này cần kiểm tra kỹ, gần xong rồi.</p>}
    </section>
  );
}
