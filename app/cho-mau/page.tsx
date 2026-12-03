import type { Metadata } from "next";
import { Suspense } from "react";
import { ChoMauFrame } from "@/components/cho-mau/frame";
import { Storefront } from "@/components/cho-mau/storefront";
import { CATEGORIES, PRODUCTS, PRODUCTS_FETCHED_AT, toCard } from "@/lib/cho-mau/products";

export const metadata: Metadata = { title: "Chợ Mẫu – sàn mô phỏng để thử TuTin", robots: { index: false } };

const fetchedOn = new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(PRODUCTS_FETCHED_AT));

// Sàn thương mại điện tử MÔ PHỎNG (lib/cho-mau): hàng thật lấy từ Tiki, đặt hàng không trừ tiền,
// để TuTin thể hiện việc làm thay người mua (kiểm giá trước khi mua, gửi yêu cầu trả hàng sau khi mua).
export default function Page() {
  const cards = PRODUCTS.map(toCard);
  return (
    <ChoMauFrame query={false} source={fetchedOn}>
      <Suspense fallback={<p className="py-10 text-center text-base text-[#55625f]">Đang bày hàng…</p>}>
        <Storefront products={cards} categories={CATEGORIES} />
      </Suspense>
    </ChoMauFrame>
  );
}
