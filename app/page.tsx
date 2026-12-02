import type { Metadata } from "next";
import { Suspense } from "react";
import { PageContext } from "@/components/assistant/page-context";
import { ChoMauFrame } from "@/components/cho-mau/frame";
import { Storefront } from "@/components/cho-mau/storefront";
import { CATEGORIES, PRODUCTS, PRODUCTS_FETCHED_AT, toCard } from "@/lib/cho-mau/products";

export const metadata: Metadata = { title: "Chợ Mẫu × TuTin – sàn mô phỏng có trợ lý mua sắm", description: "Sàn thương mại điện tử mô phỏng với trợ lý TuTin: soạn giỏ theo ngân sách, chọn size theo số đo, đặt hàng, đổi trả và kiểm tra lừa đảo." };

const fetchedOn = new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(PRODUCTS_FETCHED_AT));

// Trang chủ: sàn thương mại điện tử MÔ PHỎNG Chợ Mẫu (hàng thật lấy từ Tiki, đặt hàng không trừ tiền),
// trợ lý TuTin sống trong sàn: soạn giỏ, chọn size, đặt hàng, theo dõi đơn, đổi trả, giữ ngân sách.
export default function Page() {
  const cards = PRODUCTS.map(toCard);
  return (
    <ChoMauFrame query={false} source={fetchedOn}>
      <PageContext page="home" />
      <Suspense fallback={<p className="py-10 text-center text-base text-[#55625f]">Đang bày hàng…</p>}>
        <Storefront products={cards} categories={CATEGORIES} />
      </Suspense>
    </ChoMauFrame>
  );
}
