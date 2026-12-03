"use client";

import { useCallback, useEffect, useReducer, useRef } from "react";
import type { Profile } from "@/lib/personal/profile";
import { parseEvents, type CheckEvent } from "@/lib/schema/events";
import { INITIAL, reduce, type ViewLike } from "./check-state";

// Hook chạy một lượt kiểm từ trình duyệt (docs/02 mục 8): POST → đọc SSE bằng fetch + ReadableStream;
// mất kết nối (chuyển app, mạng chập chờn) → hỏi lại GET /api/check/[id] mỗi 2 giây; ?id=… trên URL
// để quay lại trang vẫn thấy tiến trình / kết quả, không chạy lại từ đầu.

const POLL_MS = 2000;
/** Hỏi lại quá lâu mà lượt vẫn "đang chạy" (server treo / khởi động lại) → báo lỗi có nút Thử lại. Runner tự dừng ở mốc cứng ~90 giây. */
export const POLL_GIVE_UP_MS = 4 * 60_000;

const offline = () => typeof navigator !== "undefined" && navigator.onLine === false;

export type CaseExtra = {
  qr?: string[];
  hints?: {
    task?: "auto" | "thanh_toan" | "sau_mua" | "gia_dinh";
    for_relative?: boolean;
    order_paid?: boolean;
    expected_name?: string;
    platform?: "shopee" | "tiktok" | "lazada" | "tiki" | "khac";
    received_at?: string;
    return_days?: number;
    family_owner?: string;
  };
};

/**
 * Đọc luồng SSE, gọi onEvent cho từng sự kiện. Lượt không còn là lượt đang xem (người dùng đổi mục trên menu, về ô nhập,
 * chạy lượt khác) thì huỷ luồng và bỏ mọi sự kiện còn lại, để kết quả cũ không hiện đè lên màn mới.
 */
export async function readEvents(body: ReadableStream<Uint8Array>, onEvent: (e: CheckEvent) => void, isCurrent: () => boolean): Promise<{ finished: boolean; stale: boolean }> {
  const reader = body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  let finished = false;
  for (;;) {
    const { value, done } = await reader.read();
    if (!isCurrent()) {
      void reader.cancel().catch(() => {});
      return { finished, stale: true };
    }
    if (done) break;
    const { events, rest } = parseEvents(buf + dec.decode(value, { stream: true }));
    buf = rest;
    for (const e of events) {
      if (e.event === "done") finished = true;
      onEvent(e);
    }
  }
  return { finished, stale: false };
}

