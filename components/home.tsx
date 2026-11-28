"use client";

import { useState } from "react";
import { detectPlatform, PLATFORM_LABEL } from "@/lib/ui/check-state";
import { EXAMPLES, WARM_EXAMPLES } from "@/lib/ui/examples";
import { IconCheck } from "./icons";

// Trang chủ (SAA-39, docs/03 mục 3.1): một ô nhập, một nút, 3 ví dụ "Thử nhanh" (lib/ui/examples.ts).

export function Home({ onSubmit, initial = "" }: { onSubmit: (input: string) => void; initial?: string }) {
  const [text, setText] = useState(initial);
  const platform = detectPlatform(text);
  const submit = () => {
    const t = text.trim();
    if (t) onSubmit(t);
  };

  return (
    <section className="flex flex-col gap-6">
      <div>
        <h1 className="text-[1.75rem] font-bold leading-tight text-stone-900">Phân vân món nào?</h1>
        <p className="mt-1 text-lg text-stone-600">Dán link hoặc gõ tên món, TuTin kiểm tra giúp bạn có nên mua không và mua ở đâu rẻ mà uy tín.</p>
      </div>

      <form
        className="flex flex-col gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <label htmlFor="check-input" className="sr-only">
          Link sản phẩm
        </label>
        <textarea
          id="check-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              submit();
            }
          }}
          rows={3}
          autoFocus
          placeholder="Dán link hoặc gõ tên sản phẩm"
          className="w-full resize-none rounded-2xl border-2 border-stone-300 bg-white px-4 py-3 text-lg text-stone-900 placeholder:text-stone-400 focus:border-teal-700 focus:outline-none"
        />
        <div className="-mt-1 flex min-h-7 items-center">
          {platform && (
            <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-3 py-1 text-base font-medium text-teal-800">
              <IconCheck className="size-4" />
              {PLATFORM_LABEL[platform]}
            </span>
          )}
        </div>
        <button
          type="submit"
          disabled={!text.trim()}
          className="min-h-14 rounded-2xl bg-teal-700 px-6 text-lg font-semibold text-white transition-colors hover:bg-teal-800 disabled:bg-stone-200 disabled:text-stone-600"
        >
          Kiểm tra
        </button>
      </form>

      <Examples onPick={onSubmit} />
    </section>
  );
}

/** Ví dụ Thử nhanh – trang chủ (đủ 3) và màn lỗi hết lượt / quá tải (`ready`: chỉ ví dụ có sẵn kết quả, docs/03 mục 4). */
export function Examples({ onPick, ready = false }: { onPick: (url: string) => void; ready?: boolean }) {
  return (
    <div>
      <h2 className="text-base font-semibold text-stone-700">Thử nhanh</h2>
      <ul className="mt-2 flex flex-col gap-2">
        {(ready ? WARM_EXAMPLES : EXAMPLES).map((ex) => (
          <li key={ex.url}>
            <button
              type="button"
              onClick={() => onPick(ex.url)}
              className="flex min-h-12 w-full items-center rounded-xl border border-stone-200 bg-white px-4 py-2 text-left text-base text-stone-800 hover:border-teal-600 hover:bg-teal-50"
            >
              {ex.label}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
