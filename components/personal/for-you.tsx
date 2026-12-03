"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { fitText, parseMoney, priceFit, remainText, vnd, vnMonth, type Budget, type Level, type Purchase } from "@/lib/personal/budget";
import type { Profile } from "@/lib/personal/profile";
import { sizeForProduct } from "@/lib/personal/size";
import { addPurchase, removePurchase, useBudget, usePurchases } from "@/lib/ui/budget";
import { STORAGE_BLOCKED } from "@/lib/ui/local-store";
import { useProfile } from "@/lib/ui/profile";
import { IconCheckCircle, IconTag, IconUser, IconWallet } from "../icons";
import { btn, cardFlat, field } from "../ui";

// Thẻ "Cho bạn" trên kết quả kiểm: món này còn vừa ngân sách tháng không, nút "Tôi đã mua món này", size theo hồ sơ.
// Mọi số liệu đọc / ghi localStorage trên máy; máy chủ không biết (spec cá nhân hóa 03/12).

const TONE: Record<Level, string> = { none: "text-ink-2", ok: "text-go", warn: "text-wait", over: "text-stop" };

type ViewProps = {
  name: string;
  /** Giá thấp nhất TuTin thấy cho món này (giá món hoặc nơi bán rẻ hơn). */
  price?: number;
  category: string;
  checkId?: string;
  url?: string;
  budget: Budget | undefined;
  purchases: Purchase[];
  profile: Profile | undefined;
  now: Date;
};

export function ForYouView({ name, price, category, checkId, url, budget, purchases, profile, now }: ViewProps) {
  const [open, setOpen] = useState(false);
  const [raw, setRaw] = useState(price ? price.toLocaleString("de-DE") : "");
  const [err, setErr] = useState<string>();
  const bought = checkId ? purchases.find((p) => p.check_id === checkId) : undefined;
  // Đã ghi món này (khoản đã nằm trong chi tiêu) hoặc không biết giá: chỉ nói tháng này còn bao nhiêu, không trừ thêm.
  const status = Boolean(bought) || !price;
  const fit = priceFit(budget, purchases, status ? 0 : (price ?? 0), now);
  const wear = category === "quan_ao" || category === "giay";
  const size = wear ? sizeForProduct(profile, { name, category }) : undefined;

  return (
    <section aria-labelledby="cho-ban" className={`${cardFlat} flex flex-col gap-4 p-5`}>
      <h2 id="cho-ban" className="text-lg font-extrabold text-ink">
        Cho bạn
      </h2>

      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand">
          <IconWallet className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          {fit.level === "none" ? (
            <p className="text-lg leading-relaxed text-ink-2">
              <Link href="/ngan-sach" className="font-bold text-brand-ink underline decoration-brand/30 underline-offset-4 hover:decoration-brand">
                Đặt ngân sách tháng
              </Link>{" "}
              để TuTin nói món này còn vừa túi tiền không.
            </p>
          ) : (
            <p className={`text-lg font-semibold leading-relaxed ${TONE[fit.level]}`}>
              {status || !price ? remainText(fit) : fitText(fit, price)}{" "}
              <Link href="/ngan-sach" className="whitespace-nowrap text-base font-bold text-brand-ink underline decoration-brand/30 underline-offset-4 hover:decoration-brand">
                Xem ngân sách
              </Link>
            </p>
          )}

          {bought ? (
            <p role="status" className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-base text-ink-2">
              <span className="inline-flex items-center gap-1.5 font-semibold text-go">
                <IconCheckCircle className="size-5" />
                Đã ghi vào chi tiêu tháng {Number(vnMonth(bought.at).slice(5))}: {vnd(bought.price_vnd)}
              </span>
              <button type="button" onClick={() => removePurchase(bought.id)} className={btn.quiet}>
                Bỏ ghi
              </button>
            </p>
          ) : open ? (
            <form
              className="mt-3 flex flex-wrap items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                const v = parseMoney(raw);
                if (!v || v < 1_000) return setErr("Ghi giá bạn đã trả, như 297.000 hoặc 300k.");
                if (!addPurchase({ name: name.slice(0, 200), price_vnd: v, check_id: checkId, url })) return setErr(STORAGE_BLOCKED);
                setOpen(false);
                setErr(undefined);
              }}
            >
              <label className="flex min-w-40 flex-1 flex-col gap-1 text-base font-bold text-ink">
                Giá bạn đã trả
                <input inputMode="numeric" value={raw} onChange={(e) => setRaw(e.target.value)} className={`${field} min-h-12`} autoFocus />
              </label>
              <button type="submit" className={`${btn.outline} min-h-12`}>
                Ghi vào chi tiêu
              </button>
              <button type="button" onClick={() => setOpen(false)} className={btn.quiet}>
                Thôi
              </button>
              {err && (
                <p role="alert" className="w-full text-base font-semibold text-stop">
                  {err}
                </p>
              )}
            </form>
          ) : (
            <button type="button" onClick={() => setOpen(true)} className={`${btn.secondary} mt-3 min-h-12 px-5 text-base`}>
              <IconTag className="size-5" />
              Tôi đã mua món này
            </button>
          )}
        </div>
      </div>

      {wear && (
        <div className="flex items-start gap-3 border-t border-line pt-4">
          <span className="mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand">
            <IconUser className="size-5" />
          </span>
          {size ? (
            <div className="min-w-0">
              <p className="text-lg font-bold text-ink">Size gợi ý cho bạn: {size.value}</p>
              <p className="mt-0.5 text-base leading-relaxed text-ink-2">{size.reason}</p>
            </div>
          ) : (
            <p className="text-lg leading-relaxed text-ink-2">
              <Link href="/ho-so" className="font-bold text-brand-ink underline decoration-brand/30 underline-offset-4 hover:decoration-brand">
                Thêm số đo
              </Link>{" "}
              để TuTin gợi ý size {category === "giay" ? "giày" : "quần áo"} cho bạn.
            </p>
          )}
        </div>
      )}
    </section>
  );
}

