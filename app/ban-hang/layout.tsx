import type { Metadata } from "next";

// Kênh người bán dùng chung chữ Plus Jakarta Sans (app/layout.tsx) và bảng màu Xanh tin cậy với trang người mua.
export const metadata: Metadata = {
  title: "TuTin Kênh người bán – gom số liệu Shopee, TikTok Shop, Lazada, Tiki",
  description: "Một nơi xem doanh thu, phí, lãi, tồn kho của shop trên nhiều sàn, có trợ lý AI phân tích và gợi ý nhập hàng.",
};

export default function BanHangLayout({ children }: LayoutProps<"/ban-hang">) {
  return <div className="flex flex-1 flex-col">{children}</div>;
}
