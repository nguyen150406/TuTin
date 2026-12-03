"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import type { CheckedItem } from "@/lib/account/checks";
import { CASE_VERDICT_LABEL, type CaseVerdict } from "@/lib/schema/check";
import { logoutAccount, useAccount } from "@/lib/ui/account";
import { VERDICT_LABEL } from "@/lib/ui/check-state";
import type { Verdict } from "@/lib/schema/check";
import { AppHeader } from "./app-header";
import { BuyerFrame } from "./buyer-frame";
import { OnDevice } from "./personal/on-device";
import { AuthPanel } from "./auth-panel";
import { IconArrowRight, IconSearch, IconStore, IconTrash } from "./icons";
import { btn, card, Shell } from "./ui";

// /tai-khoan: một chỗ cho tài khoản TuTin của cả hai chế độ (spec khung chung, mục 2).
// Chưa đăng nhập → khung đăng nhập (có "Dùng thử shop mẫu" khi đến từ Kênh người bán). Đã đăng nhập → món đã kiểm,
// lối vào Kênh người bán, đăng xuất.

const safeNext = (n: string | null) => (n && n.startsWith("/") && !n.startsWith("//") ? n : "/");

export function AccountPage({ family = false }: { family?: boolean }) {
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  const mode = next.startsWith("/ban-hang") ? "ban" : "mua";
  const account = useAccount();
  const router = useRouter();

  const body = (
    <div className="flex flex-col gap-6">
      {account === undefined ? (
        <p className="py-16 text-center text-lg text-ink-3">Đang mở tài khoản…</p>
      ) : account === null ? (
        <>
          <section className={`${card} flex flex-col gap-5 p-5 sm:p-7`} aria-labelledby="tk-title">
            <div>
              <h1 id="tk-title" className="text-[1.75rem] font-extrabold leading-tight tracking-[-0.03em] text-ink">
                {mode === "ban" ? "Đăng nhập shop của bạn" : "Tài khoản TuTin"}
              </h1>
              <p className="mt-2 text-lg leading-relaxed text-ink-2">
                {mode === "ban"
                  ? "Một tài khoản dùng cho cả kiểm hàng lẫn Kênh người bán."
                  : "Kiểm hàng không cần tài khoản. Đăng nhập để xem lại món đã kiểm trên máy khác, và quản lý shop nếu bạn bán hàng."}
              </p>
            </div>
            <AuthPanel showDemo={mode === "ban"} onAuthed={() => router.push(next)} />
          </section>
          {mode === "mua" && <OnDevice />}
        </>
      ) : (
        <>
          <section className={`${card} flex flex-col gap-4 p-5 sm:p-7`} aria-labelledby="tk-title">
            <div className="flex items-center gap-4">
              <span aria-hidden className="flex size-14 shrink-0 items-center justify-center rounded-full bg-navy text-xl font-extrabold uppercase text-white">
                {account.shop_name.trim().charAt(0) || "T"}
              </span>
              <div className="min-w-0">
                <h1 id="tk-title" className="text-[1.5rem] [overflow-wrap:anywhere] font-extrabold tracking-[-0.02em] text-ink">
                  {account.shop_name}
                </h1>
                <p className="text-base text-ink-3 [overflow-wrap:anywhere]">{account.is_demo ? "Tài khoản dùng thử, tự xóa sau 7 ngày" : account.email}</p>
              </div>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <Link href="/" className={btn.secondary}>
                <IconSearch className="size-5" /> Kiểm món mới
              </Link>
              <Link href="/ban-hang" className={btn.secondary}>
                <IconStore className="size-5" /> Kênh người bán
              </Link>
            </div>
            <button
              type="button"
              onClick={async () => {
                await logoutAccount();
                router.push("/");
              }}
              className={`${btn.quiet} self-start`}
            >
              Đăng xuất
            </button>
          </section>
          <OnDevice />
          <CheckedSection />
        </>
      )}
    </div>
  );
  // Bên mua: trang nằm trong khung menu trái (mục Đã kiểm). Bên bán giữ khung cũ.
  return mode === "mua" ? (
    <BuyerFrame active="da_kiem" family={family} showTitle={false}>
      <div className="w-full max-w-3xl">{body}</div>
    </BuyerFrame>
  ) : (
    <Shell header={<AppHeader mode={mode} />}>{body}</Shell>
  );
}

