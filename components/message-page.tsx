import Link from "next/link";
import type { ReactNode } from "react";

// Khung chung cho trang báo lỗi / không tìm thấy (SAA-45): một tiêu đề, một câu bước tiếp, nút về trang chủ.
export function MessagePage({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-4 px-5 pt-16">
      <h1 className="text-2xl font-bold text-stone-900">{title}</h1>
      <p className="text-lg text-stone-700">{children}</p>
      {action}
      <Link
        href="/"
        className={`flex min-h-14 items-center justify-center rounded-2xl px-6 text-lg font-semibold ${action ? "border-2 border-stone-300 text-stone-800 hover:bg-stone-100" : "bg-teal-700 text-white hover:bg-teal-800"}`}
      >
        Về trang chủ
      </Link>
    </main>
  );
}
