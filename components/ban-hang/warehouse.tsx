"use client";

import { ArrowDownToLine, ArrowUpFromLine, Bot, Check, ClipboardCheck, ClipboardList, Factory, PackageCheck, Plus, Scale, Trash2, Truck, Undo2, X } from "lucide-react";
import { useMemo, useState, type ChangeEvent } from "react";
import type { KhoRes, NguonHangRes, SourcingProduct, StockCardRes, StockDoc } from "@/lib/ban-hang/api-types";
import { api, useApi } from "./api";
import { useWidth } from "./charts";
import { dateTimeVi, dec, ErrorBox, Fold, Kpi, ScrollHint, Spinner, StockBadge, TONE, vnd, vndShort } from "./ui";

// Kho hàng: phiếu nhập / xuất / kiểm kê (đặt hàng → nhận hàng có ghi số vỡ → hoàn tác), thẻ kho từng sản phẩm,
// và nhà cung cấp + so sánh nguồn hàng (giá thực mỗi món bán được, giao chậm, MOQ) → lập đơn đặt hàng một chạm.

const XUAT_REASONS: [string, string][] = [
  ["hang_hong", "Hàng vỡ / hỏng"],
  ["tra_ncc", "Trả nhà cung cấp"],
  ["mau_tang", "Mẫu / quà tặng"],
  ["ban_le", "Bán lẻ tại chỗ"],
  ["chuyen_kho", "Chuyển kho khác"],
  ["khac", "Lý do khác"],
];
const STATUS_TONE: Record<string, string> = { cho_hang: "warn", da_nhan: "trust", da_xuat: "info", da_kiem: "ink", da_huy: "ink" };
const KIND_ICON = { nhap: ArrowDownToLine, xuat: ArrowUpFromLine, kiem_ke: ClipboardCheck } as const;
const dayVi = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit" }) : "—");
const DAY = 86_400_000;

// ---------------------------------------------------------------- phiếu kho
export function StockDocs({ onChanged }: { onChanged?: () => void }) {
  const q = useApi<KhoRes>("/kho");
  const [form, setForm] = useState(false);
  const [filter, setFilter] = useState<"" | "cho_hang" | "nhap" | "xuat" | "kiem_ke">("");
  const [now] = useState(() => Date.now());
  const reload = () => {
    q.reload();
    onChanged?.();
  };
  if (q.error) return <ErrorBox error={q.error} onRetry={q.reload} />;
  if (!q.data) return <Spinner />;
  const { docs } = q.data;
  const since = now - 30 * DAY;
  const live = docs.filter((d) => d.status !== "da_huy");
  const waiting = live.filter((d) => d.status === "cho_hang");
  const recentIn = live.filter((d) => d.kind === "nhap" && d.status === "da_nhan" && d.posted_at && new Date(d.posted_at).getTime() >= since);
  const ordered = recentIn.reduce((s, d) => s + d.lines.reduce((a, l) => a + l.qty_ordered, 0), 0);
  const broken = recentIn.reduce((s, d) => s + d.lines.reduce((a, l) => a + l.qty_defect, 0), 0);
  const outs = live.filter((d) => d.kind === "xuat" && d.posted_at && new Date(d.posted_at).getTime() >= since);
  const shown = docs.filter((d) => (!filter ? true : filter === "cho_hang" ? d.status === "cho_hang" : d.kind === filter));
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 @2xl:grid-cols-4">
        <Kpi label="Đơn đặt đang chờ về" value={waiting.length} sub={<span className="text-xs text-ink-mute">{vnd(waiting.reduce((s, d) => s + d.total_vnd, 0))}</span>} icon={<Truck size={13} aria-hidden />} />
        <Kpi label="Tiền nhập hàng 30 ngày" value={vndShort(recentIn.reduce((s, d) => s + d.total_vnd, 0))} sub={<span className="text-xs text-ink-mute">{recentIn.length} phiếu nhập</span>} icon={<ArrowDownToLine size={13} aria-hidden />} />
        <Kpi label="Vỡ / lỗi khi nhận (30 ngày)" value={ordered ? `${dec((broken / ordered) * 100)}%` : "—"} sub={<span className="text-xs text-ink-mute">{broken} / {ordered} món</span>} icon={<PackageCheck size={13} aria-hidden />} />
        <Kpi label="Xuất ngoài bán sàn (30 ngày)" value={outs.reduce((s, d) => s + d.lines.reduce((a, l) => a - l.qty, 0), 0)} sub={<span className="text-xs text-ink-mute">hỏng, mẫu tặng, trả hàng…</span>} icon={<ArrowUpFromLine size={13} aria-hidden />} />
      </div>

      <Fold id="stock-docs" title="Phiếu nhập · xuất · kiểm kê" defaultOpen>
      <section className="card overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 p-5 pb-3">
          <div className="mr-auto">
            <h2 className="font-bold">Phiếu nhập · xuất · kiểm kê</h2>
            <p className="mt-0.5 text-[13px] leading-relaxed text-ink-soft">Mỗi lần tồn kho đổi ngoài đơn bán trên sàn đều có phiếu. Nhập hàng tự tính lại giá vốn bình quân (hàng vỡ làm giá mỗi món tốt cao lên).</p>
          </div>
          <button type="button" className="btn-primary !py-2" onClick={() => setForm((v) => !v)}>
            {form ? <X size={15} aria-hidden /> : <Plus size={15} aria-hidden />} {form ? "Đóng" : "Tạo phiếu"}
          </button>
        </div>
        {form && (
          <div className="px-5 pb-4">
            <DocForm
              data={q.data}
              onDone={() => {
                setForm(false);
                reload();
              }}
            />
          </div>
        )}
        <div className="flex flex-wrap gap-1.5 px-5 pb-3">
          {(
            [
              ["", "Tất cả"],
              ["cho_hang", `Chờ hàng về (${waiting.length})`],
              ["nhap", "Nhập"],
              ["xuat", "Xuất"],
              ["kiem_ke", "Kiểm kê"],
            ] as const
          ).map(([k, l]) => (
            <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)} className={`chip border transition ${filter === k ? "border-brand bg-brand-soft text-brand" : "border-line bg-white text-ink-soft hover:text-ink"}`}>
              {l}
            </button>
          ))}
        </div>
        {!shown.length ? (
          <p className="px-5 pb-5 text-sm text-ink-soft">Chưa có phiếu nào. Bấm “Tạo phiếu” khi nhập hàng về, đặt hàng, xuất hủy hoặc kiểm kê.</p>
        ) : (
          <ul className="divide-y divide-line border-t border-line">
            {shown.map((d) => (
              <DocRow key={d.id} d={d} now={now} onChanged={reload} />
            ))}
          </ul>
        )}
      </section>
      </Fold>
    </div>
  );
}

