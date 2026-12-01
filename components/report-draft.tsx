"use client";

import { useState } from "react";
import type { CheckResult } from "@/lib/schema/check";
import { reportDraft, reportTargets } from "@/lib/ui/report";
import { IconCopy, IconExternal } from "./icons";
import { btn } from "./ui";

// Đơn báo cáo soạn sẵn (SAA-38): mở ra mới thấy nội dung; một nút chép, rồi chỉ chỗ gửi.

export function ReportDraft({ result, shareUrl }: { result: CheckResult; shareUrl?: string }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const text = reportDraft(result, shareUrl);
  const targets = reportTargets(result.product.platform);

  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className={`${btn.outline} w-full`}>
        Soạn sẵn báo cáo shop này
      </button>
    );

  return (
    <section aria-label="Báo cáo shop" className="flex flex-col gap-4 rounded-lg border border-line-strong bg-surface p-5">
      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-bold text-ink">Báo cáo shop này</h2>
        <p className="text-base leading-relaxed text-ink-2">TuTin đã soạn sẵn từ các dấu hiệu ở trên. Bạn đọc lại rồi chép; khi dán vào chỗ gửi có thể sửa thêm.</p>
      </div>
      <pre className="max-h-64 overflow-auto whitespace-pre-wrap rounded-md border border-line bg-paper p-4 font-sans text-base leading-relaxed text-ink">{text}</pre>
      <button
        type="button"
        onClick={() => navigator.clipboard?.writeText(text).then(() => setCopied(true), () => undefined)}
        className={`${btn.primary} w-full`}
      >
        <IconCopy className="size-5" />
        {copied ? "Đã chép nội dung" : "Chép nội dung báo cáo"}
      </button>
      <ul className="flex flex-col gap-3">
        {targets.map((t) => (
          <li key={t.label} className="flex flex-col gap-0.5">
            {t.href ? (
              <a href={t.href} target="_blank" rel="noopener noreferrer" className={`${btn.quiet} self-start text-lg`}>
                {t.label} <IconExternal className="size-4" />
              </a>
            ) : (
              <p className="text-lg font-semibold text-ink">{t.label}</p>
            )}
            <p className="text-base leading-relaxed text-ink-2">{t.note}</p>
          </li>
        ))}
      </ul>
      <p className="text-sm leading-6 text-ink-3">Nếu đã chuyển tiền và bị lừa, hãy báo ngay cho công an nơi gần nhất. Đừng tin người nhận &ldquo;lấy lại tiền&rdquo; có thu phí.</p>
    </section>
  );
}
