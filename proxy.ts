import { NextResponse, type NextRequest } from "next/server";
import { JUDGE_COOKIE, validJudgeCode } from "@/lib/judge";

// Link giám khảo `/?code=…` (SAA-46): mã đúng → lưu cookie 30 ngày. Không chuyển hướng ở đây
// (sau proxy của Render, host trong request có thể là địa chỉ nội bộ); trang tự bỏ `code` khỏi thanh địa chỉ
// (components/check-app.tsx) để mã không nằm lại trong lịch sử / ảnh chụp màn hình.
export function proxy(request: NextRequest) {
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

export const config = { matcher: "/" };
