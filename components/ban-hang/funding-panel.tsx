"use client";

import { ExternalLink, HandCoins, Info } from "lucide-react";
import { useState } from "react";
import { useApi } from "./api";
import { ErrorBox, Kpi, ScrollHint, Spinner, StockBadge, TONE, vnd, vndShort } from "./ui";

// Vốn nhập hàng: lô nào đáng nhập (còn lãi sau phí sàn, giá vốn), tiền shop có đủ không, thiếu thì vay có lợi không.
// Phần Vay vốn nhanh là ĐỀ XUẤT: chỉ tính toán và mở trang giới thiệu, chưa kết nối dịch vụ vay nào (thu tiền qua MoMo ở momo-panel.tsx).

type FundingItem = {
  sku: string;
  name: string;
  status: string;
  status_label: string;
  reorder_qty: number;
  reorder_cost_vnd: number;
  unit_profit_vnd: number | null;
  batch_profit_vnd: number | null;
  sell_days: number | null;
  loan_months: number | null;
  loan_interest_vnd: number | null;
  roi_pct: number | null;
  verdict: "nen_nhap" | "nhap_bang_von_san_co" | "khong_nen_nhap" | "chua_du_du_lieu";
  reason: string;
};
type FundingRes = {
  rate_monthly_pct: number;
  cash_vnd: number | null;
  items: FundingItem[];
  plan: { need_vnd: number; shortfall_vnd: number | null; loan_amount_vnd: number; borrow_vnd: number; below_min: boolean; loan_interest_vnd: number; loan_profit_after_interest_vnd: number; suggest_loan: boolean; self_funded: string[]; loan_funded: string[] };
  summary: string;
  momo: { name: string; min_vnd: number; lender: string; url: string; note: string };
  disclaimer: string;
};
const VERDICT: Record<FundingItem["verdict"], { label: string; tone: string }> = {
  nen_nhap: { label: "Nên nhập", tone: "trust" },
  nhap_bang_von_san_co: { label: "Nhập bằng vốn sẵn có", tone: "info" },
  khong_nen_nhap: { label: "Không nên nhập", tone: "danger" },
  chua_du_du_lieu: { label: "Chưa đủ dữ liệu", tone: "ink" },
};
const digits = (s: string) => Number(s.replace(/\D/g, "")) || 0;

export function FundingPanel({ horizon, lead }: { horizon: number; lead: number }) {
  const [cashText, setCashText] = useState("");
  const [rate, setRate] = useState(2);
  const [applied, setApplied] = useState<{ cash: number | null; rate: number }>({ cash: null, rate: 2 });
  const q = useApi<FundingRes>(`/von-nhap?horizon=${horizon}&lead=${lead}&rate=${applied.rate}${applied.cash != null ? `&cash=${applied.cash}` : ""}`);
  return (
    <section id="fund-panel" className="card scroll-mt-4 overflow-hidden ring-2 ring-info/30" aria-labelledby="fund-title">
      <div className="flex flex-wrap items-end gap-3 p-5 pb-3">
        <div className="mr-auto">
          <h2 id="fund-title" className="flex items-center gap-2 font-bold">
            <HandCoins size={18} className="text-info" aria-hidden /> Vốn nhập hàng: đủ không, vay có lời không?
          </h2>
          <p className="mt-1 max-w-2xl text-[13px] leading-relaxed text-ink-soft">So lãi dự kiến của từng lô (thực nhận sau phí sàn − giá vốn, theo 28 ngày gần nhất) với tiền lãi vay trong thời gian bán hết lô.</p>
        </div>
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setApplied({ cash: cashText.trim() ? digits(cashText) : null, rate });
          }}
        >
          <div>
            <label className="label" htmlFor="fund-cash">
              Tiền shop đang có để nhập hàng
            </label>
            <input id="fund-cash" className="input !w-44" inputMode="numeric" placeholder="VD: 20.000.000" value={cashText} onChange={(e) => setCashText(e.target.value ? digits(e.target.value).toLocaleString("vi-VN") : "")} />
          </div>
          <div>
            <label className="label" htmlFor="fund-rate">
              Lãi suất vay (%/tháng)
            </label>
            <input id="fund-rate" className="input !w-24" type="number" min={0} max={10} step={0.1} value={rate} onChange={(e) => setRate(Number(e.target.value))} />
          </div>
          <button className="btn-primary !py-2">Tính</button>
        </form>
      </div>
      {q.error ? (
        <div className="p-5">
          <ErrorBox error={q.error} onRetry={q.reload} />
        </div>
      ) : !q.data ? (
        <Spinner />
      ) : !q.data.items.length ? (
        <p className="px-5 pb-5 text-sm text-ink-soft">{q.data.summary}</p>
      ) : (
        <FundingBody d={q.data} />
      )}
    </section>
  );
}

