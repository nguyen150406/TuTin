import type { Metadata } from "next";
import { Suspense } from "react";
import { AccountPage } from "@/components/account-page";
import { familyEnabled } from "@/lib/family";

export const metadata: Metadata = { title: "TuTin – Tài khoản", robots: { index: false } };

// /tai-khoan?next=/ban-hang – tài khoản TuTin dùng chung hai chế độ (đọc ?next trên trình duyệt nên bọc Suspense).
export default function Page() {
  return (
    <main className="flex flex-1 flex-col">
      <Suspense fallback={<p className="px-5 pt-16 text-center text-lg text-ink-3">Đang mở tài khoản…</p>}>
        <AccountPage family={familyEnabled()} />
      </Suspense>
    </main>
  );
}