function DocRow({ d, now, onChanged }: { d: StockDoc; now: number; onChanged: () => void }) {
  const [receiving, setReceiving] = useState(false);
  const [defects, setDefects] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const [all, setAll] = useState(false);
  const Icon = KIND_ICON[d.kind] ?? ClipboardList;
  const late = d.status === "cho_hang" && d.expected_at && new Date(d.expected_at).getTime() < now;
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setErr(null);
    try {
      await fn();
      setReceiving(false);
      onChanged();
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(false);
    }
  };
  const lines = all ? d.lines : d.lines.slice(0, 3);
  return (
    <li className={`px-5 py-3.5 text-sm ${d.status === "da_huy" ? "opacity-55" : ""}`}>
      <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
        <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${d.kind === "nhap" ? "bg-trust-soft text-trust-dark" : d.kind === "xuat" ? "bg-info-soft text-info" : "bg-cream text-ink-soft"}`}>
          <Icon size={17} aria-hidden />
        </span>
        <div className="min-w-[200px] flex-1">
          <p className="flex flex-wrap items-center gap-2">
            <b className="font-mono">{d.code}</b>
            <span className={`chip border ${TONE[STATUS_TONE[d.status] ?? "ink"]}`}>{d.status_label}</span>
            {late && <span className={`chip border ${TONE.danger}`}>Trễ hẹn</span>}
            {d.source === "tro_ly" && (
              <span className="chip border border-brand/25 bg-brand-soft text-brand">
                <Bot size={12} aria-hidden /> Trợ lý lập
              </span>
            )}
          </p>
          <p className="mt-0.5 text-xs text-ink-mute">
            {d.kind_label}
            {d.supplier ? ` · ${d.supplier}` : ""}
            {d.reason_label ? ` · ${d.reason_label}` : ""}
            {" · "}
            {d.status === "cho_hang" ? `đặt ${dayVi(d.ordered_at)}, hẹn về ${dayVi(d.expected_at)}` : dateTimeVi(d.posted_at ?? d.created_at)}
            {d.note ? ` · ${d.note}` : ""}
          </p>
          <ul className="mt-1.5 space-y-0.5">
            {lines.map((l) => (
              <li key={l.sku} className="flex flex-wrap gap-x-2 text-[13px]">
                <span className="min-w-0 flex-1 truncate">{l.name}</span>
                <span className="tabular-nums text-ink-soft">
                  {d.kind === "nhap" ? (d.status === "cho_hang" ? `đặt ${l.qty_ordered}` : `+${l.qty}${l.qty_defect ? ` (đặt ${l.qty_ordered}, vỡ ${l.qty_defect})` : ""}`) : d.kind === "xuat" ? `${l.qty}` : `${l.qty >= 0 ? "+" : ""}${l.qty} theo kiểm kê`}
                  {l.unit_cost_vnd ? ` · ${vnd(l.unit_cost_vnd)}` : ""}
                </span>
              </li>
            ))}
          </ul>
          {d.lines.length > 3 && (
            <button type="button" className="mt-1 text-xs font-semibold text-brand" onClick={() => setAll((v) => !v)}>
              {all ? "Thu gọn" : `và ${d.lines.length - 3} món khác`}
            </button>
          )}
        </div>
        <div className="flex items-center gap-2">
          {d.total_vnd > 0 && <b className="tabular-nums">{vnd(d.total_vnd)}</b>}
          {d.status === "cho_hang" && (
            <button type="button" className="btn-primary !px-3 !py-1.5 text-xs" onClick={() => setReceiving((v) => !v)}>
              <PackageCheck size={14} aria-hidden /> Nhận hàng
            </button>
          )}
          {d.status !== "da_huy" && (
            <button
              type="button"
              className="btn-ghost !p-2"
              disabled={busy}
              title={d.status === "cho_hang" ? "Hủy đơn đặt" : "Hoàn tác phiếu (trả tồn + giá vốn như trước)"}
              aria-label={`Hủy phiếu ${d.code}`}
              onClick={() => window.confirm(d.status === "cho_hang" ? `Hủy đơn đặt ${d.code}?` : `Hoàn tác ${d.code}? Tồn kho và giá vốn sẽ trả về như trước phiếu này.`) && run(() => api("/kho/huy", { body: { doc: d.code } }))}
            >
              {d.status === "cho_hang" ? <Trash2 size={14} /> : <Undo2 size={14} />}
            </button>
          )}
        </div>
      </div>
      {receiving && (
        <div className="mt-3 rounded-xl bg-cream p-3">
          <p className="text-xs font-semibold text-ink-soft">Đếm hàng khi mở thùng – ghi số vỡ / lỗi (không vào kho, giá vốn món tốt tự tăng tương ứng):</p>
          <div className="mt-2 grid gap-2 @xl:grid-cols-2">
            {d.lines.map((l) => (
              <label key={l.sku} className="flex items-center gap-2 text-[13px]">
                <span className="min-w-0 flex-1 truncate">
                  {l.name} <span className="text-ink-mute">(đặt {l.qty_ordered})</span>
                </span>
                <span className="text-xs text-ink-mute">vỡ</span>
                <input type="number" min={0} max={l.qty_ordered} className="input !w-20 !py-1 text-right" value={defects[l.sku] ?? 0} onChange={(e) => setDefects((x) => ({ ...x, [l.sku]: Math.max(0, Math.min(l.qty_ordered, Number(e.target.value) || 0)) }))} />
              </label>
            ))}
          </div>
          <div className="mt-3 flex gap-2">
            <button type="button" className="btn-primary !py-1.5 text-sm" disabled={busy} onClick={() => run(() => api("/kho/nhan", { body: { doc: d.code, defects: Object.entries(defects).map(([sku, qty_defect]) => ({ sku, qty_defect })) } }))}>
              <Check size={14} aria-hidden /> Nhập kho
            </button>
            <button type="button" className="btn-ghost !py-1.5 text-sm" onClick={() => setReceiving(false)}>
              Thôi
            </button>
          </div>
        </div>
      )}
      {err != null && (
        <div className="mt-2">
          <ErrorBox error={err} />
        </div>
      )}
    </li>
  );
}

type Mode = "nhap" | "dat" | "xuat" | "kiem_ke";
type FormLine = { sku: string; qty: number; unit: number | ""; defect: number };

function DocForm({ data, onDone }: { data: KhoRes; onDone: () => void }) {
  const [mode, setMode] = useState<Mode>("dat");
  const [supplier, setSupplier] = useState("");
  const [reason, setReason] = useState("hang_hong");
  const [lead, setLead] = useState(5);
  const [note, setNote] = useState("");
  const [lines, setLines] = useState<FormLine[]>([{ sku: "", qty: 1, unit: "", defect: 0 }]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const prod = useMemo(() => new Map(data.products.map((p) => [p.sku, p])), [data.products]);
  const isIn = mode === "nhap" || mode === "dat";
  const setLine = (i: number, patch: Partial<FormLine>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const total = isIn ? lines.reduce((s, l) => s + (Number(l.unit) || 0) * l.qty, 0) : 0;
  const submit = async () => {
    setBusy(true);
    setErr(null);
    try {
      await api("/kho", {
        body: {
          kind: isIn ? "nhap" : mode,
          pending: mode === "dat",
          supplier_id: isIn && supplier ? supplier : null,
          reason: mode === "xuat" ? reason : null,
          note: note.trim() || null,
          lead_days: mode === "dat" ? lead : undefined,
          lines: lines.filter((l) => l.sku).map((l) => ({ sku: l.sku, qty: l.qty, unit_cost_vnd: isIn && l.unit !== "" ? Number(l.unit) : null, qty_defect: mode === "nhap" ? l.defect : undefined })),
        },
      });
      onDone();
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="rounded-2xl border border-line bg-cream/60 p-4">
      <div className="inline-flex flex-wrap gap-1 rounded-full bg-white p-1 text-sm font-semibold shadow-sm" role="group" aria-label="Loại phiếu">
        {(
          [
            ["dat", "Đặt hàng (chờ về)"],
            ["nhap", "Hàng đã về kho"],
            ["xuat", "Xuất kho"],
            ["kiem_ke", "Kiểm kê"],
          ] as [Mode, string][]
        ).map(([k, l]) => (
          <button key={k} type="button" aria-pressed={mode === k} onClick={() => setMode(k)} className={`rounded-full px-3.5 py-1.5 transition ${mode === k ? "bg-brand text-white" : "text-ink-soft hover:text-brand"}`}>
            {l}
          </button>
        ))}
      </div>
      <div className="mt-3 grid gap-3 @xl:grid-cols-3">
        {isIn && (
          <div>
            <label className="label" htmlFor="doc-sup">
              Nhà cung cấp
            </label>
            <select id="doc-sup" className="input !py-1.5" value={supplier} onChange={(e) => setSupplier(e.target.value)}>
              <option value="">— Không ghi —</option>
              {data.suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
        )}
        {mode === "dat" && (
          <div>
            <label className="label" htmlFor="doc-lead">
              Hẹn giao sau (ngày)
            </label>
            <input id="doc-lead" type="number" min={0} max={180} className="input !py-1.5" value={lead} onChange={(e) => setLead(Math.max(0, Number(e.target.value) || 0))} />
          </div>
        )}
        {mode === "xuat" && (
          <div>
            <label className="label" htmlFor="doc-reason">
              Lý do xuất
            </label>
            <select id="doc-reason" className="input !py-1.5" value={reason} onChange={(e) => setReason(e.target.value)}>
              {XUAT_REASONS.map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </select>
          </div>
        )}
        <div className={isIn || mode === "xuat" ? "" : "@xl:col-span-3"}>
          <label className="label" htmlFor="doc-note">
            Ghi chú
          </label>
          <input id="doc-note" className="input !py-1.5" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} placeholder={mode === "kiem_ke" ? "VD: kiểm kê cuối tháng" : "Không bắt buộc"} />
        </div>
      </div>
      <div className="mt-3 space-y-2">
        <div className="hidden gap-2 text-[11px] font-bold text-ink-mute uppercase @xl:grid @xl:grid-cols-[minmax(0,1fr)_90px_120px_80px_32px]">
          <span>Sản phẩm</span>
          <span className="text-right">{mode === "kiem_ke" ? "Đếm được" : mode === "xuat" ? "Số xuất" : "Số đặt"}</span>
          <span className="text-right">{isIn ? "Giá nhập/món" : "Tồn hiện tại"}</span>
          <span className="text-right">{mode === "nhap" ? "Vỡ" : ""}</span>
          <span />
        </div>
        {lines.map((l, i) => {
          const p = prod.get(l.sku);
          return (
            <div key={i} className="grid grid-cols-[minmax(0,1fr)_80px] gap-2 @xl:grid-cols-[minmax(0,1fr)_90px_120px_80px_32px]">
              <select aria-label="Sản phẩm" className="input col-span-2 !py-1.5 @xl:col-span-1" value={l.sku} onChange={(e) => setLine(i, { sku: e.target.value, unit: prod.get(e.target.value)?.quote_vnd ?? prod.get(e.target.value)?.cost_vnd ?? "" })}>
                <option value="">— Chọn sản phẩm —</option>
                {data.products.map((x) => (
                  <option key={x.sku} value={x.sku}>
                    {x.name} (tồn {x.stock})
                  </option>
                ))}
              </select>
              <input aria-label="Số lượng" type="number" min={0} className="input !py-1.5 text-right" value={l.qty} onChange={(e) => setLine(i, { qty: Math.max(0, Number(e.target.value) || 0) })} />
              {isIn ? (
                <input aria-label="Giá nhập mỗi món" type="number" min={0} step={1000} className="input !py-1.5 text-right" value={l.unit} onChange={(e) => setLine(i, { unit: e.target.value === "" ? "" : Math.max(0, Number(e.target.value)) })} />
              ) : (
                <span className="self-center text-right text-sm tabular-nums text-ink-soft">{p ? p.stock : "—"}</span>
              )}
              {mode === "nhap" ? <input aria-label="Số vỡ" type="number" min={0} className="input !py-1.5 text-right" value={l.defect} onChange={(e) => setLine(i, { defect: Math.max(0, Number(e.target.value) || 0) })} /> : <span className="hidden @xl:block" />}
              <button type="button" className="btn-ghost !p-1.5" aria-label="Bỏ dòng" disabled={lines.length === 1} onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}>
                <X size={14} />
              </button>
            </div>
          );
        })}
        <button type="button" className="text-sm font-semibold text-brand" onClick={() => setLines((ls) => [...ls, { sku: "", qty: 1, unit: "", defect: 0 }])}>
          + Thêm sản phẩm
        </button>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button type="button" className="btn-primary !py-2" disabled={busy || !lines.some((l) => l.sku)} onClick={submit}>
          <Check size={15} aria-hidden /> {mode === "dat" ? "Lập đơn đặt hàng" : mode === "nhap" ? "Nhập kho" : mode === "xuat" ? "Xuất kho" : "Chốt kiểm kê"}
        </button>
        {total > 0 && <span className="text-sm text-ink-soft">Tổng tiền hàng: <b className="text-ink">{vnd(total)}</b></span>}
      </div>
      {err != null && (
        <div className="mt-3">
          <ErrorBox error={err} />
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- thẻ kho
export function StockCardView() {
  const list = useApi<KhoRes>("/kho");
  const [sku, setSku] = useState("");
  const [days, setDays] = useState(60);
  const first = list.data?.products[0]?.sku ?? "";
  const cur = sku || first;
  const q = useApi<StockCardRes>(cur ? `/kho/the-kho?sku=${encodeURIComponent(cur)}&days=${days}` : null);
  if (list.error) return <ErrorBox error={list.error} onRetry={list.reload} />;
  if (!list.data) return <Spinner />;
  if (!list.data.products.length) return <p className="card p-5 text-sm text-ink-soft">Chưa có sản phẩm nào.</p>;
  const c = q.data;
  const rows = c ? [...c.entries].reverse() : [];
  const tin = c ? c.entries.reduce((s, e) => s + e.in, 0) : 0;
  const tout = c ? c.entries.reduce((s, e) => s + e.out, 0) : 0;
  return (
    <Fold id="stock-card" title="Thẻ kho" defaultOpen>
    <section className="card overflow-hidden">
      <div className="flex flex-wrap items-end gap-3 p-5 pb-3">
        <div className="mr-auto">
          <h2 className="font-bold">Thẻ kho</h2>
          <p className="mt-0.5 text-[13px] leading-relaxed text-ink-soft">Từng lần hàng vào / ra kho và tồn sau mỗi lần – đối chiếu khi số đếm thực tế lệch.</p>
        </div>
        <div>
          <label className="label" htmlFor="sc-sku">
            Sản phẩm
          </label>
          <select id="sc-sku" className="input !w-auto max-w-[320px] !py-1.5" value={cur} onChange={(e) => setSku(e.target.value)}>
            {list.data.products.map((p) => (
              <option key={p.sku} value={p.sku}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="sc-days">
            Khoảng
          </label>
          <select id="sc-days" className="input !w-auto !py-1.5" value={days} onChange={(e) => setDays(Number(e.target.value))}>
            {[30, 60, 90].map((n) => (
              <option key={n} value={n}>
                {n} ngày
              </option>
            ))}
          </select>
        </div>
      </div>
      {q.error ? (
        <div className="p-5">
          <ErrorBox error={q.error} onRetry={q.reload} />
        </div>
      ) : !c ? (
        <Spinner />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 px-5 pb-3 @2xl:grid-cols-4">
            <Kpi label={`Tồn đầu kỳ (${days} ngày trước)`} value={c.opening} />
            <Kpi label="Nhập trong kỳ" value={`+${tin}`} />
            <Kpi label="Xuất + bán trong kỳ" value={`−${tout}`} />
            <Kpi label="Tồn hiện tại" value={c.stock} sub={<span className="text-xs text-ink-mute">giá vốn {vnd(c.cost_vnd)}/món</span>} />
          </div>
          <BalanceChart entries={c.entries} opening={c.opening} days={days} />
          <div className="relative max-h-[480px] overflow-auto">
            <ScrollHint />
            <table className="w-full min-w-[720px] text-left text-sm">
              <caption className="sr-only">Thẻ kho {c.name}</caption>
              <thead className="sticky top-0 bg-cream text-xs text-ink-mute">
                <tr>
                  {["Ngày", "Diễn giải", "Mã phiếu", "Nhập", "Xuất", "Tồn", "Ghi chú"].map((h, i) => (
                    <th key={h} scope="col" className={`p-3 ${[3, 4, 5].includes(i) ? "text-right" : ""}`}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((e, i) => (
                  <tr key={i} className={`border-t border-line ${e.in ? "bg-trust-soft/40" : ""}`}>
                    <td className="p-3 whitespace-nowrap tabular-nums">{dayVi(e.at)}</td>
                    <td className="p-3">{e.label}</td>
                    <td className="p-3 font-mono text-xs">{e.ref ?? "—"}</td>
                    <td className="p-3 text-right font-semibold text-trust-dark tabular-nums">{e.in ? `+${e.in}` : ""}</td>
                    <td className="p-3 text-right tabular-nums">{e.out ? `−${e.out}` : ""}</td>
                    <td className="p-3 text-right font-bold tabular-nums">{e.balance}</td>
                    <td className="p-3 text-xs text-ink-mute">{e.note ?? ""}</td>
                  </tr>
                ))}
                <tr className="border-t border-line bg-cream/60">
                  <td className="p-3" colSpan={5}>
                    Tồn đầu kỳ
                  </td>
                  <td className="p-3 text-right font-bold tabular-nums">{c.opening}</td>
                  <td />
                </tr>
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
    </Fold>
  );
}

/** Đường tồn kho theo thời gian (bậc thang): dốc xuống = bán, nhảy lên = nhập hàng. Một chuỗi, không cần chú thích. */
function BalanceChart({ entries, opening, days }: { entries: StockCardRes["entries"]; opening: number; days: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const [end] = useState(() => Date.now());
  const [box, W] = useWidth<HTMLDivElement>(720);
  const H = 170;
  const P = { l: 34, r: 10, t: 10, b: 22 };
  const start = end - days * DAY;
  const pts = [{ t: start, v: opening, e: null as (typeof entries)[number] | null }, ...entries.map((e) => ({ t: new Date(e.at).getTime(), v: e.balance, e }))];
  const max = Math.max(4, ...pts.map((p) => p.v));
  const x = (t: number) => P.l + ((Math.min(end, Math.max(start, t)) - start) / (end - start)) * (W - P.l - P.r);
  const y = (v: number) => P.t + (1 - v / max) * (H - P.t - P.b);
  let d = `M${x(pts[0].t)},${y(pts[0].v)}`;
  for (let i = 1; i < pts.length; i++) d += ` H${x(pts[i].t)} V${y(pts[i].v)}`;
  d += ` H${x(end)}`;
  const area = `${d} V${y(0)} H${x(start)} Z`;
  const h = hover == null ? null : pts[hover];
  return (
    <div ref={box} className="relative px-5 pb-3">
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="block" role="img" aria-label="Tồn kho theo thời gian" onMouseLeave={() => setHover(null)}>
        <defs>
          <linearGradient id="bal-wash" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#005a9c" stopOpacity="0.16" />
            <stop offset="1" stopColor="#005a9c" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0, 0.5, 1].map((f) => (
          <g key={f}>
            <line x1={P.l} x2={W - P.r} y1={y(max * f)} y2={y(max * f)} stroke="#e6ebf1" />
            <text x={P.l - 6} y={y(max * f) + 4} textAnchor="end" fontSize="10" fill="#66727c">
              {Math.round(max * f)}
            </text>
          </g>
        ))}
        <path d={area} fill="url(#bal-wash)" />
        <path d={d} fill="none" stroke="#005a9c" strokeWidth="2" strokeLinejoin="round" />
        {pts.map((p, i) =>
          p.e?.in ? <circle key={i} cx={x(p.t)} cy={y(p.v)} r="4" fill="#047857" stroke="#fff" strokeWidth="2" /> : null,
        )}
        {pts.map((p, i) => {
          const nx = i + 1 < pts.length ? x(pts[i + 1].t) : x(end);
          return <rect key={`h${i}`} x={x(p.t)} y={P.t} width={Math.max(3, nx - x(p.t))} height={H - P.t - P.b} fill="transparent" onMouseEnter={() => setHover(i)} />;
        })}
        {h && <line x1={x(h.t)} x2={x(h.t)} y1={P.t} y2={H - P.b} stroke="#a9b6c6" strokeDasharray="3 3" />}
        <text x={P.l} y={H - 6} fontSize="10" fill="#66727c">
          {dayVi(new Date(start).toISOString())}
        </text>
        <text x={W - P.r} y={H - 6} fontSize="10" fill="#66727c" textAnchor="end">
          Hôm nay
        </text>
      </svg>
      {h && (
        <div className="pointer-events-none absolute top-1 rounded-lg border border-line bg-white px-2.5 py-1.5 text-xs shadow-md" style={{ left: x(h.t) + 28 /* lề px-5 + 8 */, transform: x(h.t) > W * 0.7 ? "translateX(calc(-100% - 16px))" : undefined }}>
          <b>{dayVi(new Date(h.t).toISOString())}</b> · tồn <b className="tabular-nums">{h.v}</b>
          {h.e && (
            <span className="block text-ink-soft">
              {h.e.label}
              {h.e.in ? ` +${h.e.in}` : h.e.out ? ` −${h.e.out}` : ""}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- nhà cung cấp & so sánh nguồn hàng
export function Sourcing({ ask, onChanged }: { ask: (q: string) => void; onChanged?: () => void }) {
  const [pick, setPick] = useState<{ sku: string; qty: number }>({ sku: "", qty: 0 });
  const path = pick.sku ? `/nguon-hang?sku=${encodeURIComponent(pick.sku)}${pick.qty ? `&qty=${pick.qty}` : ""}` : "/nguon-hang";
  const q = useApi<NguonHangRes>(path);
  const [made, setMade] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [addSup, setAddSup] = useState(false);
  const [addQuote, setAddQuote] = useState(false);
  const [more, setMore] = useState(false);
  if (q.error && !q.data) return <ErrorBox error={q.error} onRetry={q.reload} />;
  if (!q.data) return <Spinner />;
  const { suppliers, quotes, compare } = q.data;
  const skuList = [...new Map(quotes.map((x) => [x.sku, x.name])).entries()];
  const planCash = compare.plan.reduce((s, p) => s + p.cash_vnd, 0);
  const order = async (p: NguonHangRes["compare"]["plan"][number]) => {
    setBusy(p.supplier_id);
    setErr(null);
    try {
      const leads = p.lines.map((l) => compare.products.find((x) => x.sku === l.sku)?.options.find((o) => o.supplier_id === p.supplier_id)).map((o) => (o ? (o.lead_days_actual ?? o.lead_days_quoted) : 7));
      const r = await api<{ code: string }>("/kho", { body: { kind: "nhap", pending: true, supplier_id: p.supplier_id, lead_days: Math.round(Math.max(...leads)), note: "Lập từ đề xuất so sánh nguồn hàng", lines: p.lines.map((l) => ({ sku: l.sku, qty: l.qty, unit_cost_vnd: l.unit_cost_vnd })) } });
      setMade((m) => ({ ...m, [p.supplier_id]: r.code }));
      onChanged?.();
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(null);
    }
  };
  if (!suppliers.length)
    return (
      <div id="sup-panel" className="scroll-mt-24 space-y-4">
        <div className="card p-6 text-sm text-ink-soft">
          <p className="font-bold text-ink">Chưa có nhà cung cấp nào.</p>
          <p className="mt-1">Thêm nơi bạn lấy hàng và báo giá của họ – trợ lý sẽ so sánh giá thực mỗi món bán được (tính cả hàng vỡ, giao chậm, số lượng tối thiểu) và đề xuất nên nhập ở đâu.</p>
        </div>
        <SupplierForm onDone={q.reload} />
      </div>
    );
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 @2xl:grid-cols-4">
        <Kpi label="Món cần nhập" value={compare.products.length} icon={<Scale size={13} aria-hidden />} />
        <Kpi label="Tiết kiệm được mỗi tháng" value={vndShort(compare.total_monthly_saving_vnd)} sub={<span className="text-xs text-ink-mute">nếu chuyển sang nguồn tốt nhất</span>} />
        <Kpi label="Vốn cho đợt nhập đề xuất" value={vndShort(planCash)} sub={<span className="text-xs text-ink-mute">{compare.plan.length} nhà cung cấp</span>} />
        <Kpi label="Nhà cung cấp" value={suppliers.length} sub={<span className="text-xs text-ink-mute">{quotes.length} báo giá</span>} icon={<Factory size={13} aria-hidden />} />
      </div>

      {compare.plan.length > 0 && !pick.sku && (
        <Fold id="restock-plan" title="Đề xuất đợt nhập hàng – gộp theo nhà cung cấp" defaultOpen>
        <section className="card p-5">
          <div className="flex flex-wrap items-start gap-2">
            <div className="mr-auto">
              <h2 className="font-bold">Đề xuất đợt nhập hàng – gộp theo nhà cung cấp</h2>
              <p className="mt-0.5 text-[13px] leading-relaxed text-ink-soft">Mỗi món lấy ở nơi rẻ nhất tính trên món bán được; món sắp hết mà nơi rẻ giao chậm thì chia: phần gấp lấy nơi giao nhanh.</p>
            </div>
            <button type="button" className="btn-outline !py-1.5 text-sm" onClick={() => ask("So sánh nguồn hàng cho các món cần nhập và giải thích nên nhập ở đâu, bao nhiêu, tiết kiệm được bao nhiêu")}>
              <Bot size={14} aria-hidden /> Nhờ trợ lý giải thích
            </button>
          </div>
          <div className="mt-3 grid gap-3 @2xl:grid-cols-2 @5xl:grid-cols-3">
            {compare.plan.map((p) => (
              <div key={p.supplier_id} className="flex flex-col rounded-2xl border border-line p-4">
                <p className="font-bold">{p.supplier}</p>
                <ul className="mt-2 flex-1 space-y-1 text-[13px]">
                  {p.lines.map((l) => (
                    <li key={l.sku} className="flex gap-2">
                      <span className="min-w-0 flex-1 truncate">{l.name}</span>
                      <span className="tabular-nums text-ink-soft">
                        {l.qty} × {vndShort(l.unit_cost_vnd)}
                      </span>
                    </li>
                  ))}
                </ul>
                <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3">
                  <b className="mr-auto tabular-nums">{vnd(p.cash_vnd)}</b>
                  {made[p.supplier_id] ? (
                    <span className={`chip border ${TONE.trust}`}>
                      <Check size={12} aria-hidden /> Đã lập {made[p.supplier_id]}
                    </span>
                  ) : (
                    <button type="button" className="btn-primary !px-3 !py-1.5 text-xs whitespace-nowrap" disabled={busy != null} onClick={() => order(p)}>
                      <Truck size={14} aria-hidden /> {busy === p.supplier_id ? "Đang lập…" : "Lập đơn đặt hàng"}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
          {err != null && (
            <div className="mt-3">
              <ErrorBox error={err} />
            </div>
          )}
        </section>
        </Fold>
      )}

      <Fold id="source-compare" title="So sánh nguồn hàng từng sản phẩm" defaultOpen>
      <section className="card overflow-hidden">
        <div className="flex flex-wrap items-end gap-3 p-5 pb-3">
          <div className="mr-auto">
            <h2 className="font-bold">So sánh nguồn hàng từng sản phẩm</h2>
            <p className="mt-0.5 max-w-3xl text-[13px] leading-relaxed text-ink-soft">{compare.method}</p>
          </div>
          <div>
            <label className="label" htmlFor="src-sku">
              Xem sản phẩm
            </label>
            <select id="src-sku" className="input !w-auto max-w-[280px] !py-1.5" value={pick.sku} onChange={(e) => setPick({ sku: e.target.value, qty: 0 })}>
              <option value="">Các món cần nhập</option>
              {skuList.map(([s, n]) => (
                <option key={s} value={s}>
                  {n}
                </option>
              ))}
            </select>
          </div>
          {pick.sku && (
            <div>
              <label className="label" htmlFor="src-qty">
                Định nhập (món)
              </label>
              <input id="src-qty" type="number" min={0} className="input !w-28 !py-1.5" placeholder="theo dự báo" value={pick.qty || ""} onChange={(e) => setPick((p) => ({ ...p, qty: Math.max(0, Number(e.target.value) || 0) }))} />
            </div>
          )}
        </div>
        {!compare.products.length ? (
          <p className="px-5 pb-5 text-sm text-ink-soft">Chưa món nào cần nhập theo dự báo. Chọn một sản phẩm ở trên để so sánh nhà cung cấp.</p>
        ) : (
          <>
            {(more ? compare.products : compare.products.slice(0, 5)).map((p) => (
              <CompareBlock key={p.sku} p={p} ask={ask} />
            ))}
            {compare.products.length > 5 && (
              <div className="border-t border-line px-5 py-3 text-center">
                <button type="button" className="text-sm font-semibold text-brand" onClick={() => setMore((v) => !v)}>
                  {more ? "Thu gọn" : `Xem thêm ${compare.products.length - 5} món cần nhập`}
                </button>
              </div>
            )}
          </>
        )}
      </section>
      </Fold>

      <Fold id="suppliers" title="Nhà cung cấp" hint="Tỉ lệ vỡ, thời gian giao, đúng hẹn; ghi báo giá, thêm nhà cung cấp" icon={<Truck size={18} aria-hidden />}>
      <section id="sup-panel" className="card scroll-mt-24 overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 p-5 pb-3">
          <div className="mr-auto">
            <h2 className="font-bold">Nhà cung cấp</h2>
            <p className="mt-0.5 text-[13px] leading-relaxed text-ink-soft">Tỉ lệ vỡ, thời gian giao, đúng hẹn tính từ các phiếu nhập đã nhận – không phải lời hứa trong báo giá.</p>
          </div>
          <button type="button" className="btn-outline !py-1.5 text-sm" onClick={() => setAddQuote((v) => !v)}>
            <Plus size={14} aria-hidden /> Ghi báo giá
          </button>
          <button type="button" className="btn-outline !py-1.5 text-sm" onClick={() => setAddSup((v) => !v)}>
            <Plus size={14} aria-hidden /> Nhà cung cấp
          </button>
        </div>
        {addSup && (
          <div className="px-5 pb-4">
            <SupplierForm
              onDone={() => {
                setAddSup(false);
                q.reload();
              }}
            />
          </div>
        )}
        {addQuote && (
          <div className="px-5 pb-4">
            <QuoteForm
              suppliers={suppliers}
              skus={skuList}
              onDone={() => {
                setAddQuote(false);
                q.reload();
              }}
            />
          </div>
        )}
        <div className="relative overflow-x-auto">
          <ScrollHint />
          <table className="w-full min-w-[820px] text-left text-sm">
            <caption className="sr-only">Nhà cung cấp</caption>
            <thead className="bg-cream text-xs text-ink-mute">
              <tr>
                {["Nhà cung cấp", "Mặt hàng", "Lần nhập (90 ngày)", "Vỡ thực tế", "Giao thực tế", "Đúng hẹn", "Ghi chú"].map((h, i) => (
                  <th key={h} scope="col" className={`p-3 ${[1, 2, 3, 4, 5].includes(i) ? "text-right" : ""}`}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {suppliers.map((s) => (
                <tr key={s.id} className="border-t border-line align-top">
                  <td className="p-3">
                    <b>{s.name}</b>
                    <span className="block text-xs text-ink-mute">{s.region}</span>
                    {s.contact && <span className="block text-xs text-ink-mute">{s.contact}</span>}
                  </td>
                  <td className="p-3 text-right tabular-nums">{s.products}</td>
                  <td className="p-3 text-right tabular-nums">
                    {s.deliveries}
                    <span className="block text-xs text-ink-mute">{s.ordered_units} món</span>
                  </td>
                  <td className={`p-3 text-right font-semibold tabular-nums ${s.defect_pct != null && s.defect_pct >= 8 ? "text-danger" : ""}`}>{s.defect_pct == null ? "—" : `${dec(s.defect_pct)}%`}</td>
                  <td className="p-3 text-right tabular-nums">{s.avg_lead_days == null ? "—" : `${dec(s.avg_lead_days)} ngày`}</td>
                  <td className={`p-3 text-right tabular-nums ${s.on_time_pct != null && s.on_time_pct < 70 ? "font-semibold text-danger" : ""}`}>{s.on_time_pct == null ? "—" : `${s.on_time_pct}%`}</td>
                  <td className="max-w-[280px] p-3 text-xs text-ink-soft">{s.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      </Fold>
    </div>
  );
}

function CompareBlock({ p, ask }: { p: SourcingProduct; ask: (q: string) => void }) {
  const best = p.options[0];
  return (
    <div className="border-t border-line px-5 py-4">
      <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
        <div className="min-w-[220px] flex-1">
          <p className="flex flex-wrap items-center gap-2">
            <b>{p.name}</b>
            <StockBadge status={p.status_key} label={p.status} />
          </p>
          <p className="mt-0.5 text-xs text-ink-mute">
            Tồn {p.stock} · bán {dec(p.velocity_per_day)}/ngày · {p.days_of_cover == null ? "chưa bán" : `đủ bán ${p.days_of_cover} ngày`} · cần {p.need_qty} món · giá bán {vnd(p.price_vnd)}
          </p>
          {p.pending_orders.length > 0 && (
            <p className="mt-1 text-xs text-warn">
              <Truck size={12} className="mr-1 inline" aria-hidden />
              Đang chờ về: {p.pending_orders.map((o) => `${o.qty} món (${o.code}${o.supplier ? `, ${o.supplier}` : ""}, hẹn ${dayVi(o.expected_at)})`).join("; ")}
            </p>
          )}
        </div>
        <div className="text-right text-xs">
          {p.current_supplier && <p className="text-ink-mute">Đang lấy: <b className="text-ink">{p.current_supplier}</b></p>}
          {p.best_supplier && <p className="text-ink-mute">Tốt nhất: <b className="text-trust-dark">{p.best_supplier}</b></p>}
          {p.monthly_saving_vnd > 0 && <p className="mt-0.5 font-bold text-trust-dark">Tiết kiệm ~{vnd(p.monthly_saving_vnd)}/tháng</p>}
        </div>
        <button type="button" className="btn-ghost !px-2 !py-1 text-xs text-brand" onClick={() => ask(`So sánh nguồn hàng cho ${p.name} (${p.sku}): nên nhập ở đâu, bao nhiêu, vì sao?`)}>
          <Bot size={13} aria-hidden /> Hỏi trợ lý
        </button>
      </div>
      {p.split && (
        <div className="mt-2 rounded-xl bg-warn-soft px-3 py-2 text-[13px] text-ink ring-1 ring-warn/25">
          <b>Nên chia đơn:</b> lấy gấp <b>{p.split.urgent.qty}</b> món ở {p.split.urgent.supplier} (về sau ~{dec(p.split.urgent.lead_days)} ngày) để khỏi đứt hàng, còn <b>{p.split.main.qty}</b> món đặt {p.split.main.supplier} (rẻ hơn, ~{dec(p.split.main.lead_days)} ngày). Lợi hơn đặt hết một nơi khoảng <b>{vnd(p.split.saving_vnd)}</b>.
        </div>
      )}
      <div className="relative mt-3 overflow-x-auto">
        <ScrollHint />
        <table className="w-full min-w-[680px] text-left text-[13px]">
          <caption className="sr-only">So sánh nhà cung cấp cho {p.name}</caption>
          <thead className="text-[11px] text-ink-mute">
            <tr>
              {["Nhà cung cấp", "Giá + ship", "Tỉ lệ vỡ", "Thời gian giao", "Giá / món bán được", "Mất do đứt hàng", "Giá thực / món"].map((h, i) => (
                <th key={h} scope="col" className={`px-2 pb-1.5 font-bold whitespace-nowrap ${i ? "text-right" : ""}`}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {p.options.map((o) => {
              const isBest = o === best;
              const isCur = o.supplier === p.current_supplier;
              return (
                <tr key={o.supplier_id} className={`border-t border-line ${isBest ? "bg-trust-soft/50" : ""}`}>
                  <td className="px-2 py-2">
                    <span className="font-semibold">{o.supplier}</span>
                    <span className="ml-1.5 inline-flex gap-1">
                      {isBest && <span className={`chip border !py-0 text-[10px] ${TONE.trust}`}>Tốt nhất</span>}
                      {isCur && <span className={`chip border !py-0 text-[10px] ${TONE.ink}`}>Đang lấy</span>}
                    </span>
                    <span className="block text-[11px] text-ink-mute">
                      đặt {o.order_qty} món{o.moq > 1 ? ` (tối thiểu ${o.moq})` : ""} · {vndShort(o.cash_vnd)}
                    </span>
                    {o.price_change_pct != null && o.price_change_pct !== 0 && <span className={`block text-[11px] ${o.price_change_pct > 0 ? "text-danger" : "text-trust-dark"}`}>{o.price_change_pct > 0 ? "▲" : "▼"} giá {Math.abs(o.price_change_pct)}% so với báo giá trước</span>}
                  </td>
                  <td className="px-2 py-2 text-right tabular-nums">
                    {vnd(o.unit_cost_vnd)}
                    <span className="block text-[11px] text-ink-mute">+{vndShort(o.ship_per_unit_vnd)} ship</span>
                  </td>
                  <td className={`px-2 py-2 text-right tabular-nums ${o.defect_pct_actual != null && o.defect_pct_actual > o.defect_pct_quoted + 2 ? "font-semibold text-danger" : ""}`}>
                    {dec(o.defect_pct_used)}%
                    <span className="block text-[11px] font-normal text-ink-mute">{o.defect_pct_actual == null ? "theo báo giá" : `báo giá ${dec(o.defect_pct_quoted)}%`}</span>
                  </td>
                  <td className={`px-2 py-2 text-right tabular-nums ${o.lead_days_actual != null && o.lead_days_actual > o.lead_days_quoted + 1 ? "font-semibold text-danger" : ""}`}>
                    {dec(o.lead_days_actual ?? o.lead_days_quoted)} ngày
                    <span className="block text-[11px] font-normal text-ink-mute">{o.lead_days_actual == null ? "theo báo giá" : `hứa ${o.lead_days_quoted} ngày`}</span>
                  </td>
                  <td className="px-2 py-2 text-right font-semibold tabular-nums">{vnd(o.cost_per_good_unit_vnd)}</td>
                  <td className="px-2 py-2 text-right tabular-nums">{o.stockout_cost_vnd ? <span className="text-danger">{vndShort(o.stockout_cost_vnd)} <span className="text-[11px]">({o.lost_sales_units} món)</span></span> : "—"}</td>
                  <td className="px-2 py-2 text-right font-bold tabular-nums">{vnd(o.effective_per_unit_vnd)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function SupplierForm({ onDone }: { onDone: () => void }) {
  const [f, setF] = useState({ name: "", region: "", contact: "", note: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const save = async () => {
    setBusy(true);
    setErr(null);
    try {
      await api("/nguon-hang", { body: { name: f.name, region: f.region || null, contact: f.contact || null, note: f.note || null } });
      onDone();
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="rounded-2xl border border-line bg-cream/60 p-4">
      <div className="grid gap-3 @xl:grid-cols-2">
        {(
          [
            ["name", "Tên nhà cung cấp *", "VD: Xưởng gốm Hạ Lam"],
            ["region", "Khu vực", "VD: Bát Tràng, Hà Nội"],
            ["contact", "Liên hệ", "Tên, số điện thoại"],
            ["note", "Ghi chú", "Điểm mạnh / yếu"],
          ] as const
        ).map(([k, l, ph]) => (
          <div key={k}>
            <label className="label" htmlFor={`sup-${k}`}>
              {l}
            </label>
            <input id={`sup-${k}`} className="input !py-1.5" value={f[k]} placeholder={ph} onChange={(e) => setF((x) => ({ ...x, [k]: e.target.value }))} />
          </div>
        ))}
      </div>
      <button type="button" className="btn-primary mt-3 !py-2" disabled={busy || f.name.trim().length < 2} onClick={save}>
        <Check size={15} aria-hidden /> Lưu nhà cung cấp
      </button>
      {err != null && (
        <div className="mt-3">
          <ErrorBox error={err} />
        </div>
      )}
    </div>
  );
}

function QuoteForm({ suppliers, skus, onDone }: { suppliers: NguonHangRes["suppliers"]; skus: [string, string][]; onDone: () => void }) {
  const [f, setF] = useState({ supplier_id: suppliers[0]?.id ?? "", sku: skus[0]?.[0] ?? "", unit_cost_vnd: 0, ship_per_unit_vnd: 0, moq: 1, lead_days: 7, defect_pct: 2, note: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const num = (k: keyof typeof f) => (e: ChangeEvent<HTMLInputElement>) => setF((x) => ({ ...x, [k]: Math.max(0, Number(e.target.value) || 0) }));
  const save = async () => {
    setBusy(true);
    setErr(null);
    try {
      await api("/nguon-hang/bao-gia", { body: { ...f, moq: Math.max(1, f.moq), note: f.note || null } });
      onDone();
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="rounded-2xl border border-line bg-cream/60 p-4">
      <div className="grid gap-3 @xl:grid-cols-4">
        <div className="@xl:col-span-2">
          <label className="label" htmlFor="qt-sup">
            Nhà cung cấp
          </label>
          <select id="qt-sup" className="input !py-1.5" value={f.supplier_id} onChange={(e) => setF((x) => ({ ...x, supplier_id: e.target.value }))}>
            {suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
        <div className="@xl:col-span-2">
          <label className="label" htmlFor="qt-sku">
            Sản phẩm
          </label>
          <select id="qt-sku" className="input !py-1.5" value={f.sku} onChange={(e) => setF((x) => ({ ...x, sku: e.target.value }))}>
            {skus.map(([s, n]) => (
              <option key={s} value={s}>
                {n}
              </option>
            ))}
          </select>
        </div>
        {(
          [
            ["unit_cost_vnd", "Giá nhập/món (đ)"],
            ["ship_per_unit_vnd", "Ship/món (đ)"],
            ["moq", "Đặt tối thiểu"],
            ["lead_days", "Giao sau (ngày)"],
            ["defect_pct", "Tỉ lệ vỡ (%)"],
          ] as const
        ).map(([k, l]) => (
          <div key={k}>
            <label className="label" htmlFor={`qt-${k}`}>
              {l}
            </label>
            <input id={`qt-${k}`} type="number" min={0} className="input !py-1.5 text-right" value={f[k]} onChange={num(k)} />
          </div>
        ))}
        <div className="@xl:col-span-3">
          <label className="label" htmlFor="qt-note">
            Ghi chú
          </label>
          <input id="qt-note" className="input !py-1.5" value={f.note} onChange={(e) => setF((x) => ({ ...x, note: e.target.value }))} />
        </div>
      </div>
      <button type="button" className="btn-primary mt-3 !py-2" disabled={busy || !f.supplier_id || !f.sku || f.unit_cost_vnd <= 0} onClick={save}>
        <Check size={15} aria-hidden /> Lưu báo giá
      </button>
      {err != null && (
        <div className="mt-3">
          <ErrorBox error={err} />
        </div>
      )}
    </div>
  );
}
