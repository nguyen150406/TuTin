import Link from "next/link";
import type { ReactNode } from "react";
import { btn, Shell } from "./ui";
import { AppHeader } from "./app-header";

// Khung chung cho trang báo lỗi / không tìm thấy (SAA-45): một tiêu đề, một câu bước tiếp, nút về trang chủ.
export function MessagePage({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <Shell header={<AppHeader mode="mua" />}>
      <main className="flex flex-col gap-5 pt-6">
        <h1 className="text-[1.875rem] font-extrabold tracking-[-0.03em] leading-tight text-ink">{title}</h1>
        <p className="text-lg leading-relaxed text-ink-2">{children}</p>
        {action}
        <Link href="/" className={action ? btn.secondary : btn.primary}>
          Về trang chủ
        </Link>
      </main>
    </Shell>
  );
}