function CheckedSection() {
  const [items, setItems] = useState<CheckedItem[]>();
  const [failed, setFailed] = useState(false);
  const [confirm, setConfirm] = useState(false);

  useEffect(() => {
    fetch("/api/tai-khoan/da-kiem", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: { items: CheckedItem[] }) => setItems(d.items))
      .catch(() => setFailed(true));
  }, []);

  const clear = async () => {
    if (!confirm) return setConfirm(true);
    const r = await fetch("/api/tai-khoan/da-kiem", { method: "DELETE" }).catch(() => undefined);
    if (r?.ok) setItems([]);
    setConfirm(false);
  };

  return (
    <section className="flex flex-col gap-3" aria-labelledby="da-kiem">
      <div className="flex items-end justify-between gap-3">
        <h2 id="da-kiem" className="text-xl font-extrabold tracking-[-0.02em] text-ink">
          Món đã kiểm
        </h2>
        {items && items.length > 0 && (
          <button type="button" onClick={() => void clear()} className={`${btn.quiet} text-base ${confirm ? "text-stop" : ""}`}>
            <IconTrash className="size-4" />
            {confirm ? "Bấm lần nữa để xóa hết" : "Xóa danh sách"}
          </button>
        )}
      </div>
      {failed ? (
        <p className="rounded-lg bg-wait-soft px-4 py-3 text-base text-wait">Chưa tải được danh sách. Bạn mở lại trang sau ít phút nhé.</p>
      ) : !items ? (
        <p className="text-base text-ink-3">Đang tải…</p>
      ) : (
        <CheckedList items={items} />
      )}
      <p className="text-sm leading-relaxed text-ink-3">TuTin chỉ lưu đường dẫn tới kết quả đã kiểm. Ảnh chụp và câu hỏi thêm không được lưu.</p>
    </section>
  );
}

const labelOf = (it: CheckedItem) =>
  it.verdict ? (it.mode === "bao_ve" ? CASE_VERDICT_LABEL[it.verdict as CaseVerdict] : VERDICT_LABEL[it.verdict as Verdict]) ?? "" : it.mode === "tu_van" ? "Tư vấn" : "";

const TONE: Record<string, string> = { nen_mua: "bg-go-soft text-go", can_nhac: "bg-wait-soft text-wait", dung_mua: "bg-stop-soft text-stop" };

export function CheckedList({ items }: { items: CheckedItem[] }) {
  if (items.length === 0)
    return <p className={`${card} px-5 py-6 text-base leading-relaxed text-ink-2`}>Chưa có món nào. Món bạn kiểm khi đã đăng nhập sẽ hiện ở đây.</p>;
  return (
    <ul className={`${card} divide-y divide-line`}>
      {items.map((it) => (
        <li key={it.id}>
          <Link href={`/r/${it.id}`} className="flex min-h-16 items-center gap-3 px-5 py-3 transition-colors hover:bg-surface-alt">
            <span className="min-w-0 flex-1">
              <span className="line-clamp-2 text-lg font-bold leading-snug text-ink">{it.name}</span>
              <span className="mt-0.5 block text-sm text-ink-3 tabular-nums">{new Date(it.created_at).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" })}</span>
            </span>
            {labelOf(it) && <span className={`shrink-0 rounded-full px-3 py-1 text-sm font-bold ${TONE[it.verdict ?? ""] ?? "bg-surface-alt text-ink-2"}`}>{labelOf(it)}</span>}
            <IconArrowRight className="size-5 shrink-0 text-ink-3" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
