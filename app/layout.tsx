import type { Metadata, Viewport } from "next";
import { Be_Vietnam_Pro, JetBrains_Mono, Newsreader } from "next/font/google";
import "./globals.css";

// Báo Tiêu Dùng: Newsreader cho tiêu đề biên tập, Be Vietnam Pro cho thân bài & số giá (≥ 18px), JetBrains Mono cho số liệu kỹ thuật (STK đã che, mã BIN).
const newsreader = Newsreader({
  variable: "--font-newsreader",
  subsets: ["latin", "vietnamese"],
  weight: ["500", "600", "700"],
});

const bvp = Be_Vietnam_Pro({
  variable: "--font-bvp",
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600", "700"],
});

const jbMono = JetBrains_Mono({
  variable: "--font-jbmono",
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600"],
});

export const metadata: Metadata = {
  title: "TuTin – Kiểm chứng trước khi mua và chuyển tiền",
  description:
    "Dán link sản phẩm hoặc tin nhắn đòi chuyển tiền, TuTin đối chiếu giá uy tín, soi dấu hiệu lừa đảo và giữ bằng chứng có nguồn.",
  // Mở từ màn hình chính iPhone như app (SAA-43); Android dùng app/manifest.ts.
  appleWebApp: { capable: true, title: "TuTin", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#faf6ee",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="vi" className={`${newsreader.variable} ${bvp.variable} ${jbMono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-sans">{children}</body>
    </html>
  );
}
