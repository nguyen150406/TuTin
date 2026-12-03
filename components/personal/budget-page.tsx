"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import {
  budgetState,
  budgetTips,
  monthLabel,
  oldestPurchaseDay,
  PAST_MONTHS,
  parseMoney,
  prevMonth,
  purchaseDayError,
  spendingOf,
  vnd,
  vnMonth,
  type Budget,
  type Level,
  type Purchase,
} from "@/lib/personal/budget";
import { addPurchase, removePurchase, saveBudget, useBudget, usePurchases } from "@/lib/ui/budget";
import { STORAGE_BLOCKED } from "@/lib/ui/local-store";
import { BuyerFrame } from "../buyer-frame";
import { IconChevron, IconPlus, IconTrash, IconWallet } from "../icons";
import { btn, card, field } from "../ui";

// /ngan-sach: hạn mức tháng + khoản đã mua (nút "Tôi đã mua" trên kết quả, hoặc tự thêm ở đây). Chỉ lưu trên máy.

const BAR: Record<Level, string> = { none: "bg-brand", ok: "bg-go", warn: "bg-wait", over: "bg-stop" };
const TONE: Record<Level, string> = { none: "text-ink", ok: "text-go", warn: "text-wait", over: "text-stop" };

const dayLabel = (iso: string) => new Date(iso).toLocaleDateString("vi-VN", { day: "numeric", month: "numeric", timeZone: "Asia/Ho_Chi_Minh" });
const todayVn = (now: Date) => new Date(now.getTime() + 7 * 3600_000).toISOString().slice(0, 10);

/** Ngày "yyyy-mm-dd" (giờ Việt Nam) → ISO lúc 12:00 trưa hôm đó, để không lệch sang ngày khác. */
const isoOfDay = (d: string) => new Date(`${d}T05:00:00.000Z`).toISOString();

type Msg = { ok: boolean; text: string };

