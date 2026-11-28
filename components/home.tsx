"use client";

import { useState } from "react";
import { detectPlatform, PLATFORM_LABEL } from "@/lib/ui/check-state";
import { IconCheck } from "./icons";

// Trang chủ (SAA-39, docs/03 mục 3.1): một ô nhập, một nút, 3 ví dụ "Thử nhanh".

/**
 * Ví dụ bấm một lần là thấy kết quả. Nhãn chỉ mô tả chung, không ghi thương hiệu (docs/03 mục 3.1).
 * TODO(SAA-14): thay bằng 3 món trong bộ đánh giá (1 có dấu hiệu lừa đảo, 1 có chỗ rẻ hơn, 1 nên mua) và làm nóng cache.
 */
export const EXAMPLES = [
  { label: "Tai nghe không dây khoảng 300 nghìn", url: "https://tiki.vn/tai-nghe-bluetooth-true-wireless-redmi-buds-6-play-hang-chinh-hang-p279323604.html" },
  { label: "Nồi chiên không dầu 4,2 lít", url: "https://www.lazada.vn/products/noi-chien-khong-dau-tefal-42-lit-ey401d15-i983004230.html" },
  { label: "Tai nghe không dây trên Shopee", url: "https://shopee.vn/Tai-nghe-True-Wireless-Earbuds-SoundPEATS-Freedots-Bluetooth-5.0-H%C3%A0ng-ch%C3%ADnh-h%C3%A3ng-i.313873802.9156825570" },
];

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
        <p className="mt-1 text-lg text-stone-600">Dán link, TuTin kiểm tra giúp bạn có nên mua không và mua ở đâu rẻ mà uy tín.</p>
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
          placeholder="Dán link sản phẩm vào đây"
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

/** 3 ví dụ Thử nhanh – dùng ở trang chủ và màn lỗi hết lượt / quá tải (docs/03 mục 4). */
export function Examples({ onPick }: { onPick: (url: string) => void }) {
  return (
    <div>
      <h2 className="text-base font-semibold text-stone-700">Thử nhanh</h2>
      <ul className="mt-2 flex flex-col gap-2">
        {EXAMPLES.map((ex) => (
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
