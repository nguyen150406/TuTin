"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { profileSummary } from "@/lib/personal/profile";
import { budgetState, spendingOf, vnd, vnMonth } from "@/lib/personal/budget";
import { useBudget, usePurchases } from "@/lib/ui/budget";
import { useProfile } from "@/lib/ui/profile";
import { IconArrowRight, IconUser, IconWallet } from "../icons";
import { card } from "../ui";

// Hai lối vào cá nhân hóa (Ngân sách, Hồ sơ): dùng ở trang chủ ("Của bạn") và trang Tài khoản ("Trên máy này").
// Số liệu đọc từ localStorage; lúc dựng trên máy chủ chưa có nên hiện câu mời.

const subscribeNoop = () => () => {};
const ASK_MONEY = "Đặt hạn mức tháng, TuTin nhắc trên từng kết quả kiểm.";
const ASK_ME = "Thêm số đo để TuTin gợi ý size, tư vấn đúng gu.";

function useLines() {
  const budget = useBudget();
  const purchases = usePurchases();
  const profile = useProfile();
  // Dựng trên máy chủ (prerender) thì chưa có localStorage và không được đọc giờ: hiện câu mời.
  const mounted = useSyncExternalStore(subscribeNoop, () => true, () => false);
  if (!mounted) return { money: ASK_MONEY, me: ASK_ME };
  const now = new Date();
  const st = budgetState(budget, spendingOf(purchases, vnMonth(now)), now);
  const money =
    st.remaining !== undefined
      ? st.remaining >= 0
        ? `Tháng ${Number(st.month.slice(5))} còn ${vnd(st.remaining)}`
        : `Tháng ${Number(st.month.slice(5))} đã vượt ${vnd(-st.remaining)}`
      : st.spent > 0
        ? `Đã chi ${vnd(st.spent)} tháng này. Đặt hạn mức để được nhắc.`
        : ASK_MONEY;
  const me = profile ? profileSummary(profile) || "Đã có hồ sơ" : ASK_ME;
  return { money, me };
}

function Tile({ href, icon: Icon, title, text }: { href: string; icon: typeof IconWallet; title: string; text: string }) {
  return (
    <Link href={href} className={`${card} group flex min-h-20 items-center gap-4 p-4 transition-shadow hover:shadow-lg sm:p-5`}>
      <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand">
        <Icon className="size-6" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-lg font-bold text-ink">{title}</span>
        <span className="block text-base leading-snug text-ink-2 [overflow-wrap:anywhere]">{text}</span>
      </span>
      <IconArrowRight className="size-5 shrink-0 text-ink-3 transition-transform group-hover:translate-x-0.5" />
    </Link>
  );
}

/** Hai ô Ngân sách + Hồ sơ. */
export function PersonalTiles() {
  const { money, me } = useLines();
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Tile href="/ngan-sach" icon={IconWallet} title="Ngân sách tháng" text={money} />
      <Tile href="/ho-so" icon={IconUser} title="Hồ sơ của tôi" text={me} />
    </div>
  );
}

/** Mục "Trên máy này" ở trang Tài khoản. */
export function OnDevice() {
  return (
    <section aria-labelledby="tren-may" className="flex flex-col gap-3">
      <div>
        <h2 id="tren-may" className="text-lg font-extrabold text-ink">
          Trên máy này
        </h2>
        <p className="text-base text-ink-3">Dùng được không cần đăng nhập. Chỉ lưu trong trình duyệt này.</p>
      </div>
      <PersonalTiles />
    </section>
  );
}
