import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  // Trang chia sẻ /r/[id] (SAA-36): metadata đọc DB nên mặc định được stream vào <body>. Trình xem trước link của Zalo
  // không nằm trong danh sách bot mặc định của Next → chờ metadata cho mọi trình duyệt để thẻ og luôn ở <head>
  // (metadata chỉ tốn một lần đọc DB; các trang khác metadata tĩnh).
  htmlLimitedBots: /.*/,
  partialPrefetching: true,
  // Phần người bán: Postgres nhúng (PGlite, có file wasm) chỉ dùng ở máy dev khi chưa có DATABASE_URL – không gói vào bundle.
  serverExternalPackages: ["@electric-sql/pglite"],
  // Đã bỏ sàn mô phỏng Chợ Mẫu (03/12/2026), trang kiểm tra về "/": link cũ chuyển về trang chủ (Next giữ nguyên ?q=…).
  // /ho-so và /ngan-sach đã có lại (cá nhân hóa, cùng ngày) nên không chuyển hướng.
  async redirects() {
    const old = ["/kiem-tra", "/sp/:path*", "/gio-hang", "/thanh-toan", "/don", "/don/:path*", "/shop/:path*", "/yeu-thich", "/cho-mau", "/cho-mau/:path*"];
    return old.map((source) => ({ source, destination: "/", permanent: false }));
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
