import type { Metadata } from "next";
import { Be_Vietnam_Pro } from "next/font/google";

// Kênh người bán dùng chữ Be Vietnam Pro như TrustMart (biến --font-bvp, áp trong lớp .tm).
const bvp = Be_Vietnam_Pro({ variable: "--font-bvp", subsets: ["latin", "vietnamese"], weight: ["400", "500", "600", "700", "800"] });

export const metadata: Metadata = {
  title: "TuTin Kênh người bán – gom số liệu Shopee, TikTok Shop, Lazada, Tiki",
  description: "Một nơi xem doanh thu, phí, lãi, tồn kho của shop trên nhiều sàn, có trợ lý AI phân tích và gợi ý nhập hàng.",
};

export default function BanHangLayout({ children }: LayoutProps<"/ban-hang">) {
  return <div className={`${bvp.variable} flex flex-1 flex-col`}>{children}</div>;
}