function FundingBody({ d }: { d: FundingRes }) {
  const p = d.plan;
  return (
    <>
      <div className="grid grid-cols-2 gap-3 px-5 pb-3 @2xl:grid-cols-4">
        <Kpi label="Vốn cần cho lô đáng nhập" value={vndShort(p.need_vnd)} />
        <Kpi label="Còn thiếu" value={p.shortfall_vnd == null ? "—" : vndShort(p.shortfall_vnd)} sub={p.shortfall_vnd == null ? <span className="text-xs text-ink-mute">nhập số tiền đang có</span> : undefined} />
        <Kpi label={`Tiền lãi nếu vay (${d.rate_monthly_pct}%/tháng)`} value={p.borrow_vnd ? vndShort(p.loan_interest_vnd) : "—"} />
        <Kpi label="Lãi lô vay nhập, sau lãi vay" value={p.borrow_vnd ? vndShort(p.loan_profit_after_interest_vnd) : "—"} />
      </div>
      <div className={`mx-5 mb-3 rounded-2xl border p-4 text-sm ${TONE[p.suggest_loan ? "info" : p.shortfall_vnd ? "warn" : "trust"]}`}>
        <p className="font-semibold text-ink">{d.summary}</p>
        {p.suggest_loan && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white p-3 ring-1 ring-line">
            <p className="text-xs text-ink-soft">
              <b className="text-ink">{d.momo.name}</b> · từ {vnd(d.momo.min_vnd)}, tất toán bất kỳ lúc nào, bên cho vay {d.momo.lender}. {d.momo.note}
              {p.below_min && <span className="block text-warn">Khoản thiếu nhỏ hơn mức vay tối thiểu nên đã tính theo {vnd(d.momo.min_vnd)}.</span>}
            </p>
            <a href={d.momo.url} target="_blank" rel="noopener noreferrer" className="btn-primary !py-2 text-sm">
              Tìm hiểu gói Vay vốn nhanh <ExternalLink size={14} aria-hidden />
            </a>
          </div>
        )}
      </div>
      <div className="relative overflow-x-auto">
        <ScrollHint />
        <table className="w-full min-w-[900px] text-left text-sm">
          <caption className="sr-only">Đánh giá từng lô nhập hàng</caption>
          <thead className="bg-cream text-xs text-ink-mute">
            <tr>
              {["Sản phẩm", "Cần nhập", "Vốn", "Lãi/món", "Lãi cả lô", "Bán hết trong", "Lãi trên vốn", "Đánh giá"].map((h, i) => (
                <th key={h} scope="col" className={`p-3 ${i && i < 7 ? "text-right" : ""}`}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {d.items.map((i) => (
              <tr key={i.sku} className="border-t border-line align-top">
                <td className="p-3">
                  <b>{i.name}</b>
                  <span className="mt-1 block">
                    <StockBadge status={i.status} label={i.status_label} />
                  </span>
                </td>
                <td className="p-3 text-right tabular-nums">{i.reorder_qty}</td>
                <td className="p-3 text-right tabular-nums">{vnd(i.reorder_cost_vnd)}</td>
                <td className={`p-3 text-right tabular-nums ${(i.unit_profit_vnd ?? 0) < 0 ? "font-semibold text-danger" : ""}`}>{vnd(i.unit_profit_vnd)}</td>
                <td className="p-3 text-right tabular-nums">{vnd(i.batch_profit_vnd)}</td>
                <td className="p-3 text-right tabular-nums">{i.sell_days == null ? "—" : `${i.sell_days} ngày`}</td>
                <td className="p-3 text-right tabular-nums">{i.roi_pct == null ? "—" : `${i.roi_pct.toLocaleString("vi-VN")}%`}</td>
                <td className="max-w-[280px] p-3">
                  <span className={`chip border ${TONE[VERDICT[i.verdict].tone]}`}>{VERDICT[i.verdict].label}</span>
                  <span className="mt-1 block text-xs text-ink-soft">{i.reason}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="flex items-start gap-1.5 border-t border-line px-5 py-2 text-xs text-ink-mute">
        <Info size={13} className="mt-0.5 shrink-0" aria-hidden /> {d.disclaimer} Phần Vay vốn nhanh là đề xuất: TuTin chưa kết nối dịch vụ vay, nút chỉ mở trang giới thiệu gói vay.
      </p>
    </>
  );
}
