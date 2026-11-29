import type { MetadataRoute } from "next";

// PWA (SAA-43): cài lên màn hình chính; trên Android hiện trong bảng "Chia sẻ" của Shopee / TikTok / trình duyệt.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "TuTin – Hỏi trước khi mua",
    short_name: "TuTin",
    description: "Dán link sản phẩm, TuTin kiểm tra giúp: có nên mua không, mua ở đâu rẻ mà uy tín, có dấu hiệu lừa đảo không.",
    lang: "vi",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#f3f6f3",
    theme_color: "#f3f6f3",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    share_target: { action: "/chia-se", method: "GET", params: { title: "title", text: "text", url: "url" } },
  } as MetadataRoute.Manifest;
}
