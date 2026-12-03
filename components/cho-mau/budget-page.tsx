"use client";

import Link from "next/link";
import { useState } from "react";
import { budgetOf } from "@/lib/assistant/parse";
import { CAT_NAMES, catLabel } from "@/lib/cho-mau/labels";
import { budgetTips, monthLabel, prevMonth, spendingOf, type Budget } from "@/lib/personal/budget";
import { askTuTin, usePageContext } from "@/lib/ui/assistant-bus";
import { saveBudget } from "@/lib/ui/budget";
import { vnd } from "@/lib/ui/check-state";
import { ddmm } from "@/lib/ui/cho-mau";
import { ownOrders, useSpend } from "@/lib/ui/spend";
import { IconLogo, IconTrash, IconWallet } from "../icons";
import { ChoMauFrame } from "./frame";

// Ngân sách cá nhân: hạn mức tháng (và theo danh mục) lưu trên máy; chi tiêu tính từ đơn đã đặt trên Chợ Mẫu
// (bỏ đơn đã hủy và đơn được hoàn tiền). TuTin dùng ngân sách này khi soạn giỏ và nhắc trước khi đặt.

const PRESETS = [2_000_000, 3_000_000, 5_000_000, 10_000_000];
const tone = { none: "bg-[#0f766e]", ok: "bg-[#0f766e]", warn: "bg-[#d97706]", over: "bg-[#c2410c]" } as const;
const short = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} triệu` : `${Math.round(n / 1000)}k`);

function Bar({ pct, level, label }: { pct: number; level: keyof typeof tone; label: string }) {
  return (
    <div role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, pct)} aria-label={label} className="h-3 w-full overflow-hidden rounded-full bg-[#e6ecea]">
      <div className={`h-full rounded-full ${tone[level]}`} style={{ width: `${Math.min(100, Math.max(pct, pct > 0 ? 2 : 0))}%` }} />
    </div>
  );
}

function BudgetForm({ budget, onDone }: { budget?: Budget; onDone: () => void }) {
  const [monthly, setMonthly] = useState(budget?.monthly ? String(budget.monthly / 1000) + "k" : "");
  const [warn, setWarn] = useState(budget?.warn_pct ?? 80);
  const [cats, setCats] = useState<[string, string][]>(Object.entries(budget?.cats ?? {}).map(([k, v]) => [k, `${v / 1000}k`]));
  const [err, setErr] = useState<string | undefined>();
  const parse = (s: string) => {
    const t = s.trim();
    if (!t) return undefined;
    const n = budgetOf(/^\d+$/.test(t) && Number(t) < 1000 ? `${t}k` : t);
    return n && n >= 10_000 ? Math.round(n) : NaN;
  };
  const field = "min-h-11 w-full rounded-lg border border-[#dbe3e1] bg-white px-3 text-base outline-none focus:border-[#0f766e]";
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const m = parse(monthly);
        if (Number.isNaN(m)) return setErr("Hạn mức tháng chưa đúng. Ví dụ: 3tr, 3.000.000 hoặc 2500k");
        const c: Record<string, number> = {};
        for (const [k, v] of cats) {
          const n = parse(v);
          if (!k || n === undefined) continue;
          if (Number.isNaN(n)) return setErr(`Hạn mức ${catLabel(k)} chưa đúng`);
          c[k] = n;
        }
        saveBudget({ monthly: m, warn_pct: warn, cats: Object.keys(c).length ? c : undefined });
        onDone();
      }}
    >
      <label className="flex flex-col gap-1.5 text-base font-bold">
        Hạn mức mỗi tháng
        <input value={monthly} onChange={(e) => setMonthly(e.target.value)} inputMode="text" placeholder="Ví dụ: 3tr hoặc 3.000.000" className={field} />
      </label>
      <div className="flex flex-wrap gap-1.5">
        {PRESETS.map((p) => (
          <button key={p} type="button" onClick={() => setMonthly(`${p / 1000}k`)} className="min-h-10 rounded-full border border-[#d5dfdc] bg-white px-3 text-sm font-semibold hover:border-[#0f766e]">
            {short(p)}
          </button>
        ))}
      </div>
      <label className="flex flex-col gap-1.5 text-base font-bold">
        Nhắc khi đã dùng
        <select value={warn} onChange={(e) => setWarn(Number(e.target.value))} className={field}>
          {[60, 70, 80, 90, 100].map((n) => (
            <option key={n} value={n}>
              {n}% ngân sách
            </option>
          ))}
        </select>
      </label>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-base font-bold">Hạn mức riêng theo danh mục (không bắt buộc)</legend>
        {cats.map(([k, v], i) => (
          <div key={i} className="flex gap-2">
            <select value={k} onChange={(e) => setCats((c) => c.map((x, j) => (j === i ? [e.target.value, x[1]] : x)))} aria-label="Danh mục" className={`${field} flex-1`}>
              <option value="">Chọn danh mục</option>
              {Object.entries(CAT_NAMES).map(([key, name]) => (
                <option key={key} value={key} disabled={key !== k && cats.some(([x]) => x === key)}>
                  {name}
                </option>
              ))}
            </select>
            <input value={v} onChange={(e) => setCats((c) => c.map((x, j) => (j === i ? [x[0], e.target.value] : x)))} aria-label="Hạn mức" placeholder="500k" className={`${field} w-32 flex-none`} />
            <button type="button" aria-label="Bỏ hạn mức này" onClick={() => setCats((c) => c.filter((_, j) => j !== i))} className="flex size-11 shrink-0 items-center justify-center rounded-lg text-[#55625f] hover:bg-[#f4f7f6]">
              <IconTrash className="size-5" />
            </button>
          </div>
        ))}
        {cats.length < 8 && (
          <button type="button" onClick={() => setCats((c) => [...c, ["", ""]])} className="min-h-11 self-start rounded-lg px-1 text-base font-bold text-[#0f766e] underline underline-offset-4">
            + Thêm hạn mức danh mục
          </button>
        )}
      </fieldset>
      {err && (
        <p role="alert" className="text-sm font-semibold text-[#a8232a]">
          {err}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="submit" className="min-h-12 rounded-xl bg-[#0f766e] px-5 text-base font-bold text-white hover:bg-[#0b5f56]">
          Lưu ngân sách
        </button>
        {budget && (
          <button
            type="button"
            onClick={() => {
              saveBudget(undefined);
              onDone();
            }}
            className="min-h-12 rounded-xl px-4 text-base font-bold text-[#a8232a]"
          >
            Xóa ngân sách
          </button>
        )}
      </div>
    </form>
  );
}

export function BudgetPage() {
  usePageContext({ page: "budget", title: "Ngân sách" });
  const { budget, orders, spending, state, month } = useSpend();
  const [editing, setEditing] = useState(false);
  const own = ownOrders(orders);
  const history = month ? [1, 2, 3].map((k) => spendingOf(own, prevMonth(month, k))) : [];
  // Thẻ tổng đã có ô "mỗi ngày còn tiêu được" nên bỏ câu nhắc trùng ý.
  const tips = state && spending ? budgetTips(state, spending, catLabel).filter((t) => !t.startsWith("Mỗi ngày còn lại")) : [];
  const cats = spending ? Object.entries(spending.byCat).sort((a, b) => b[1] - a[1]) : [];
  const catLimit = (k: string) => state?.cats.find((c) => c.cat === k);
  const maxHist = Math.max(1, spending?.total ?? 0, ...history.map((h) => h.total));
  const showForm = editing || (!budget && orders !== undefined);

  return (
    <ChoMauFrame wide={false}>
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-2xl font-extrabold tracking-[-0.02em]">Ngân sách mua sắm</h1>
        {budget && !editing && (
          <button type="button" onClick={() => setEditing(true)} className="min-h-11 rounded-lg px-3 text-base font-bold text-[#0f766e] underline underline-offset-4">
            Sửa
          </button>
        )}
      </div>
      <p className="-mt-2 text-base text-[#55625f]">Hạn mức chỉ lưu trên máy này. Chi tiêu tính từ đơn bạn đặt trên Chợ Mẫu, không tính đơn đã hủy hoặc đã được hoàn tiền.</p>

      {!state && <p className="text-base text-[#55625f]">Đang tính chi tiêu…</p>}

      {state && spending && month && (
        <section className="flex flex-col gap-3 rounded-2xl bg-[#0f2854] p-5 text-white">
          <p className="flex items-center gap-2 text-base font-semibold text-[#bde8f5]">
            <IconWallet className="size-5" /> Chi tiêu {monthLabel(month)}
          </p>
          <p className="text-4xl font-extrabold tracking-[-0.02em] tabular-nums">
            {vnd(spending.total)}
            {state.limit && <span className="text-xl font-bold text-[#bde8f5]"> / {vnd(state.limit)}</span>}
          </p>
          {state.limit !== undefined && (
            <>
              <div role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, state.pct ?? 0)} aria-label="Đã dùng ngân sách tháng" className="h-3.5 overflow-hidden rounded-full bg-white/15">
                <div className={`h-full rounded-full ${state.level === "over" ? "bg-[#fb923c]" : state.level === "warn" ? "bg-[#fbbf24]" : "bg-[#5eead4]"}`} style={{ width: `${Math.min(100, state.pct ?? 0)}%` }} />
              </div>
              <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div>
                  <dt className="text-sm text-[#bde8f5]">{(state.remaining ?? 0) >= 0 ? "Còn lại" : "Đã vượt"}</dt>
                  <dd className="text-lg font-extrabold tabular-nums">{vnd(Math.abs(state.remaining ?? 0))}</dd>
                </div>
                <div>
                  <dt className="text-sm text-[#bde8f5]">Đã dùng</dt>
                  <dd className="text-lg font-extrabold tabular-nums">{state.pct}%</dd>
                </div>
                <div>
                  <dt className="text-sm text-[#bde8f5]">Mỗi ngày còn tiêu được</dt>
                  <dd className="text-lg font-extrabold tabular-nums">{state.perDay ? vnd(state.perDay) : "–"}</dd>
                </div>
                <div>
                  <dt className="text-sm text-[#bde8f5]">Còn</dt>
                  <dd className="text-lg font-extrabold tabular-nums">{state.daysLeft} ngày</dd>
                </div>
              </dl>
            </>
          )}
          {tips.length > 0 && (
            <ul className="flex flex-col gap-1.5 border-t border-white/15 pt-3 text-base">
              {tips.map((t) => (
                <li key={t} className="flex gap-2">
                  <span aria-hidden className="mt-2.5 size-1.5 shrink-0 rounded-full bg-[#5eead4]" />
                  {t}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {showForm && (
        <section className="flex flex-col gap-3 rounded-2xl border border-[#e1e8e6] bg-white p-4">
          <h2 className="text-lg font-extrabold">{budget ? "Sửa ngân sách" : "Đặt ngân sách tháng"}</h2>
          <BudgetForm budget={budget} onDone={() => setEditing(false)} />
        </section>
      )}

      <section className="flex flex-col gap-2 rounded-2xl border border-[#c9daf0] bg-[#f3f8fd] p-4 text-[#0f2854]">
        <p className="flex items-center gap-2 text-base font-extrabold">
          <IconLogo className="size-5 [--logo-check:#f3f8fd]" /> TuTin giữ ví giúp bạn
        </p>
        <p className="text-base text-[#2b3f61]">Khi bạn nhờ soạn giỏ mà không nói số tiền, TuTin dùng phần ngân sách còn lại. Trước khi đặt, phiếu đặt hàng luôn ghi đơn đó ảnh hưởng ngân sách ra sao.</p>
        <div className="flex flex-wrap gap-1.5">
          {["Soạn giỏ trong ngân sách còn lại", "Tháng này tôi tiêu bao nhiêu?", "Tôi tiêu nhiều nhất vào đâu?"].map((t) => (
            <button key={t} type="button" onClick={() => askTuTin(t)} className="min-h-10 rounded-full border border-[#c9daf0] bg-white px-3 text-sm font-semibold text-[#1c4d8d] hover:border-[#1c4d8d]">
              {t}
            </button>
          ))}
        </div>
      </section>

      {spending && (
        <section className="flex flex-col gap-3 rounded-2xl border border-[#e1e8e6] bg-white p-4">
          <h2 className="text-lg font-extrabold">Theo danh mục</h2>
          {cats.length === 0 && !state?.cats.length && <p className="text-base text-[#55625f]">Tháng này chưa có đơn nào.</p>}
          <ul className="flex flex-col gap-3">
            {cats.map(([k, v]) => {
              const lim = catLimit(k);
              return (
                <li key={k} className="flex flex-col gap-1">
                  <p className="flex justify-between gap-2 text-base">
                    <span className="font-semibold">{catLabel(k)}</span>
                    <span className="tabular-nums">
                      {vnd(v)}
                      {lim && <span className="text-[#55625f]"> / {vnd(lim.limit)}</span>}
                    </span>
                  </p>
                  <Bar pct={lim ? lim.pct : Math.round((v / Math.max(spending.total, 1)) * 100)} level={lim ? lim.level : "none"} label={catLabel(k)} />
                </li>
              );
            })}
            {state?.cats
              .filter((c) => !spending.byCat[c.cat])
              .map((c) => (
                <li key={c.cat} className="flex flex-col gap-1">
                  <p className="flex justify-between gap-2 text-base">
                    <span className="font-semibold">{catLabel(c.cat)}</span>
                    <span className="tabular-nums text-[#55625f]">0đ / {vnd(c.limit)}</span>
                  </p>
                  <Bar pct={0} level="ok" label={catLabel(c.cat)} />
                </li>
              ))}
          </ul>
        </section>
      )}

      {spending && (
        <section className="flex flex-col gap-3 rounded-2xl border border-[#e1e8e6] bg-white p-4">
          <h2 className="text-lg font-extrabold">Các tháng gần đây</h2>
          <ul className="flex flex-col gap-2.5">
            {[spending, ...history].map((h) => (
              <li key={h.month} className="grid grid-cols-[88px_1fr_auto] items-center gap-3 text-base">
                <span className={`tabular-nums ${h.month === month ? "font-bold" : "text-[#55625f]"}`}>{`${Number(h.month.slice(5))}/${h.month.slice(0, 4)}`}</span>
                <span className="h-3 overflow-hidden rounded-full bg-[#e6ecea]">
                  <span className="block h-full rounded-full bg-[#1c4d8d]" style={{ width: `${(h.total / maxHist) * 100}%` }} />
                </span>
                <span className="tabular-nums">{vnd(h.total)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {spending && month && spending.orders.length > 0 && (
        <section className="flex flex-col gap-2 rounded-2xl border border-[#e1e8e6] bg-white p-4">
          <h2 className="text-lg font-extrabold">Đơn tính vào {monthLabel(month)}</h2>
          <ul>
            {spending.orders.map((o) => (
              <li key={o.id} className="border-b border-[#eef2f1] last:border-0">
                <Link href={`/don/${o.id}`} className="flex min-h-12 items-center justify-between gap-3 py-2 text-base hover:text-[#0b5f56]">
                  <span className="min-w-0">
                    <span className="line-clamp-1 font-semibold">{o.product}</span>
                    <span className="text-sm text-[#55625f]">
                      {o.code} · {ddmm(o.created_at)} · {catLabel(o.cat)}
                    </span>
                  </span>
                  <span className="shrink-0 font-bold tabular-nums">{vnd(o.total_vnd)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </ChoMauFrame>
  );
}