export function BudgetView({ budget, purchases, now }: { budget: Budget | undefined; purchases: Purchase[]; now: Date }) {
  // Câu báo của ô hạn mức nằm ở đây: đổi hạn mức làm ô dựng lại (key) mà câu "Đã lưu" vẫn còn.
  const [msg, setMsg] = useState<Msg>();
  const month = vnMonth(now);
  const spending = spendingOf(purchases, month);
  const st = budgetState(budget, spending, now);
  const tips = budgetTips(st, spending);
  const past = Array.from({ length: PAST_MONTHS }, (_, i) => spendingOf(purchases, prevMonth(month, i + 1))).filter((s) => s.total > 0);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-[1.75rem] font-extrabold leading-tight tracking-[-0.03em] text-ink">Ngân sách mua sắm</h1>
        <p className="mt-1 text-lg leading-relaxed text-ink-2">Chỉ lưu trên máy này. Mỗi lần kiểm hàng, TuTin nói món đó còn vừa ngân sách tháng không.</p>
      </div>

      <section aria-labelledby="ns-thang" className={`${card} flex flex-col gap-4 p-5 sm:p-7`}>
        <div className="flex items-center gap-3">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand">
            <IconWallet className="size-5" />
          </span>
          <h2 id="ns-thang" className="text-lg font-extrabold text-ink first-letter:uppercase">
            {monthLabel(month)}
          </h2>
        </div>
        {st.limit !== undefined && st.remaining !== undefined ? (
          <>
            <p className={`text-[2rem] font-extrabold leading-none tracking-[-0.03em] ${TONE[st.level]}`}>
              {st.remaining >= 0 ? `Còn ${vnd(st.remaining)}` : `Vượt ${vnd(-st.remaining)}`}
            </p>
            <div className="h-3 overflow-hidden rounded-full bg-surface-alt" role="progressbar" aria-label="Đã dùng ngân sách" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(st.pct ?? 0, 100)}>
              <div className={`h-full rounded-full ${BAR[st.level]}`} style={{ width: `${Math.min(st.pct ?? 0, 100)}%` }} />
            </div>
            <dl className="grid grid-cols-2 gap-3 text-base">
              <div>
                <dt className="text-ink-3">Đã chi</dt>
                <dd className="font-bold text-ink">{vnd(st.spent)}</dd>
              </div>
              <div>
                <dt className="text-ink-3">Hạn mức</dt>
                <dd className="font-bold text-ink">{vnd(st.limit)}</dd>
              </div>
            </dl>
          </>
        ) : (
          <p className="text-[2rem] font-extrabold leading-none tracking-[-0.03em] text-ink">Đã chi {vnd(st.spent)}</p>
        )}
        {tips.length > 0 && (
          <ul className="flex flex-col gap-1.5 text-base leading-relaxed text-ink-2">
            {tips.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        )}
        <LimitForm key={budget?.monthly ?? 0} budget={budget} msg={msg} onMsg={setMsg} />
      </section>

      <section aria-labelledby="ns-da-mua" className="flex flex-col gap-3">
        <h2 id="ns-da-mua" className="text-xl font-extrabold tracking-[-0.02em] text-ink">
          Đã mua trong {monthLabel(month)}
        </h2>
        {spending.items.length ? (
          <ul className={`${card} divide-y divide-line px-5`}>
            {spending.items.map((p) => (
              <PurchaseRow key={p.id} p={p} />
            ))}
          </ul>
        ) : (
          <p className={`${card} p-5 text-lg leading-relaxed text-ink-2`}>Tháng này chưa ghi khoản nào. Bấm “Tôi đã mua món này” trên kết quả kiểm, hoặc tự thêm bên dưới.</p>
        )}
        <AddForm now={now} />
      </section>

      {past.length > 0 && (
        <section aria-labelledby="ns-truoc" className="flex flex-col gap-3">
          <h2 id="ns-truoc" className="text-xl font-extrabold tracking-[-0.02em] text-ink">
            Các tháng trước
          </h2>
          <ul className={`${card} divide-y divide-line px-5`}>
            {past.map((s) => (
              // Bấm mở để xem / xóa từng khoản (ghi nhầm ngày, bấm "Tôi đã mua" cuối tháng trước).
              <li key={s.month}>
                <details className="group">
                  <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 py-3 text-lg [&::-webkit-details-marker]:hidden">
                    <span className="text-ink-2 first-letter:uppercase">{monthLabel(s.month)}</span>
                    <span className="font-bold text-ink">
                      {vnd(s.total)}
                      {budget?.monthly && s.total > budget.monthly ? <span className="ml-2 text-base font-semibold text-stop">vượt {vnd(s.total - budget.monthly)}</span> : null}
                      <IconChevron className="ml-1.5 inline size-5 align-[-0.2em] text-ink-3 transition-transform group-open:rotate-90" />
                    </span>
                  </summary>
                  <ul className="divide-y divide-line border-t border-line">
                    {s.items.map((p) => (
                      <PurchaseRow key={p.id} p={p} />
                    ))}
                  </ul>
                </details>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function PurchaseRow({ p }: { p: Purchase }) {
  return (
    <li className="flex items-center gap-3 py-3">
      <div className="min-w-0 flex-1">
        {p.check_id ? (
          <Link href={`/r/${p.check_id}`} className="block text-lg font-semibold text-ink underline decoration-line-strong underline-offset-4 [overflow-wrap:anywhere] hover:decoration-brand">
            {p.name}
          </Link>
        ) : (
          <p className="text-lg font-semibold text-ink [overflow-wrap:anywhere]">{p.name}</p>
        )}
        <p className="text-base text-ink-3">{dayLabel(p.at)}</p>
      </div>
      <p className="shrink-0 text-lg font-bold text-ink">{vnd(p.price_vnd)}</p>
      <button
        type="button"
        onClick={() => removePurchase(p.id)}
        aria-label={`Xóa khoản ${p.name}`}
        className="flex size-12 shrink-0 items-center justify-center rounded-full text-ink-3 transition-colors hover:bg-stop-soft hover:text-stop"
      >
        <IconTrash className="size-5" />
      </button>
    </li>
  );
}

function LimitForm({ budget, msg, onMsg: setMsg }: { budget: Budget | undefined; msg?: Msg; onMsg: (m: Msg) => void }) {
  const [raw, setRaw] = useState(budget?.monthly ? budget.monthly.toLocaleString("de-DE") : "");
  const [warn, setWarn] = useState(budget?.warn_pct ?? 80);
  return (
    <form
      className="flex flex-col gap-3 border-t border-line pt-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!raw.trim()) {
          return setMsg(saveBudget(undefined) ? { ok: true, text: "Đã bỏ hạn mức." } : { ok: false, text: STORAGE_BLOCKED });
        }
        const v = parseMoney(raw);
        if (!v || v < 10_000) return setMsg({ ok: false, text: "Ghi số tiền như 3.000.000, 3tr hoặc 500k." });
        if (!saveBudget({ monthly: v, warn_pct: warn })) return setMsg({ ok: false, text: STORAGE_BLOCKED });
        setRaw(v.toLocaleString("de-DE"));
        setMsg({ ok: true, text: "Đã lưu trên máy này." });
      }}
    >
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
        <label className="flex flex-col gap-1.5 text-base font-bold text-ink">
          Hạn mức mỗi tháng
          <input inputMode="numeric" value={raw} onChange={(e) => setRaw(e.target.value)} placeholder="VD: 3.000.000 hoặc 3tr" className={`${field} min-h-13`} />
        </label>
        <label className="flex flex-col gap-1.5 text-base font-bold text-ink">
          Nhắc khi dùng tới
          <select value={warn} onChange={(e) => setWarn(Number(e.target.value))} className={`${field} min-h-13 pr-10`}>
            {[70, 80, 90].map((p) => (
              <option key={p} value={p}>
                {p}%
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className={btn.primary}>
          {budget?.monthly ? "Lưu hạn mức" : "Đặt ngân sách tháng"}
        </button>
        {msg && (
          <span role="status" className={`text-base font-semibold ${msg.ok ? "text-go" : "text-stop"}`}>
            {msg.text}
          </span>
        )}
      </div>
    </form>
  );
}

function AddForm({ now }: { now: Date }) {
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [day, setDay] = useState(todayVn(now));
  const [err, setErr] = useState<string>();
  const [note, setNote] = useState<string>();
  return (
    <form
      className={`${card} flex flex-col gap-3 p-5`}
      onSubmit={(e) => {
        e.preventDefault();
        setNote(undefined);
        const v = parseMoney(price);
        if (!name.trim()) return setErr("Ghi tên món đã mua.");
        if (!v || v < 1_000) return setErr("Ghi giá như 297.000 hoặc 300k.");
        const bad = purchaseDayError(day, now);
        if (bad) return setErr(bad);
        const item = addPurchase({ name: name.trim().slice(0, 200), price_vnd: v, at: day ? isoOfDay(day) : undefined });
        if (!item) return setErr(STORAGE_BLOCKED);
        setName("");
        setPrice("");
        setErr(undefined);
        // Khoản rơi vào tháng khác thì không hiện ở danh sách tháng này: nói rõ nó nằm ở đâu.
        const m = vnMonth(item.at);
        if (m !== vnMonth(now)) setNote(`Đã thêm vào ${monthLabel(m)}, xem ở mục Các tháng trước.`);
      }}
    >
      <h3 className="text-lg font-extrabold text-ink">Thêm khoản đã mua</h3>
      <label className="flex flex-col gap-1.5 text-base font-bold text-ink">
        Tên món
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={200} placeholder="VD: Nồi chiên không dầu" className={`${field} min-h-13`} />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1.5 text-base font-bold text-ink">
          Giá
          <input inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="VD: 1.290.000" className={`${field} min-h-13`} />
        </label>
        <label className="flex flex-col gap-1.5 text-base font-bold text-ink">
          Ngày mua
          <input type="date" value={day} min={oldestPurchaseDay(now)} max={todayVn(now)} onChange={(e) => setDay(e.target.value)} className={`${field} min-h-13`} />
        </label>
      </div>
      {err && (
        <p role="alert" className="text-base font-semibold text-stop">
          {err}
        </p>
      )}
      {note && (
        <p role="status" className="text-base font-semibold text-go">
          {note}
        </p>
      )}
      <button type="submit" className={`${btn.outline} self-start`}>
        <IconPlus className="size-5" />
        Thêm khoản đã mua
      </button>
    </form>
  );
}

const subscribeNoop = () => () => {};

export function BudgetPage({ family = false }: { family?: boolean }) {
  const budget = useBudget();
  const purchases = usePurchases();
  // Chỉ dựng sau khi gắn vào trình duyệt: số liệu nằm trong localStorage, máy chủ không có.
  const mounted = useSyncExternalStore(subscribeNoop, () => true, () => false);
  return (
    <BuyerFrame active="ngan_sach" family={family} showTitle={false}>
      <div className="flex w-full max-w-3xl flex-col">
        {mounted ? <BudgetView budget={budget} purchases={purchases} now={new Date()} /> : <p className="py-16 text-center text-lg text-ink-3">Đang mở ngân sách…</p>}
      </div>
    </BuyerFrame>
  );
}
