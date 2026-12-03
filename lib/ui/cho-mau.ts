"use client";

import type { Reason, Resolution } from "@/lib/cho-mau/catalog";
import type { Order } from "@/lib/cho-mau/catalog";
import type { OrderView, ReturnView } from "@/lib/cho-mau/service";
import { getFamilyKey } from "./family-key";

// Gọi "API của sàn" Chợ Mẫu từ trình duyệt bằng khóa thiết bị (cùng khóa với tính năng người thân).

export type { OrderView, ReturnView };

async function post<T>(url: string, body: Record<string, unknown>): Promise<T> {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ buyer_key: getFamilyKey(true), ...body }) });
  const data = (await res.json().catch(() => ({}))) as T & { message?: string };
  if (!res.ok) throw new Error(data.message ?? "Chợ Mẫu đang bận, bạn thử lại nhé");
  return data;
}

export const fetchOrders = () => post<{ orders: OrderView[] }>("/api/cho-mau/don", {}).then((d) => d.orders);

export const placeOrder = (product_id: string, options: Record<string, string>) => post<{ order: Order }>("/api/cho-mau/dat-hang", { product_id, options }).then((d) => d.order);

export const submitReturn = (r: { order_id: string; reason: Reason; resolution: Resolution; description: string; evidence: string[]; check_id?: string }) =>
  post<{ return: ReturnView }>("/api/cho-mau/tra-hang", r).then((d) => d.return);

export const cancelReturn = (return_id: string) => post<{ return: ReturnView }>("/api/cho-mau/tra-hang/huy", { return_id }).then((d) => d.return);

export const ddmm = (iso: string) => {
  const [, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}`;
};

export const hhmm = (iso: string) => new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
