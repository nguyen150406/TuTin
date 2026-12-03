import type { Metadata } from "next";
import { CartPage } from "@/components/cho-mau/cart-page";

export const metadata: Metadata = { title: "Giỏ hàng – Chợ Mẫu (sàn mô phỏng)", robots: { index: false } };

export default function Page() {
  return <CartPage />;
}
