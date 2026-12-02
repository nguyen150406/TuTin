"use client";

import type { Reason, Resolution } from "@/lib/cho-mau/catalog";
import type { Order } from "@/lib/cho-mau/catalog";
import type { PaymentMethod, ShippingMethod } from "@/lib/cho-mau/pricing";
import type { ProductOption } from "@/lib/cho-mau/products";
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

export type CheckoutLine = { product_id: string; options: Record<string, string>; quantity: number };

export const checkout = (body: { lines: CheckoutLine[]; shipping_method: ShippingMethod; payment_method: PaymentMethod; voucher?: string }) =>
  post<{ checkout_id: string; orders: Order[] }>("/api/cho-mau/dat-hang", body);

export const cancelOrder = (order_id: string, reason: string) => post<{ order: Order }>("/api/cho-mau/don/huy", { order_id, reason }).then((d) => d.order);
export const confirmReceived = (order_id: string) => post<{ order: Order }>("/api/cho-mau/don/da-nhan", { order_id }).then((d) => d.order);

export type MiniProduct = { id: string; name: string; img: string; price: number; list_price?: number; cat: string; options: ProductOption[]; shop: string; return_days: number };

export async function fetchProducts(ids: string[]): Promise<MiniProduct[]> {
  if (!ids.length) return [];
  const res = await fetch("/api/cho-mau/san-pham", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids }) });
  if (!res.ok) throw new Error("Không tải được sản phẩm");
  return ((await res.json()) as { products: MiniProduct[] }).products;
}

export const submitReturn = (r: { order_id: string; reason: Reason; resolution: Resolution; description: string; evidence: string[]; check_id?: string }) =>
  post<{ return: ReturnView }>("/api/cho-mau/tra-hang", r).then((d) => d.return);

export const cancelReturn = (return_id: string) => post<{ return: ReturnView }>("/api/cho-mau/tra-hang/huy", { return_id }).then((d) => d.return);

/** "2026-12-03" hoặc thời điểm ISO → "03/12" (theo giờ Việt Nam). */
export const ddmm = (iso: string) => {
  const [, m, d] = (iso.length > 10 ? new Date(Date.parse(iso) + 7 * 3600_000).toISOString() : iso).slice(0, 10).split("-");
  return `${d}/${m}`;
};

export const hhmm = (iso: string) => new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
