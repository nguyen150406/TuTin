"use client";

import { useCallback, useEffect, useReducer, useRef } from "react";
import { parseEvents } from "@/lib/schema/events";
import { INITIAL, reduce, type ViewLike } from "./check-state";

// Hook chạy một lượt kiểm từ trình duyệt (docs/02 mục 8): POST → đọc SSE bằng fetch + ReadableStream;
// mất kết nối (chuyển app, mạng chập chờn) → hỏi lại GET /api/check/[id] mỗi 2 giây; ?id=… trên URL
// để quay lại trang vẫn thấy tiến trình / kết quả, không chạy lại từ đầu.

const POLL_MS = 2000;

export function useCheck() {
  const [state, dispatch] = useReducer(reduce, INITIAL);
  const streaming = useRef(false);
  const polling = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const idRef = useRef<string | undefined>(undefined);
  const phaseRef = useRef(state.phase);
  phaseRef.current = state.phase;
  idRef.current = state.checkId;

  const stopPolling = () => {
    clearTimeout(polling.current);
    polling.current = undefined;
  };

  const poll = useCallback((id: string) => {
    stopPolling();
    const tick = async () => {
      try {
        const res = await fetch(`/api/check/${id}`, { cache: "no-store" });
        if (res.status === 404) {
          dispatch({ type: "fail", code: "khong_tim_thay_luot", message: "Lượt kiểm này đã hết hạn" });
          return;
        }
        const view = (await res.json()) as ViewLike;
        dispatch({ type: "view", view });
        if (view.status === "running") polling.current = setTimeout(tick, POLL_MS);
      } catch {
        polling.current = setTimeout(tick, POLL_MS); // mất mạng: thử lại
      }
    };
    void tick();
  }, []);

  const run = useCallback(
    async (body: Record<string, string>) => {
      stopPolling();
      streaming.current = true;
      let id: string | undefined = body.check_id;
      try {
        const res = await fetch("/api/check", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
        if (!res.ok || !res.body) {
          const err = (await res.json().catch(() => ({}))) as { code?: string; message?: string };
          dispatch({ type: "fail", code: err.code ?? "loi_he_thong", message: err.message ?? `HTTP ${res.status}` });
          return;
        }
        const reader = res.body.getReader();
        const dec = new TextDecoder();
        let buf = "";
        let finished = false;
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          const { events, rest } = parseEvents(buf + dec.decode(value, { stream: true }));
          buf = rest;
          for (const e of events) {
            if (e.event === "accepted") {
              id = e.data.check_id;
              setUrlId(id);
            }
            if (e.event === "done") finished = true;
            dispatch({ type: "event", event: e });
          }
        }
        if (!finished && id) poll(id); // luồng đứt giữa chừng
      } catch {
        if (id) poll(id);
        else dispatch({ type: "fail", code: "loi_he_thong", message: "Không gửi được yêu cầu" });
      } finally {
        streaming.current = false;
      }
    },
    [poll],
  );

  const start = useCallback(
    (input: string) => {
      dispatch({ type: "start", input });
      void run({ input });
    },
    [run],
  );

  const answer = useCallback(
    (text: string) => {
      if (!idRef.current) return;
      void run({ check_id: idRef.current, answer: text });
    },
    [run],
  );

  const reset = useCallback(() => {
    stopPolling();
    setUrlId(undefined);
    dispatch({ type: "reset" });
  }, []);

  // Mở trang có ?id=… → lấy lại tiến trình / kết quả.
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("id");
    if (id) poll(id);
    return stopPolling;
  }, [poll]);

  // Quay lại tab khi đang chạy mà luồng đã đứt (iOS hay ngắt khi chuyển app) → hỏi lại.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible" && phaseRef.current === "running" && !streaming.current && !polling.current && idRef.current) poll(idRef.current);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [poll]);

  return { state, start, answer, reset };
}

function setUrlId(id: string | undefined) {
  const url = new URL(window.location.href);
  if (id) url.searchParams.set("id", id);
  else url.searchParams.delete("id");
  window.history.replaceState(null, "", url);
}
