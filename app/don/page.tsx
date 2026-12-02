import type { Metadata } from "next";
import { ChoMauOrders } from "@/components/cho-mau/orders";

export const metadata: Metadata = { title: "Đơn mua – Chợ Mẫu (sàn mô phỏng)", robots: { index: false } };

export default function Page() {
  return <ChoMauOrders />;
}
