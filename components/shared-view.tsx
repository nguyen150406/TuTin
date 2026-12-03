"use client";

import Link from "next/link";
import type { CheckResult } from "@/lib/schema/check";
import { isTypedName, ResultCard } from "./result-card";
import { btn, Shell } from "./ui";
import { AppHeader } from "./app-header";

// Trang chia sẻ /r/[id] (SAA-36, docs/03 mục 3.6): cùng thẻ kết quả, thêm giờ kiểm và "Kiểm tra lại".
// Nút chia sẻ dùng địa chỉ hiện tại (chính là /r/[id]).
// Người nhận (thường là con cháu) bấm "Kiểm tra lại" → trang chủ chạy lại với link sản phẩm (cache 24h nên thường có ngay).

/** Nút "Thử lại bằng tên sản phẩm" (link sàn chưa đọc được) chạy lại bằng tên như ở trang kiểm; gõ tên thì về trang chủ để sửa tên. */
export const retryByNameHref = (r: CheckResult) => (isTypedName(r) ? "/" : `/?q=${encodeURIComponent(r.product.name)}`);

export function SharedView({ id, result, checkedAt, tryOn = false, watch = false, gemini = false }: { id: string; result: CheckResult; checkedAt: number; tryOn?: boolean; watch?: boolean; gemini?: boolean }) {
  const at = new Date(checkedAt).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Asia/Ho_Chi_Minh" });
  const again = `/?q=${encodeURIComponent(result.product.url ?? result.product.name)}`;
  const go = (href: string) => window.location.assign(href);
  return (
    <Shell header={<AppHeader mode="mua" />}>
      <p className="mb-5 flex flex-wrap items-center justify-between gap-x-3 rounded-2xl bg-surface px-4 py-2.5 shadow-card text-base text-ink-2">
        <span>Người thân gửi bạn kết quả TuTin kiểm lúc {at}</span>
        <Link href={again} className={`${btn.quiet} text-base`}>
          Kiểm tra lại
        </Link>
      </p>
      <ResultCard result={result} onRecheck={() => go(again)} onNew={() => go("/")} onRetryByName={() => go(retryByNameHref(result))} tryOn={tryOn} watch={watch} checkId={id} gemini={gemini} />
    </Shell>
  );
}