const subscribeNoop = () => () => {};

/** Thẻ dùng trên kết quả: đọc ngân sách / khoản đã mua / hồ sơ trên máy; dựng trên máy chủ thì chưa hiện. */
export function ForYou(props: Omit<ViewProps, "budget" | "purchases" | "profile" | "now">) {
  const budget = useBudget();
  const purchases = usePurchases();
  const profile = useProfile();
  const mounted = useSyncExternalStore(subscribeNoop, () => true, () => false);
  if (!mounted) return null;
  return <ForYouView {...props} budget={budget} purchases={purchases} profile={profile} now={new Date()} />;
}

const CHIP: Record<Exclude<Level, "none">, string> = {
  ok: "border border-go-line bg-go-soft text-go",
  warn: "border border-wait-line bg-wait-soft text-wait",
  over: "border border-stop-line bg-stop-soft text-stop",
};

/** Nhãn nhỏ cạnh giá mỗi lựa chọn tư vấn: món đó còn vừa ngân sách tháng không. */
export function BudgetChipView({ price, budget, purchases, now }: { price: number; budget: Budget | undefined; purchases: Purchase[]; now: Date }) {
  const f = priceFit(budget, purchases, price, now);
  if (f.level === "none") return null;
  const label = f.level === "over" ? `Vượt ngân sách ${vnd(-(f.after ?? 0))}` : f.level === "warn" ? `Chạm ngưỡng nhắc (${f.pct_after}%)` : "Vừa ngân sách tháng";
  return <span className={`inline-flex items-center rounded-full px-3 py-0.5 text-base font-semibold ${CHIP[f.level]}`}>{label}</span>;
}

export function BudgetChip({ price }: { price: number }) {
  const budget = useBudget();
  const purchases = usePurchases();
  const mounted = useSyncExternalStore(subscribeNoop, () => true, () => false);
  if (!mounted) return null;
  return <BudgetChipView price={price} budget={budget} purchases={purchases} now={new Date()} />;
}
