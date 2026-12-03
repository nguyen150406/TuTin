import { describe, expect, it } from "vitest";
import nextConfig from "@/next.config";

// Đã bỏ Chợ Mẫu (03/12/2026) và đưa trang kiểm tra về "/": link cũ (đã chia sẻ, đã lưu) không được chết.
describe("chuyển hướng link cũ", () => {
  it("chuyển link cũ của Chợ Mẫu và /kiem-tra về trang chủ", async () => {
    const rs = await nextConfig.redirects!();
    for (const src of ["/kiem-tra", "/sp/:path*", "/gio-hang", "/thanh-toan", "/don/:path*", "/don", "/shop/:path*", "/yeu-thich", "/cho-mau/:path*", "/cho-mau"])
      expect(rs).toContainEqual(expect.objectContaining({ source: src, destination: "/", permanent: false }));
  });

  it("Hồ sơ và Ngân sách đã có lại (cá nhân hóa 03/12): không chuyển hướng nữa", async () => {
    const rs = await nextConfig.redirects!();
    for (const src of ["/ho-so", "/ngan-sach"]) expect(rs.map((r) => r.source)).not.toContain(src);
  });
});
