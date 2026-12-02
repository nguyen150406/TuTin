// Minh hoạ món hàng nét đơn giản cho ô "Thử ngay" (không dùng ảnh sản phẩm thật, không logo hãng).

type P = { className?: string };

export const IlloHeadphones = ({ className }: P) => (
  <svg viewBox="0 0 100 100" aria-hidden className={className}>
    <path d="M22 62V52a28 28 0 0 1 56 0v10" fill="none" stroke="#0F2854" strokeWidth="6" strokeLinecap="round" />
    <rect x="15" y="56" width="17" height="28" rx="8" fill="#0F2854" />
    <rect x="68" y="56" width="17" height="28" rx="8" fill="#4988C4" />
  </svg>
);

export const IlloFryer = ({ className }: P) => (
  <svg viewBox="0 0 100 100" aria-hidden className={className}>
    <path d="M22 30c0-8 6-14 14-14h28c8 0 14 6 14 14v48c0 4-3 6-6 6H28c-3 0-6-2-6-6z" fill="#fff" stroke="#0F2854" strokeWidth="3.5" />
    <rect x="32" y="48" width="36" height="24" rx="6" fill="#0F2854" />
    <circle cx="50" cy="32" r="6" fill="none" stroke="#4988C4" strokeWidth="4" />
  </svg>
);

export const IlloPurifier = ({ className }: P) => (
  <svg viewBox="0 0 80 100" aria-hidden className={className}>
    <rect x="16" y="6" width="48" height="88" rx="14" fill="#fff" stroke="#0F2854" strokeWidth="3" />
    <ellipse cx="40" cy="19" rx="17" ry="5" fill="#0F2854" />
    <g fill="#0F2854">
      {[42, 52, 62].flatMap((y) => [30, 40, 50].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="2.4" />))}
    </g>
    <circle cx="40" cy="79" r="4.5" fill="#4988C4" />
  </svg>
);

export const IlloBag = ({ className }: P) => (
  <svg viewBox="0 0 100 100" aria-hidden className={className}>
    <path d="M24 34h52l-4 50H28z" fill="#fff" stroke="#0F2854" strokeWidth="3.5" strokeLinejoin="round" />
    <path d="M38 40V30a12 12 0 0 1 24 0v10" fill="none" stroke="#4988C4" strokeWidth="4" strokeLinecap="round" />
  </svg>
);

export const IlloShirt = ({ className }: P) => (
  <svg viewBox="0 0 100 100" aria-hidden className={className}>
    <path d="M36 16 22 22 10 38l13 9 6-7v44h42V40l6 7 13-9-12-16-14-6c-2 6-7 10-14 10s-12-4-14-10z" fill="#fff" stroke="#0F2854" strokeWidth="3.5" strokeLinejoin="round" />
    <path d="M38 17c2 5 6 8 12 8s10-3 12-8" fill="none" stroke="#4988C4" strokeWidth="3.5" strokeLinecap="round" />
  </svg>
);

/** Minh hoạ theo loại món của đơn mẫu Chợ Mẫu. */
export const ILLO_BY_KIND = { shirt: IlloShirt, headphones: IlloHeadphones, fryer: IlloFryer, bag: IlloBag } as const;

/** Chọn minh hoạ theo nhãn ví dụ. */
export function illoFor(label: string) {
  const l = label.toLowerCase();
  if (l.includes("tai nghe")) return IlloHeadphones;
  if (l.includes("nồi chiên")) return IlloFryer;
  if (l.includes("máy lọc")) return IlloPurifier;
  return IlloBag;
}
