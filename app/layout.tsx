import type { Metadata, Viewport } from "next";
import { JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import { TEXT_SIZE_BOOT } from "@/lib/ui/text-size-boot";
import "./globals.css";

// Xanh tin cậy: Plus Jakarta Sans cho tiêu đề, thân bài và số giá; JetBrains Mono cho số liệu kỹ thuật (STK đã che, mã nguồn).
const pjs = Plus_Jakarta_Sans({
  variable: "--font-pjs",
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600", "700", "800"],
});

const jbMono = JetBrains_Mono({
  variable: "--font-jbmono",
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600", "700"],
});

export const metadata: Metadata = {
  title: "TuTin – Kiểm tra trước khi mua · Kênh người bán",
  description:
    "Người mua: dán link, tên sản phẩm hoặc tin nhắn đòi chuyển tiền, TuTin so giá ở nơi uy tín, soi đánh giá và dấu hiệu lừa đảo, có nguồn. Người bán: gom số liệu nhiều sàn, lãi thật, tồn kho, trợ lý AI.",
  // Mở từ màn hình chính iPhone như app (SAA-43); Android dùng app/manifest.ts.
  appleWebApp: { capable: true, title: "TuTin", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0f2854",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // suppressHydrationWarning: script dưới đây đặt style="font-size:125%" lên <html> trước khi React nạp; extension trình duyệt
    // (dark mode, dịch trang...) cũng hay chèn class vào <html> trước khi React hydrate.
    <html lang="vi" className={`${pjs.variable} ${jbMono.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        {/* Chữ lớn áp dụng trước khi vẽ trang, không nhảy cỡ chữ lúc tải (lib/ui/text-size-boot.ts). */}
        <script dangerouslySetInnerHTML={{ __html: TEXT_SIZE_BOOT }} />
      </head>
      <body className="flex min-h-full flex-col font-sans">{children}</body>
    </html>
  );
}
