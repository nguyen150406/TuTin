"use client";

import { CalendarClock, Coins, Info, Landmark, Megaphone, Plus, Receipt, Trash2, TrendingUp, Wallet } from "lucide-react";
import { useState, type FormEvent } from "react";
import { api, useApi } from "./api";
import { ChannelChip, dec, Delta, ErrorBox, Fold, Kpi, ScrollHint, Spinner, TONE, vnd, vndShort } from "./ui";

// Tab "Lãi thật & thuế": lãi sau phí sàn, giá vốn, quảng cáo, vận hành (tổng và từng sàn); khai chi phí; khai mốc đổi phí
// theo ngày; ước tính thuế hộ kinh doanh từ doanh thu mọi kênh (gồm QR MoMo). Mọi con số do máy chủ tính.

const CH_OPTS = [
  ["shopee", "Shopee"],
  ["tiktok", "TikTok Shop"],
  ["lazada", "Lazada"],
  ["tiki", "Tiki"],
  ["momo", "QR MoMo (ngoài sàn)"],
  ["khac", "Kênh khác"],
] as const;
const CH_NAME = Object.fromEntries(CH_OPTS) as Record<string, string>;
const KIND_LABEL: Record<string, string> = { quang_cao: "Quảng cáo", van_hanh: "Vận hành", khac: "Khác" };
const dmy = (iso: string) => new Date(iso).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
const isoVn = (iso: string) => new Date(new Date(iso).getTime() + 7 * 3600_000).toISOString().slice(0, 10);
const today = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
const daysAgo = (n: number) => new Date(Date.now() + 7 * 3600_000 - n * 86_400_000).toISOString().slice(0, 10);
const digits = (s: string) => Number(s.replace(/\D/g, "")) || 0;
const num = (s: string) => (s.trim() === "" ? null : Number(s.replace(",", ".")));

export function ProfitTax({ ask }: { ask: (q: string) => void }) {
  const [ver, setVer] = useState(0);
  const changed = () => setVer((v) => v + 1);
  return (
    <div className="space-y-5">
      <Fold id="true-profit" title="Lãi thật" defaultOpen>
      <TrueProfit key={`tp${ver}`} ask={ask} />
      </Fold>
      <Fold id="costs-fees" title="Chi phí ngoài phí sàn & mốc đổi phí sàn" hint="Khai tiền quảng cáo, nhân viên, đóng gói… và ngày sàn đổi phí" icon={<Megaphone size={18} aria-hidden />}>
        <div className="grid gap-5 @5xl:grid-cols-2">
          <CostsEditor onChange={changed} />
          <FeeVersions onChange={changed} />
        </div>
      </Fold>
      <Fold id="tax" title="Thuế hộ kinh doanh (ước tính tham khảo)" hint="Doanh thu từ đầu năm so với ngưỡng chịu thuế" icon={<Landmark size={18} aria-hidden />}>
        <TaxCard key={`tax${ver}`} />
      </Fold>
    </div>
  );
}

// ---------------------------------------------------------------- lãi thật
type TrueProfitRes = {
  days: number;
  revenue_vnd: number;
  fees_vnd: number;
  cogs_vnd: number | null;
  gross_profit_vnd: number;
  ads_vnd: number;
  operating_vnd: number;
  other_vnd: number;
  costs_vnd: number;
  true_profit_vnd: number;
  true_margin_pct: number | null;
  true_profit_change_pct: number | null;
  ads_rate_pct: number | null;
  cogs_known: boolean;
  fees_estimated: boolean;
  costs_declared: boolean;
  channels: { channel: string; name: string; revenue_vnd: number; fees_vnd: number; fee_rate_pct: number | null; gross_profit_vnd: number; own_costs_vnd: number; shared_costs_vnd: number; true_profit_vnd: number; true_margin_pct: number | null }[];
  steps: { label: string; vnd: number }[];
  method: string;
};

