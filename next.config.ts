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
  // Chợ Mẫu (sàn mô phỏng) giờ là cả trang web; link cũ /cho-mau/... chuyển về đường dẫn mới.
  async redirects() {
    return [
      { source: "/cho-mau", destination: "/", permanent: false },
      { source: "/cho-mau/:path*", destination: "/:path*", permanent: false },
    ];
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
