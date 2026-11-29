import { NextResponse, type NextRequest } from "next/server";
import { adminAuthorized, adminSecret } from "@/lib/admin";
import { JUDGE_COOKIE, validJudgeCode } from "@/lib/judge";

export function proxy(request: NextRequest) {
  // Trang quản trị (SAA-49): HTTP Basic. Chưa cấu hình mật khẩu thì coi như không có trang.
  if (request.nextUrl.pathname.startsWith("/quan-tri")) {
    if (!adminSecret()) return new NextResponse(null, { status: 404 });
    if (!adminAuthorized(request.headers.get("authorization")))
      return new NextResponse("Cần mật khẩu quản trị", { status: 401, headers: { "WWW-Authenticate": 'Basic realm="TuTin quan tri", charset="UTF-8"' } });
    return NextResponse.next();
  }

  // Link giám khảo `/?code=…` (SAA-46): mã đúng → lưu cookie 30 ngày. Không chuyển hướng ở đây
  // (sau proxy của Render, host trong request có thể là địa chỉ nội bộ); trang tự bỏ `code` khỏi thanh địa chỉ
  // (components/check-app.tsx) để mã không nằm lại trong lịch sử / ảnh chụp màn hình.
  const res = NextResponse.next();
  const valid = validJudgeCode(request.nextUrl.searchParams.get("code") ?? undefined);
  if (valid) {
    res.cookies.set(JUDGE_COOKIE, valid, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 30 * 24 * 3600,
    });
  }
  return res;
}

export const config = { matcher: ["/", "/quan-tri", "/quan-tri/:path*"] };
