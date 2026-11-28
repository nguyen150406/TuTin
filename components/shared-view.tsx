"use client";

import Link from "next/link";
import type { CheckResult } from "@/lib/schema/check";
import { ResultCard } from "./result-card";

// Trang chia sẻ /r/[id] (SAA-36, docs/03 mục 3.6): cùng thẻ kết quả, thêm giờ kiểm và "Kiểm tra lại".
// Nút chia sẻ dùng địa chỉ hiện tại (chính là /r/[id]).
// Người nhận (thường là con cháu) bấm "Kiểm tra lại" → trang chủ chạy lại với link sản phẩm (cache 24h nên thường có ngay).

export function SharedView({ id, result, checkedAt, tryOn = false, watch = false }: { id: string; result: CheckResult; checkedAt: number; tryOn?: boolean; watch?: boolean }) {
  const at = new Date(checkedAt).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Asia/Ho_Chi_Minh" });
  const again = result.product.url ? `/?q=${encodeURIComponent(result.product.url)}` : "/";
  const go = (href: string) => window.location.assign(href);
  return (
    <div className="mx-auto flex w-full max-w-lg flex-1 flex-col px-5 pb-12 pt-4">
      <header className="mb-6 flex items-center justify-between">
        <Link href="/" className="flex min-h-11 items-center text-2xl font-extrabold tracking-tight text-teal-800">
          TuTin
        </Link>
      </header>
      <p className="mb-4 flex flex-wrap items-center gap-x-3 text-base text-stone-600">
        <span>Kết quả kiểm tra lúc {at}</span>
        <Link href={again} className="flex min-h-11 items-center font-semibold text-teal-800 underline underline-offset-2">
          Kiểm tra lại
        </Link>
      </p>
      <ResultCard result={result} onRecheck={() => go(again)} onNew={() => go("/")} onRetryByName={() => go("/")} tryOn={tryOn} watch={watch} checkId={id} />
    </div>
  );
}