function TrueProfit({ ask }: { ask: (q: string) => void }) {
  const [days, setDays] = useState(30);
  const q = useApi<TrueProfitRes>(`/lai-that?days=${days}`);
  if (q.error) return <ErrorBox error={q.error} onRetry={q.reload} />;
  if (!q.data) return <Spinner />;
  const d = q.data;
  const max = Math.max(1, d.revenue_vnd);
  return (
    <section className="card p-5" aria-labelledby="tp-title">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="tp-title" className="flex items-center gap-2 text-lg font-bold">
            <TrendingUp size={18} aria-hidden /> Lãi thật {days} ngày gần nhất
          </h2>
          <p className="mt-0.5 max-w-3xl text-[13px] leading-relaxed text-ink-soft">{d.method}</p>
        </div>
        <div className="flex gap-1 rounded-full bg-cream p-1 text-xs font-semibold" role="group" aria-label="Chọn kỳ">
          {[7, 30, 90].map((n) => (
            <button key={n} type="button" aria-pressed={days === n} onClick={() => setDays(n)} className={`rounded-full px-3 py-1.5 ${days === n ? "bg-brand text-white" : "text-ink-soft hover:text-brand"}`}>
              {n} ngày
            </button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 @2xl:grid-cols-3 @5xl:grid-cols-5">
        <Kpi label="Tiền hàng" icon={<Coins size={13} aria-hidden />} value={vndShort(d.revenue_vnd)} />
        <Kpi label="Phí sàn" icon={<Receipt size={13} aria-hidden />} value={vndShort(d.fees_vnd)} sub={<span className="text-xs text-ink-mute">{d.revenue_vnd ? dec((d.fees_vnd / d.revenue_vnd) * 100) : "—"}% doanh thu{d.fees_estimated ? " · có ước tính" : ""}</span>} />
        <Kpi label="Giá vốn" icon={<Wallet size={13} aria-hidden />} value={d.cogs_vnd == null ? "—" : vndShort(d.cogs_vnd)} sub={d.cogs_known ? undefined : <span className="text-xs text-warn">thiếu giá vốn một số SKU</span>} />
        <Kpi label="Quảng cáo + vận hành" icon={<Megaphone size={13} aria-hidden />} value={vndShort(d.costs_vnd)} sub={<span className="text-xs text-ink-mute">quảng cáo {dec(d.ads_rate_pct)}% doanh thu</span>} />
        <Kpi label="Lãi thật" icon={<TrendingUp size={13} aria-hidden />} value={<span className={d.true_profit_vnd < 0 ? "text-danger" : ""}>{vndShort(d.true_profit_vnd)}</span>} sub={<Delta pct={d.true_profit_change_pct} />} />
      </div>
      {!d.costs_declared && (
        <p className={`mt-3 rounded-xl border p-3 text-sm ${TONE.warn}`}>Chưa khai chi phí quảng cáo / vận hành nên “lãi thật” đang bằng lãi sau phí và giá vốn. Thêm ở phần Chi phí bên dưới.</p>
      )}
      <div className="mt-5 grid gap-5 @6xl:grid-cols-[1fr_1.4fr]">
        <div>
          <h3 className="mb-2 text-sm font-bold">Từ doanh thu xuống lãi thật</h3>
          <ul className="space-y-2 text-sm">
            {d.steps.map((s, i) => {
              const last = i === d.steps.length - 1;
              return (
                <li key={s.label}>
                  <div className="flex justify-between text-xs">
                    <span className={last ? "font-bold" : ""}>{s.label}</span>
                    <span className={`tabular-nums ${s.vnd < 0 ? "text-danger" : ""} ${last ? "font-bold" : ""}`}>{vnd(s.vnd)}</span>
                  </div>
                  <div className="mt-1 h-2.5 rounded-full bg-cream">
                    <div className={`h-2.5 rounded-full ${i === 0 ? "bg-brand" : last ? (s.vnd < 0 ? "bg-danger" : "bg-[#047857]") : "bg-danger/60"}`} style={{ width: `${Math.min(100, (Math.abs(s.vnd) / max) * 100)}%` }} />
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
        <div className="relative overflow-x-auto">
          <h3 className="mb-2 text-sm font-bold">Lãi thật từng kênh</h3>
          <ScrollHint pad="px-0" />
          <table className="w-full min-w-[560px] text-left text-sm">
            <caption className="sr-only">Lãi thật theo kênh</caption>
            <thead className="bg-cream text-xs text-ink-mute">
              <tr>
                {["Kênh", "Doanh thu", "Lãi sau phí, giá vốn", "Chi phí riêng", "Chi phí chung", "Lãi thật"].map((h, i) => (
                  <th key={h} scope="col" className={`p-2.5 ${i ? "text-right" : ""}`}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {d.channels.map((c) => (
                <tr key={c.channel} className="border-t border-line">
                  <td className="p-2.5">
                    <ChannelChip channel={c.channel} name={c.name} />
                  </td>
                  <td className="p-2.5 text-right tabular-nums">{vnd(c.revenue_vnd)}</td>
                  <td className="p-2.5 text-right tabular-nums">{vnd(c.gross_profit_vnd)}</td>
                  <td className="p-2.5 text-right tabular-nums">{vnd(c.own_costs_vnd)}</td>
                  <td className="p-2.5 text-right tabular-nums">{vnd(c.shared_costs_vnd)}</td>
                  <td className={`p-2.5 text-right font-bold tabular-nums ${c.true_profit_vnd < 0 ? "text-danger" : ""}`}>
                    {vnd(c.true_profit_vnd)}
                    <span className="block text-xs font-normal text-ink-mute">{c.true_margin_pct == null ? "" : `biên ${dec(c.true_margin_pct)}%`}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {d.channels.some((c) => c.true_profit_vnd < 0 && c.revenue_vnd > 0) && (
            <button type="button" className="btn-ghost mt-2 text-sm" onClick={() => ask("Kênh nào đang lỗ sau quảng cáo và chi phí? Tôi nên cắt giảm gì?")}>
              Hỏi trợ lý vì sao kênh này lỗ
            </button>
          )}
        </div>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- chi phí
type CostRow = { id: string; channel: string | null; kind: string; from: string; to: string; amount_vnd: number; note: string | null };

function CostsEditor({ onChange }: { onChange: () => void }) {
  const q = useApi<{ costs: CostRow[] }>("/chi-phi");
  const [f, setF] = useState({ kind: "quang_cao", channel: "tiktok", from: daysAgo(29), to: today(), amount: "", note: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      await api("/chi-phi", { body: { kind: f.kind, channel: f.channel || null, period_from: f.from, period_to: f.to, amount_vnd: digits(f.amount), note: f.note.trim() || null } });
      setF({ ...f, amount: "", note: "" });
      q.reload();
      onChange();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const remove = async (id: string) => {
    await api(`/chi-phi?id=${id}`, { method: "DELETE" }).catch((e) => setErr((e as Error).message));
    q.reload();
    onChange();
  };
  return (
    <section id="cost-panel" className="card scroll-mt-24 p-5" aria-labelledby="cost-title">
      <h2 id="cost-title" className="flex items-center gap-2 font-bold">
        <Megaphone size={17} aria-hidden /> Chi phí ngoài phí sàn
      </h2>
      <p className="mt-0.5 text-[13px] leading-relaxed text-ink-soft">File của sàn không có tiền quảng cáo, nhân viên, đóng gói, thuê kho… Khai theo kỳ, TuTin chia đều theo ngày để tính lãi thật.</p>
      <form onSubmit={submit} className="mt-3 grid grid-cols-2 gap-2 @2xl:grid-cols-3">
        <div>
          <label className="label" htmlFor="c-kind">
            Loại
          </label>
          <select id="c-kind" className="input" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value, channel: e.target.value === "quang_cao" ? f.channel || "tiktok" : "" })}>
            <option value="quang_cao">Quảng cáo</option>
            <option value="van_hanh">Vận hành (nhân sự, kho…)</option>
            <option value="khac">Khác</option>
          </select>
        </div>
        <div>
          <label className="label" htmlFor="c-ch">
            Gắn với kênh
          </label>
          <select id="c-ch" className="input" value={f.channel} onChange={(e) => setF({ ...f, channel: e.target.value })}>
            <option value="">Chung cả shop</option>
            {CH_OPTS.map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="c-amt">
            Số tiền
          </label>
          <input id="c-amt" className="input" inputMode="numeric" required placeholder="VD: 6.000.000" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value ? digits(e.target.value).toLocaleString("vi-VN") : "" })} />
        </div>
        <div>
          <label className="label" htmlFor="c-from">
            Từ ngày
          </label>
          <input id="c-from" type="date" className="input" required value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} />
        </div>
        <div>
          <label className="label" htmlFor="c-to">
            Đến ngày
          </label>
          <input id="c-to" type="date" className="input" required value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} />
        </div>
        <div>
          <label className="label" htmlFor="c-note">
            Ghi chú
          </label>
          <input id="c-note" className="input" maxLength={200} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="VD: Ads livestream" />
        </div>
        <div className="col-span-2 flex items-center gap-3 @2xl:col-span-3">
          <button className="btn-primary !py-2" disabled={busy}>
            <Plus size={15} aria-hidden /> Thêm khoản chi
          </button>
          {err && (
            <p className="text-sm text-danger" role="alert">
              {err}
            </p>
          )}
        </div>
      </form>
      {q.error ? (
        <div className="mt-3">
          <ErrorBox error={q.error} onRetry={q.reload} />
        </div>
      ) : !q.data ? null : q.data.costs.length ? (
        <ul className="mt-4 divide-y divide-line text-sm">
          {q.data.costs.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span>
                <b>{KIND_LABEL[c.kind] ?? c.kind}</b> · {c.channel ? CH_NAME[c.channel] ?? c.channel : "Chung"}
                <span className="block text-xs text-ink-mute">
                  {dmy(c.from)} – {dmy(c.to)}
                  {c.note ? ` · ${c.note}` : ""}
                </span>
              </span>
              <span className="flex items-center gap-2">
                <b className="tabular-nums">{vnd(c.amount_vnd)}</b>
                <button type="button" className="btn-ghost !p-2" aria-label={`Xóa khoản chi ${c.note ?? KIND_LABEL[c.kind]}`} onClick={() => void remove(c.id)}>
                  <Trash2 size={14} />
                </button>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-sm text-ink-soft">Chưa có khoản chi nào.</p>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- mốc đổi phí
type Version = { effective_from: string; base: boolean; commission_pct: number | null; payment_pct: number | null; payment_fixed_vnd: number | null; service_pct: number | null; service_cap_vnd: number | null; note?: string | null; rate_on_200k_pct: number };
type FeeVersionsRes = { channels: { channel: string; name: string; versions: Version[] }[]; changes: { channel: string; name: string; effective_from: string; upcoming: boolean; days: number }[] };
const pctTxt = (x: number | null) => (x == null ? "—" : `${dec(x * 100)}%`);

function FeeVersions({ onChange }: { onChange: () => void }) {
  const q = useApi<FeeVersionsRes>("/moc-phi");
  const [f, setF] = useState({ channel: "tiktok", from: today(), commission: "", payment: "", fixed: "", service: "", cap: "", note: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      await api("/moc-phi", {
        method: "PUT",
        body: { channel: f.channel, effective_from: f.from, commission_pct: num(f.commission), payment_pct: num(f.payment), payment_fixed_vnd: f.fixed ? digits(f.fixed) : null, service_pct: num(f.service), service_cap_vnd: f.cap ? digits(f.cap) : null, seller_pays_shipping: false, note: f.note.trim() || null },
      });
      q.reload();
      onChange();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const remove = async (channel: string, iso: string) => {
    await api(`/moc-phi?channel=${channel}&from=${isoVn(iso)}`, { method: "DELETE" }).catch((e) => setErr((e as Error).message));
    q.reload();
    onChange();
  };
  return (
    <section className="card p-5" aria-labelledby="fee-title">
      <h2 id="fee-title" className="flex items-center gap-2 font-bold">
        <CalendarClock size={17} aria-hidden /> Mốc đổi phí sàn
      </h2>
      <p className="mt-0.5 text-[13px] leading-relaxed text-ink-soft">Sàn đổi phí giữa chừng thì đơn cũ vẫn tính phí cũ. Khai mốc mới theo thông báo của sàn (đơn không có cột phí sẽ tính theo đúng mốc của ngày đặt).</p>
      {q.data?.changes.filter((c) => c.upcoming).map((c) => (
        <p key={`${c.channel}${c.effective_from}`} className={`mt-2 rounded-xl border p-2.5 text-sm ${TONE.warn}`}>
          {c.name} đổi phí từ {dmy(c.effective_from)} — còn {c.days} ngày.
        </p>
      ))}
      <form onSubmit={submit} className="mt-3 grid grid-cols-2 gap-2 @2xl:grid-cols-4">
        <div>
          <label className="label" htmlFor="v-ch">
            Sàn
          </label>
          <select id="v-ch" className="input" value={f.channel} onChange={(e) => setF({ ...f, channel: e.target.value })}>
            {CH_OPTS.slice(0, 4).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="v-from">
            Áp dụng từ
          </label>
          <input id="v-from" type="date" className="input" required value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} />
        </div>
        <div>
          <label className="label" htmlFor="v-com">
            Hoa hồng / phí cố định (%)
          </label>
          <input id="v-com" className="input" inputMode="decimal" value={f.commission} onChange={(e) => setF({ ...f, commission: e.target.value })} placeholder="VD: 8" />
        </div>
        <div>
          <label className="label" htmlFor="v-pay">
            Phí thanh toán (%)
          </label>
          <input id="v-pay" className="input" inputMode="decimal" value={f.payment} onChange={(e) => setF({ ...f, payment: e.target.value })} placeholder="VD: 5" />
        </div>
        <div>
          <label className="label" htmlFor="v-fix">
            Phí cố định mỗi đơn (đ)
          </label>
          <input id="v-fix" className="input" inputMode="numeric" value={f.fixed} onChange={(e) => setF({ ...f, fixed: e.target.value })} placeholder="0" />
        </div>
        <div>
          <label className="label" htmlFor="v-svc">
            Phí dịch vụ (%)
          </label>
          <input id="v-svc" className="input" inputMode="decimal" value={f.service} onChange={(e) => setF({ ...f, service: e.target.value })} placeholder="VD: 3" />
        </div>
        <div>
          <label className="label" htmlFor="v-cap">
            Trần phí dịch vụ (đ)
          </label>
          <input id="v-cap" className="input" inputMode="numeric" value={f.cap} onChange={(e) => setF({ ...f, cap: e.target.value })} placeholder="VD: 50.000" />
        </div>
        <div className="flex items-end">
          <button className="btn-primary w-full !py-2" disabled={busy}>
            <Plus size={15} aria-hidden /> Lưu mốc phí
          </button>
        </div>
        {err && (
          <p className="col-span-2 text-sm text-danger @2xl:col-span-4" role="alert">
            {err}
          </p>
        )}
      </form>
      {q.error ? (
        <div className="mt-3">
          <ErrorBox error={q.error} onRetry={q.reload} />
        </div>
      ) : !q.data ? null : q.data.channels.length ? (
        <div className="mt-4 space-y-3">
          {q.data.channels.map((c) => (
            <div key={c.channel}>
              <ChannelChip channel={c.channel} name={c.name} />
              <ul className="mt-1.5 divide-y divide-line text-sm">
                {c.versions.map((v) => (
                  <li key={v.effective_from} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                    <span>
                      <b>{v.base ? "Mức gốc" : `Từ ${dmy(v.effective_from)}`}</b>
                      <span className="block text-xs text-ink-mute">
                        Hoa hồng {pctTxt(v.commission_pct)} · thanh toán {pctTxt(v.payment_pct)}
                        {v.payment_fixed_vnd ? ` + ${vnd(v.payment_fixed_vnd)}` : ""} · dịch vụ {pctTxt(v.service_pct)}
                        {v.service_cap_vnd ? ` (tối đa ${vnd(v.service_cap_vnd)})` : ""}
                        {v.note ? ` · ${v.note}` : ""}
                      </span>
                    </span>
                    <span className="flex items-center gap-2 text-xs">
                      <span className="tabular-nums">≈ {dec(v.rate_on_200k_pct)}% trên đơn 200k</span>
                      {!v.base && (
                        <button type="button" className="btn-ghost !p-2" aria-label={`Xóa mốc phí ${c.name} từ ${dmy(v.effective_from)}`} onClick={() => void remove(c.channel, v.effective_from)}>
                          <Trash2 size={14} />
                        </button>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      ) : (
        <p className="mt-3 text-sm text-ink-soft">Chưa khai biểu phí sàn nào. Mức gốc khai ở tab Nhập dữ liệu → Biểu phí.</p>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- thuế
type TaxRes = {
  year: number;
  ytd_revenue_vnd: number;
  projected_revenue_vnd: number;
  threshold_vnd: number;
  threshold_used_pct: number;
  status: "duoi_nguong" | "gan_nguong" | "vuot_nguong";
  status_label: string;
  cross_date: string | null;
  quarters: { quarter: number; revenue_vnd: number }[];
  channels: { channel: string; name: string; revenue_vnd: number; marketplace: boolean }[];
  marketplace_revenue_vnd: number;
  off_platform_revenue_vnd: number;
  estimate: { vat_vnd: number; pit_vnd: number; total_vnd: number; on_revenue_vnd: number } | null;
  notes: string[];
  legal_basis: string;
  settings: { threshold_vnd: number; vat_pct: number; pit_pct: number };
};
const TAX_TONE: Record<TaxRes["status"], string> = { duoi_nguong: "trust", gan_nguong: "warn", vuot_nguong: "danger" };

function TaxCard() {
  const [s, setS] = useState({ threshold: "1.000.000.000", vat: "1", pit: "0,5" });
  const [applied, setApplied] = useState(s);
  const q = useApi<TaxRes>(`/thue?threshold=${digits(applied.threshold)}&vat=${num(applied.vat) ?? 1}&pit=${num(applied.pit) ?? 0.5}`);
  return (
    <section className="card p-5" aria-labelledby="tax-title">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="tax-title" className="flex items-center gap-2 text-lg font-bold">
            <Landmark size={18} aria-hidden /> Thuế hộ kinh doanh (ước tính tham khảo)
          </h2>
          <p className="mt-0.5 max-w-3xl text-[13px] leading-relaxed text-ink-soft">Cộng doanh thu mọi kênh từ đầu năm — kể cả tiền khách trả qua QR MoMo — so với ngưỡng. Ngưỡng và tỉ lệ sửa được vì quy định 2026 các nguồn còn chưa thống nhất.</p>
        </div>
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setApplied(s);
          }}
        >
          <div>
            <label className="label" htmlFor="t-th">
              Ngưỡng doanh thu/năm
            </label>
            <input id="t-th" className="input !w-40" inputMode="numeric" value={s.threshold} onChange={(e) => setS({ ...s, threshold: e.target.value ? digits(e.target.value).toLocaleString("vi-VN") : "" })} />
          </div>
          <div>
            <label className="label" htmlFor="t-vat">
              GTGT %
            </label>
            <input id="t-vat" className="input !w-20" inputMode="decimal" value={s.vat} onChange={(e) => setS({ ...s, vat: e.target.value })} />
          </div>
          <div>
            <label className="label" htmlFor="t-pit">
              TNCN %
            </label>
            <input id="t-pit" className="input !w-20" inputMode="decimal" value={s.pit} onChange={(e) => setS({ ...s, pit: e.target.value })} />
          </div>
          <button className="btn-outline !py-2">Tính lại</button>
        </form>
      </div>
      {q.error ? (
        <div className="mt-3">
          <ErrorBox error={q.error} onRetry={q.reload} />
        </div>
      ) : !q.data ? (
        <Spinner />
      ) : (
        <TaxBody t={q.data} />
      )}
    </section>
  );
}

function TaxBody({ t }: { t: TaxRes }) {
  const used = Math.min(100, (t.ytd_revenue_vnd / Math.max(1, t.threshold_vnd)) * 100);
  const proj = Math.min(100, (t.projected_revenue_vnd / Math.max(1, t.threshold_vnd)) * 100);
  return (
    <div className="mt-4 grid gap-5 @5xl:grid-cols-[1.2fr_1fr]">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <span className={`chip border ${TONE[TAX_TONE[t.status]]}`}>{t.status_label}</span>
          <span className="text-sm text-ink-soft">
            Năm {t.year}: đã bán <b className="text-ink">{vnd(t.ytd_revenue_vnd)}</b> · dự báo cả năm <b className="text-ink">{vnd(t.projected_revenue_vnd)}</b>
          </span>
        </div>
        <div className="relative mt-3 h-3 rounded-full bg-cream" role="img" aria-label={`Đã dùng ${dec(t.threshold_used_pct)}% ngưỡng`}>
          <div className="absolute inset-y-0 left-0 rounded-full bg-brand/30" style={{ width: `${proj}%` }} />
          <div className="absolute inset-y-0 left-0 rounded-full bg-brand" style={{ width: `${used}%` }} />
        </div>
        <p className="mt-1 text-xs text-ink-mute">
          {dec(t.threshold_used_pct)}% ngưỡng {vnd(t.threshold_vnd)} (đậm = đã bán, nhạt = dự báo){t.cross_date ? ` · có thể chạm ngưỡng khoảng ${dmy(t.cross_date)}` : ""}
        </p>
        <div className="mt-4 grid grid-cols-2 gap-3 @xl:grid-cols-4">
          {t.quarters.map((x) => (
            <div key={x.quarter} className="rounded-xl bg-cream p-3">
              <p className="text-xs text-ink-mute">Quý {x.quarter}</p>
              <p className="font-bold tabular-nums">{vndShort(x.revenue_vnd)}</p>
            </div>
          ))}
        </div>
        {t.estimate && (
          <div className={`mt-4 rounded-2xl border p-4 text-sm ${TONE.danger}`}>
            <p className="font-bold text-ink">Ước tính thô nếu tính trên doanh thu dự báo {vnd(t.estimate.on_revenue_vnd)}</p>
            <p className="mt-1">
              GTGT {t.settings.vat_pct}%: <b>{vnd(t.estimate.vat_vnd)}</b> · TNCN {t.settings.pit_pct}%: <b>{vnd(t.estimate.pit_vnd)}</b> · Tổng <b>{vnd(t.estimate.total_vnd)}</b>
            </p>
            <p className="mt-1 text-xs text-ink-soft">Cách tính chính thức có thể thấp hơn (vd chỉ tính phần vượt ngưỡng) và trừ phần sàn đã khấu trừ thay.</p>
          </div>
        )}
      </div>
      <div>
        <h3 className="mb-2 text-sm font-bold">Doanh thu theo kênh từ đầu năm</h3>
        <ul className="divide-y divide-line text-sm">
          {t.channels.map((c) => (
            <li key={c.channel} className="flex items-center justify-between gap-3 py-2">
              {/* Nhãn sàn ở trên, ghi chú ở dưới – mọi dòng cùng một kiểu, không lúc một dòng lúc hai dòng. */}
              <span className="min-w-0">
                <ChannelChip channel={c.channel} name={c.name} />
                <span className="mt-0.5 block pl-1 text-xs text-ink-mute">{c.marketplace ? "sàn khấu trừ thuế thay" : "tự kê khai"}</span>
              </span>
              <b className="shrink-0 tabular-nums">{vnd(c.revenue_vnd)}</b>
            </li>
          ))}
        </ul>
        {t.off_platform_revenue_vnd > 0 && (
          <p className={`mt-3 rounded-xl border p-3 text-sm ${TONE.info}`}>
            <b>{vnd(t.off_platform_revenue_vnd)}</b> thu qua QR MoMo / kênh ngoài sàn: không ai khấu trừ thuế thay, bạn tự kê khai phần này.
          </p>
        )}
        <ul className="mt-3 space-y-1.5 text-xs text-ink-soft">
          {t.notes.map((n) => (
            <li key={n} className="flex gap-1.5">
              <Info size={13} className="mt-0.5 shrink-0" aria-hidden /> {n}
            </li>
          ))}
        </ul>
        <p className="mt-2 text-[11px] text-ink-mute">Căn cứ: {t.legal_basis} Đây không phải tư vấn thuế.</p>
      </div>
    </div>
  );
}
