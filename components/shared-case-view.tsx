"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { CaseResult } from "@/lib/schema/check";
import { CaseCard } from "./case-card";
import { btn, Shell } from "./ui";
import { AppHeader } from "./app-header";

// Trang chia sẻ phiếu kiểm bảo vệ /r/[id]: người thân mở link thấy cùng phiếu (đã che PII), không có nút gửi cảnh báo.
export function SharedCaseView({ id, result, checkedAt }: { id: string; result: CaseResult; checkedAt: number }) {
  const router = useRouter();
  const at = new Date(checkedAt).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Asia/Ho_Chi_Minh" });
  return (
    <Shell header={<AppHeader mode="mua" />}>
      <p className="mb-5 flex flex-wrap items-center justify-between gap-x-3 rounded-2xl bg-surface px-4 py-2.5 shadow-card text-base text-ink-2">
        <span>Người thân gửi bạn phiếu kiểm TuTin lúc {at}. Hãy gọi điện cho họ nếu thấy rủi ro.</span>
        <Link href="/" className={`${btn.quiet} text-base`}>
          Mở TuTin
        </Link>
      </p>
      <CaseCard result={result} checkId={id} onNew={() => router.push("/")} readOnly />
    </Shell>
  );
}
