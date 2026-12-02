import { shareToQuery } from "@/lib/ui/share";

// Đích của nút "Chia sẻ" (manifest share_target, SAA-43) → trang chủ với ?q=…, trang tự chạy kiểm tra.
// Location tương đối: sau proxy của Render, host trong request có thể là địa chỉ nội bộ (xem proxy.ts).
export function GET(request: Request) {
  const sp = new URL(request.url).searchParams;
  const q = shareToQuery({ title: sp.get("title"), text: sp.get("text"), url: sp.get("url") });
  return new Response(null, { status: 303, headers: { Location: q ? `/kiem-tra?q=${encodeURIComponent(q)}` : "/" } });
}
