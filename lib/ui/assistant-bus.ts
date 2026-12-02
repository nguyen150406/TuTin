"use client";

import { useEffect, useSyncExternalStore } from "react";

// Nối các trang của sàn với trợ lý TuTin: trang báo "người dùng đang xem gì" (ngữ cảnh),
// nút bất kỳ có thể mở trợ lý và gửi sẵn một câu hỏi (askTuTin).

export type PageKind = "home" | "product" | "cart" | "checkout" | "orders" | "order" | "shop" | "budget" | "profile" | "favorites" | "other";
export type AssistantContext = { page: PageKind; product_id?: string; order_id?: string; query?: string; cat?: string; title?: string };

const OTHER: AssistantContext = { page: "other" };
let ctx: AssistantContext = OTHER;
const subs = new Set<() => void>();

export function setAssistantContext(c: AssistantContext) {
  ctx = c;
  subs.forEach((f) => f());
}

/** Ngữ cảnh hiện tại (đọc lúc gửi câu hỏi, không cần render lại). */
export const getAssistantContext = () => ctx;

export function useAssistantContext(): AssistantContext {
  return useSyncExternalStore(
    (cb) => {
      subs.add(cb);
      return () => subs.delete(cb);
    },
    () => ctx,
    () => OTHER,
  );
}

/** Trang gọi để báo ngữ cảnh cho trợ lý (tự gỡ khi rời trang). */
export function usePageContext(c: AssistantContext) {
  const k = JSON.stringify(c);
  useEffect(() => {
    setAssistantContext(JSON.parse(k) as AssistantContext);
    return () => setAssistantContext(OTHER);
  }, [k]);
}

export const ASK_EVENT = "tutin:ask";
export const OPEN_EVENT = "tutin:open";

/** Mở trợ lý và gửi câu hỏi. */
export function askTuTin(text: string) {
  window.dispatchEvent(new CustomEvent(ASK_EVENT, { detail: { text } }));
}

export function openTuTin() {
  window.dispatchEvent(new Event(OPEN_EVENT));
}
