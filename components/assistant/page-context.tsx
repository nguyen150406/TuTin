"use client";

import { usePageContext, type AssistantContext } from "@/lib/ui/assistant-bus";

/** Đặt trong trang (kể cả trang server) để trợ lý biết người dùng đang xem gì. */
export function PageContext(props: AssistantContext) {
  usePageContext(props);
  return null;
}
