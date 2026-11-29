import type { Metadata, Viewport } from "next";
import { Be_Vietnam_Pro } from "next/font/google";
import "./globals.css";

// Be Vietnam Pro: thiết kế cho tiếng Việt, dấu chồng (ễ, ặ, ở) rõ ở cỡ nhỏ; cùng font với ảnh xem trước /r/[id].
const bvp = Be_Vietnam_Pro({
  variable: "--font-bvp",
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600", "700", "800"],
});

export const metadata: Metadata = {
  title: "TuTin – Hỏi trước khi mua",
  description:
    "Dán link sản phẩm, TuTin kiểm tra giúp bạn: có nên mua không, mua ở đâu rẻ mà uy tín, có dấu hiệu lừa đảo không.",
  // Mở từ màn hình chính iPhone như app (SAA-43); Android dùng app/manifest.ts.
  appleWebApp: { capable: true, title: "TuTin", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#f3f6f3",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="vi" className={`${bvp.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-sans">{children}</body>
    </html>
  );
}