export function useCheck(opts: { syncUrl?: boolean; resumeId?: string } = {}) {
  const syncUrl = opts.syncUrl !== false;
  const resumeId = opts.resumeId;
  const [state, dispatch] = useReducer(reduce, INITIAL);
  const streaming = useRef(false);
  const polling = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const idRef = useRef<string | undefined>(undefined);
  /** Câu trả lời đang gửi (chặn chạm hai lần); lượt mới / về trang chủ thì bỏ. */
  const answering = useRef<symbol | undefined>(undefined);
  /** Tăng mỗi khi chạy lượt mới hoặc về ô nhập: luồng / lượt hỏi lại của lượt cũ thấy số đổi thì tự bỏ. */
  const epoch = useRef(0);
  const phaseRef = useRef(state.phase);
  // Cập nhật sau mỗi lần vẽ (không ghi ref ngay trong lúc vẽ); chỉ trình xử lý sự kiện đọc hai ref này.
  useEffect(() => {
    phaseRef.current = state.phase;
    idRef.current = state.checkId;
  });

  const stopPolling = () => {
    clearTimeout(polling.current);
    polling.current = undefined;
  };

  const poll = useCallback((id: string) => {
    stopPolling();
    const since = Date.now();
    const my = epoch.current;
    const again = () => {
      // Mất mạng thì chờ tiếp (màn tiến trình đã báo), chỉ bỏ cuộc khi có mạng mà lượt vẫn không xong.
      if (!offline() && Date.now() - since > POLL_GIVE_UP_MS) {
        polling.current = undefined;
        dispatch({ type: "fail", code: "lau_qua", message: "Hỏi lại quá lâu" });
      } else polling.current = setTimeout(tick, POLL_MS);
    };
    const tick = async () => {
      try {
        const res = await fetch(`/api/check/${id}`, { cache: "no-store" });
        if (epoch.current !== my) return;
        if (res.status === 404) {
          polling.current = undefined;
          dispatch({ type: "fail", code: "khong_tim_thay_luot", message: "Lượt kiểm này đã hết hạn" });
          return;
        }
        if (!res.ok) return again(); // 5xx khi server đang khởi động lại: hỏi tiếp
        const view = (await res.json()) as ViewLike;
        if (epoch.current !== my) return;
        dispatch({ type: "view", view });
        if (view.status === "running") again();
        else polling.current = undefined;
      } catch {
        if (epoch.current === my) again(); // mất mạng: lượt vẫn chạy trên server, hỏi tiếp khi có mạng
      }
    };
    void tick();
  }, []);

  const run = useCallback(
    async (body: Record<string, unknown>) => {
      stopPolling();
      streaming.current = true;
      const my = epoch.current;
      const current = () => epoch.current === my;
      let id = typeof body.check_id === "string" ? body.check_id : undefined;
      try {
        const res = await fetch("/api/check", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
        if (!current()) return;
        if (!res.ok || !res.body) {
          const err = (await res.json().catch(() => ({}))) as { code?: string; message?: string };
          // Trả lời câu hỏi cho lượt đã hết hạn (server khởi động lại / quá 1 giờ) → API trả 404 khong_tim_thay.
          const code = res.status === 404 && body.check_id ? "khong_tim_thay_luot" : (err.code ?? "loi_he_thong");
          dispatch({ type: "fail", code, message: err.message ?? `HTTP ${res.status}` });
          return;
        }
        const { finished, stale } = await readEvents(
          res.body,
          (e) => {
            if (e.event === "accepted") {
              id = e.data.check_id;
              if (syncUrl) setUrlId(id);
            }
            dispatch({ type: "event", event: e });
          },
          current,
        );
        if (stale) return;
        if (!finished && id) poll(id); // luồng đứt giữa chừng
      } catch {
        if (!current()) return;
        if (id) poll(id);
        else dispatch({ type: "fail", code: offline() ? "mat_mang" : "loi_he_thong", message: "Không gửi được yêu cầu" });
      } finally {
        streaming.current = false;
      }
    },
    [poll, syncUrl],
  );

  /**
   * extra: chế độ bảo vệ – payload QR đã giải mã trên máy + gợi ý từ form (lib/check/service.ts CaseHintsSchema).
   * image: ảnh chụp màn hình đã nén (F4), chỉ gửi kèm lượt này, không lưu trên server.
   */
  const start = useCallback(
    (input: string, extra?: CaseExtra, image?: string, profile?: Profile) => {
      answering.current = undefined;
      epoch.current++;
      dispatch({ type: "start", input });
      void run({ input, ...(extra?.qr?.length ? { qr: extra.qr } : {}), ...(extra?.hints ? { hints: extra.hints } : {}), ...(image ? { image } : {}), ...(profile ? { profile } : {}) });
    },
    [run],
  );

  /** profile: hồ sơ trên máy, gửi lại khi trả lời câu tư vấn hỏi lại (máy chủ không giữ hồ sơ giữa hai lần gọi). */
  const answer = useCallback(
    (text: string, profile?: Profile) => {
      // Chạm hai lần vào gợi ý trước khi máy chủ kịp trả lời (màn câu hỏi còn hiện): chỉ gửi một câu trả lời.
      if (!idRef.current || answering.current) return;
      const token = Symbol();
      answering.current = token;
      void run({ check_id: idRef.current, answer: text, ...(profile ? { profile } : {}) }).finally(() => {
        if (answering.current === token) answering.current = undefined;
      });
    },
    [run],
  );

  const reset = useCallback(() => {
    answering.current = undefined;
    epoch.current++;
    stopPolling();
    if (syncUrl) setUrlId(undefined);
    dispatch({ type: "reset" });
  }, [syncUrl]);

  // Mở trang có ?id=… (hoặc khung chat dựng lại một lượt đã chạy) → lấy lại tiến trình / kết quả.
  useEffect(() => {
    const id = resumeId ?? (syncUrl ? new URLSearchParams(window.location.search).get("id") : null);
    if (id) poll(id);
    return stopPolling;
  }, [poll, resumeId, syncUrl]);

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
