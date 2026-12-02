import type { Metadata } from "next";
import { Suspense } from "react";
import { CheckoutPage } from "@/components/cho-mau/checkout-page";

export const metadata: Metadata = { title: "Thanh toán – Chợ Mẫu (sàn mô phỏng)", robots: { index: false } };

// Đọc ?mua_ngay=1 ở trình duyệt nên bọc Suspense.
export default function Page() {
  return (
    <Suspense fallback={null}>
      <CheckoutPage />
    </Suspense>
  );
}
