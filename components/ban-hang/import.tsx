"use client";

import { Bot, Check, CheckCircle2, Download, FileSpreadsheet, FileUp, History, Info, Loader2, Percent, RefreshCw, Save, Trash2 } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import type { FeeRow, ImportsRes } from "@/lib/ban-hang/api-types";
import { api, uploadTooBig, useApi } from "./api";
import { channelColor, dateTimeVi, ErrorBox, Fold, ScrollHint, Spinner, vnd } from "./ui";

// Nhập dữ liệu thật của shop: file xuất từ trang quản lý người bán của từng sàn (CSV / Excel).
// Xem trước → sửa ánh xạ cột nếu cần → lưu. Không lưu file gốc, chỉ lưu các dòng đã chuẩn hóa.

const CHANNELS = [
  ["shopee", "Shopee"],
  ["tiktok", "TikTok Shop"],
  ["lazada", "Lazada"],
  ["tiki", "Tiki"],
  ["momo", "QR MoMo (ngoài sàn)"],
  ["khac", "Kênh khác"],
] as const;
const KINDS = [
  { key: "don_hang", title: "Đơn hàng", text: "Danh sách đơn: mã đơn, ngày đặt, trạng thái, sản phẩm, số lượng, tiền hàng. Dùng cho doanh thu, sản phẩm, tồn kho.", where: "Mục Đơn hàng → Xuất file / Tải xuống" },
  { key: "quyet_toan", title: "Quyết toán / doanh thu", text: "Tiền sàn trả cho từng đơn: tiền hàng, hoa hồng, phí, thực nhận. Dùng cho phí sàn và đối soát.", where: "Mục Tài chính / Doanh thu / Số dư → Xuất báo cáo" },
  { key: "san_pham", title: "Sản phẩm & tồn kho", text: "SKU, tên, giá vốn, giá bán, tồn kho. Dùng cho lãi gộp và dự báo nhập hàng.", where: "Mục Sản phẩm → Xuất, hoặc file Excel bạn đang quản lý kho" },
] as const;
export type KindKey = (typeof KINDS)[number]["key"];
const SAMPLE: Record<KindKey, string[][]> = {
  don_hang: [
    ["Mã đơn hàng", "Ngày đặt hàng", "Trạng thái", "SKU", "Tên sản phẩm", "Số lượng", "Đơn giá", "Thành tiền"],
    ["DH0001", "01/11/2026 09:15", "Hoàn thành", "SP-01", "Bình gốm men lam", "1", "350.000", "350.000"],
    ["DH0002", "01/11/2026 10:02", "Đã hủy", "SP-02", "Bộ chén trà 6 món", "2", "180.000", "360.000"],
  ],
  quyet_toan: [
    ["Mã đơn hàng", "Ngày thanh toán", "Tiền hàng", "Hoa hồng", "Phí thanh toán", "Phí dịch vụ", "Điều chỉnh", "Thực nhận"],
    ["DH0001", "08/11/2026", "350.000", "-28.000", "-14.000", "-10.500", "0", "297.500"],
  ],
  san_pham: [
    ["SKU", "Tên sản phẩm", "Giá vốn", "Giá bán", "Tồn kho", "Danh mục"],
    ["SP-01", "Bình gốm men lam", "190.000", "350.000", "42", "Gốm sứ"],
  ],
};
const SRC_LABEL: Record<string, string> = { ai: "AI nhận diện", luat: "Theo từ khóa", nguoi_dung: "Bạn đã chỉnh" };

type Preview = {
  kind: KindKey;
  headers: string[];
  header_row: number;
  sheet?: string;
  total_rows: number;
  mapping: Record<string, string>;
  mapping_source: string;
  notes: string;
  quality: number;
  missing_required: string[];
  sample: Record<string, string | number | null>[];
  fields: { key: string; label: string; required: boolean }[];
};
type Picked = { name: string; content: string; encoding: "text" | "base64" };

function downloadCsv(name: string, rows: string[][]) {
  const csv = `﻿${rows.map((r) => r.map((c) => (/[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(",")).join("\r\n")}`;
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

async function readPicked(f: File): Promise<Picked> {
  if (/\.(xlsx|xls)$/i.test(f.name)) {
    const url: string = await new Promise((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(String(r.result));
      r.onerror = () => rej(new Error("Không đọc được file"));
      r.readAsDataURL(f);
    });
    return { name: f.name, content: url.slice(url.indexOf(",") + 1), encoding: "base64" };
  }
  return { name: f.name, content: await f.text(), encoding: "text" };
}

/** Tiêu đề từng bước: số trong vòng tròn + chữ đậm màu chữ chính (dễ thấy hơn nhãn xám nhỏ). */
function Step({ n, children }: { n: number; children: ReactNode }) {
  return (
    <p className="mb-2.5 flex items-center gap-2 text-sm font-bold text-ink">
      <span className="grid h-6 w-6 place-items-center rounded-full bg-brand text-xs text-white" aria-hidden>
        {n}
      </span>
      {children}
    </p>
  );
}

const show = (v: string | number | null | undefined) => (v == null || v === "" ? <span className="text-ink-mute">—</span> : (typeof v === "string" && /^\d{4}-\d{2}-\d{2}T/.test(v)) ? dateTimeVi(v) : typeof v === "number" ? v.toLocaleString("vi-VN") : String(v));

export function ImportData({ onSaved, initialKind = "don_hang" }: { onSaved: () => void; initialKind?: KindKey }) {
  const hist = useApi<ImportsRes>("/nhap");
  const [channel, setChannel] = useState<string>("shopee");
  const [kind, setKind] = useState<KindKey>(initialKind);
  const [file, setFile] = useState<Picked | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<"preview" | "save" | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<{ saved: number; skipped: number } | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const runPreview = async (f: Picked, map?: Record<string, string>) => {
    setBusy("preview");
    setErr(null);
    setDone(null);
    try {
      const p = await api<Preview>("/nhap/xem-truoc", { body: { channel, kind, file: f, mapping: map } });
      setPreview(p);
      setMapping(p.mapping);
    } catch (e) {
      setErr((e as Error).message);
      setPreview(null);
    } finally {
      setBusy(null);
    }
  };
  const pick = async (list: FileList | null) => {
    const f = list?.[0];
    if (!f) return;
    if (!/\.(csv|txt|xlsx|xls)$/i.test(f.name)) return setErr("Hỗ trợ file CSV hoặc Excel (.xlsx, .xls).");
    const big = uploadTooBig(f);
    if (big) return setErr(big);
    const p = await readPicked(f);
    setFile(p);
    void runPreview(p);
  };
  const save = async () => {
    if (!file) return;
    setBusy("save");
    setErr(null);
    try {
      const r = await api<{ saved: number; skipped: number }>("/nhap/luu", { body: { channel, kind, file, mapping } });
      setDone(r);
      setPreview(null);
      setFile(null);
      hist.reload();
      onSaved();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  const remove = async (id: string) => {
    if (!confirm("Xóa dữ liệu của lần nhập này khỏi shop?")) return;
    try {
      await api(`/nhap?id=${id}`, { method: "DELETE" });
      hist.reload();
      onSaved();
    } catch (e) {
      setErr((e as Error).message);
    }
  };
  const dirty = preview && JSON.stringify(mapping) !== JSON.stringify(preview.mapping);
  const k = KINDS.find((x) => x.key === kind)!;

  return (
    <div className="space-y-5">
      <Fold id="import-main" title="Nhập dữ liệu từ các sàn" defaultOpen>
      <section className="card space-y-4 p-5">
        <div className="flex flex-wrap items-start gap-4">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-[#0b74c4] to-[#7a4fa3] text-white">
            <FileUp size={22} aria-hidden />
          </span>
          <div className="min-w-[260px] flex-1">
            <h2 className="text-lg font-bold text-ink">Nhập dữ liệu từ các sàn</h2>
            <p className="mt-1 text-sm leading-relaxed text-ink-soft">Xuất file đơn hàng / doanh thu (CSV hoặc Excel) từ trang quản lý người bán của từng sàn rồi tải lên đây.</p>
            <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[13px] font-medium text-ink">
              {["AI tự nhận cột mã đơn, ngày, tiền hàng, phí…", "Code kiểm lại trên dữ liệu thật của file", "Bạn xem trước rồi mới lưu"].map((t) => (
                <li key={t} className="flex items-center gap-1.5">
                  <Check size={14} className="shrink-0 text-trust" aria-hidden /> {t}
                </li>
              ))}
            </ul>
          </div>
        </div>
        <div>
          <Step n={1}>Sàn của file này</Step>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Chọn sàn">
            {CHANNELS.map(([key, name]) => (
              <button key={key} type="button" role="radio" aria-checked={channel === key} onClick={() => setChannel(key)} className={`chip border-2 !gap-1.5 !px-3.5 !py-1.5 text-sm transition ${channel === key ? "border-brand bg-brand-soft text-brand" : "border-line-strong/60 bg-white text-ink hover:border-brand/50"}`}>
                {channel === key ? <Check size={14} strokeWidth={3} aria-hidden /> : <span className="h-2.5 w-2.5 rounded-full" style={{ background: channelColor(key) }} aria-hidden />} {name}
              </button>
            ))}
          </div>
          {channel === "momo" && (
            <p className="mt-2.5 flex items-start gap-2 rounded-xl bg-cream px-3 py-2 text-[13px] leading-relaxed text-ink-soft">
              <Info size={14} className="mt-0.5 shrink-0 text-brand" aria-hidden /> Tiền khách trả thẳng qua mã QR MoMo của shop (bán qua Facebook, Zalo, tại chỗ). Chọn loại “Đơn hàng” và dùng file lịch sử nhận tiền / sổ bán hàng của bạn: cần mã giao dịch, thời gian, số tiền; có thêm SKU hoặc tên sản phẩm thì tính được lãi. Phần này được cộng vào doanh thu tính thuế và không có phí sàn.
            </p>
          )}
        </div>
        <div>
          <Step n={2}>Loại file</Step>
          <div className="grid gap-2.5 @2xl:grid-cols-3" role="radiogroup" aria-label="Chọn loại file">
            {KINDS.map((x) => {
              const on = kind === x.key;
              return (
                <button key={x.key} type="button" role="radio" aria-checked={on} onClick={() => { setKind(x.key); setPreview(null); setFile(null); }} className={`relative flex flex-col items-start rounded-2xl border-2 p-3.5 pr-9 text-left transition ${on ? "border-brand bg-brand-soft" : "border-line-strong/60 bg-white hover:border-brand/50"}`}>
                  <span className={`absolute right-3 top-3 grid h-5 w-5 place-items-center rounded-full border-2 ${on ? "border-brand bg-brand text-white" : "border-line-strong bg-white"}`} aria-hidden>
                    {on && <Check size={12} strokeWidth={3} />}
                  </span>
                  <b className={`text-[15px] leading-snug ${on ? "text-brand" : "text-ink"}`}>{x.title}</b>
                  <span className="mt-1 block text-[13px] leading-relaxed text-ink-soft">{x.text}</span>
                </button>
              );
            })}
          </div>
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-cream px-3 py-2 text-[13px] text-ink-soft">
            <span className="flex items-start gap-2">
              <Info size={14} className="mt-0.5 shrink-0 text-brand" aria-hidden />
              <span>
                Thường nằm ở: <b className="font-semibold text-ink">{k.where}</b> (tên mục mỗi sàn có thể khác).
              </span>
            </span>
            <button type="button" className="inline-flex items-center gap-1.5 font-semibold text-brand hover:underline" onClick={() => downloadCsv(`mau-${kind}.csv`, SAMPLE[kind])}>
              <Download size={14} aria-hidden /> Tải file mẫu
            </button>
          </div>
          <p className="mt-1 text-sm text-ink-mute">Để nhận diện cột, tên cột và vài dòng đầu của file được gửi cho Google Gemini; tên, số điện thoại, địa chỉ người mua được ẩn trước khi gửi.</p>
        </div>
        <div>
          <Step n={3}>Tải file lên</Step>
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              void pick(e.dataTransfer.files);
            }}
            className="flex flex-wrap items-center justify-center gap-4 rounded-2xl border-2 border-dashed border-line-strong bg-cream p-6 text-sm text-ink-soft transition hover:border-brand/60"
          >
            {busy === "preview" ? (
              <>
                <Loader2 size={20} className="animate-spin text-brand" aria-hidden /> Đang đọc file và nhận diện cột…
              </>
            ) : (
              <>
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white text-brand ring-1 ring-line" aria-hidden>
                  <FileSpreadsheet size={22} />
                </span>
                {file ? (
                  <b className="text-ink">{file.name}</b>
                ) : (
                  <span>
                    <b className="block text-ink">Kéo thả file vào đây</b>
                    <span className="text-[13px]">CSV hoặc Excel (.xlsx, .xls), tối đa 5MB</span>
                  </span>
                )}
                <button type="button" className="btn-primary !py-2" onClick={() => input.current?.click()}>
                  {file ? "Chọn file khác" : "Chọn file"}
                </button>
              </>
            )}
            <input ref={input} type="file" accept=".csv,.txt,.xlsx,.xls" className="sr-only" aria-label="Chọn file dữ liệu" onChange={(e) => { void pick(e.target.files); e.target.value = ""; }} />
          </div>
        </div>
        {err && (
          <p className="text-sm text-danger" role="alert">
            {err}
          </p>
        )}
        {done && (
          <p className="flex items-center gap-2 rounded-2xl bg-[#e7f8f1] p-3 text-sm text-[#047857]" role="status">
            <CheckCircle2 size={17} aria-hidden /> Đã lưu <b>{done.saved.toLocaleString("vi-VN")}</b> dòng vào shop{done.skipped ? `, bỏ qua ${done.skipped} dòng thiếu thông tin` : ""}. Xem ở tab Tổng quan, hoặc hỏi Trợ lý AI.
          </p>
        )}
      </section>
      </Fold>

      {preview && file && (
        <Fold id="import-preview" title="Kiểm tra trước khi lưu" defaultOpen>
        <section className="card space-y-4 p-5" aria-labelledby="pv">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 id="pv" className="font-bold">
              4. Kiểm tra trước khi lưu – {preview.total_rows.toLocaleString("vi-VN")} dòng
              {preview.sheet ? ` (trang "${preview.sheet}")` : ""}, tiêu đề ở dòng {preview.header_row}
            </h3>
            <span className={`chip ${preview.mapping_source === "ai" ? "bg-gradient-to-r from-[#0b74c4] to-[#7a4fa3] text-white" : "bg-cream text-ink-soft"}`}>
              {preview.mapping_source === "ai" && <Bot size={12} aria-hidden />} {SRC_LABEL[preview.mapping_source]} · {Math.round(preview.quality * 100)}% dòng hợp lệ
            </span>
          </div>
          {preview.notes && <p className="rounded-xl bg-info-soft p-3 text-sm text-info">AI lưu ý: {preview.notes}</p>}
          {preview.missing_required.length > 0 && (
            <p className="rounded-xl bg-warn-soft p-3 text-sm text-warn" role="alert">
              Chưa tìm thấy cột cho: <b>{preview.missing_required.join(", ")}</b>. Hãy chọn cột tương ứng bên dưới.
            </p>
          )}
          <div className="grid gap-2 @xl:grid-cols-2 @3xl:grid-cols-3">
            {preview.fields.map((f) => (
              <div key={f.key}>
                <label className="label" htmlFor={`map-${f.key}`}>
                  {f.label} {f.required && <span className="text-danger">*</span>}
                </label>
                <select id={`map-${f.key}`} className={`input !py-1.5 ${mapping[f.key] ? "" : "text-ink-mute"}`} value={mapping[f.key] ?? ""} onChange={(e) => setMapping({ ...mapping, [f.key]: e.target.value })}>
                  <option value="">— không có —</option>
                  {preview.headers.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
          <div className="relative overflow-x-auto rounded-xl border border-line">
            <ScrollHint />
            <table className="w-full min-w-[720px] text-left text-xs">
              <caption className="sr-only">Vài dòng đầu sau khi đọc</caption>
              <thead className="bg-cream text-ink-mute">
                <tr>
                  {preview.fields.filter((f) => preview.mapping[f.key]).map((f) => (
                    <th key={f.key} className="p-2 whitespace-nowrap">
                      {f.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {preview.sample.map((r, i) => (
                  <tr key={i} className="border-t border-line">
                    {preview.fields.filter((f) => preview.mapping[f.key]).map((f) => (
                      <td key={f.key} className="p-2 whitespace-nowrap">
                        {f.key === "status" ? ({ hoan_thanh: "Hoàn thành", huy: "Đã hủy", tra_hang: "Trả hàng", dang_xu_ly: "Đang xử lý" } as Record<string, string>)[String(r.status)] ?? show(r.status) : show(r[f.key])}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {dirty && (
              <button type="button" className="btn-ghost" disabled={busy !== null} onClick={() => void runPreview(file, mapping)}>
                <RefreshCw size={15} aria-hidden /> Xem lại với cột đã chọn
              </button>
            )}
            <button type="button" className="btn-primary" disabled={busy !== null || preview.missing_required.length > 0 || Boolean(dirty)} onClick={save}>
              {busy === "save" ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <Save size={16} aria-hidden />} Lưu vào shop
            </button>
            <p className="text-xs text-ink-mute">Nhập lại cùng file sẽ cập nhật đơn cũ, không bị nhân đôi. File gốc không được lưu.</p>
          </div>
      </section>
        </Fold>
      )}

      <FeeSettings fees={hist.data?.fees ?? []} onSaved={() => { hist.reload(); onSaved(); }} />

      <Fold id="import-history" title="Lịch sử nhập" hint={hist.data ? `${hist.data.imports.length} lần nhập file` : undefined} icon={<History size={18} aria-hidden />}>
      <section className="card p-5">
        <h3 className="mb-2 flex items-center gap-2 font-bold">
          <History size={16} aria-hidden /> Lịch sử nhập
        </h3>
        {hist.loading && !hist.data ? (
          <Spinner />
        ) : hist.error || !hist.data ? (
          <ErrorBox error={hist.error ?? new Error("Chưa tải được lịch sử")} onRetry={hist.reload} />
        ) : hist.data.imports.length ? (
          <ul className="divide-y divide-line text-sm">
            {hist.data.imports.map((h) => (
              <li key={h.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: channelColor(h.channel) }} aria-hidden />
                  <b>{h.file_name}</b>
                  <span className="text-xs text-ink-mute">
                    {KINDS.find((x) => x.key === h.kind)?.title} · {h.rows.toLocaleString("vi-VN")} dòng · {h.mapping_source === "du_lieu_mau" ? "dữ liệu mẫu" : SRC_LABEL[h.mapping_source] ?? h.mapping_source} · {dateTimeVi(h.created_at)}
                  </span>
                </span>
                {h.kind !== "san_pham" && (
                  <button type="button" className="btn-ghost !p-2" aria-label={`Xóa lần nhập ${h.file_name}`} onClick={() => void remove(h.id)}>
                    <Trash2 size={14} />
                  </button>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-ink-soft">Chưa nhập file nào.</p>
        )}
      </section>
      </Fold>
    </div>
  );
}

function FeeSettings({ fees, onSaved }: { fees: FeeRow[]; onSaved: () => void }) {
  const [ch, setCh] = useState("shopee");
  const cur = fees.find((f) => f.channel === ch);
  const toPct = (x: number | null | undefined) => (x == null ? "" : String(Math.round(x * 1000) / 10));
  const [form, setForm] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<string | null>(null);
  const val = (k: string, fallback: string) => form[`${ch}.${k}`] ?? fallback;
  const set = (k: string, v: string) => setForm({ ...form, [`${ch}.${k}`]: v.replace(/[^\d.,]/g, "") });
  const num = (s: string) => (s.trim() === "" ? null : Number(s.replace(",", ".")));
  const save = async () => {
    setMsg(null);
    try {
      await api("/bieu-phi", {
        method: "PUT",
        body: {
          channel: ch,
          commission_pct: num(val("c", toPct(cur?.commission_pct))),
          payment_pct: num(val("p", toPct(cur?.payment_pct))),
          payment_fixed_vnd: num(val("pf", cur?.payment_fixed_vnd?.toString() ?? "")),
          service_pct: num(val("s", toPct(cur?.service_pct))),
          service_cap_vnd: num(val("sc", cur?.service_cap_vnd?.toString() ?? "")),
          seller_pays_shipping: false,
        },
      });
      setMsg("Đã lưu biểu phí.");
      onSaved();
    } catch (e) {
      setMsg((e as Error).message);
    }
  };
  return (
    <details id="fee-settings" className="card scroll-mt-24 p-5">
      <summary className="flex cursor-pointer items-center gap-2 font-bold">
        <Percent size={16} aria-hidden /> Biểu phí từng sàn <span className="text-xs font-normal text-ink-mute">(dùng để ước tính phí khi file đơn hàng không có cột phí)</span>
      </summary>
      <div className="mt-3 flex flex-wrap gap-2">
        {CHANNELS.map(([key, name]) => (
          <button key={key} type="button" aria-pressed={ch === key} onClick={() => setCh(key)} className={`chip border ${ch === key ? "border-brand bg-brand-soft text-brand" : "border-line bg-white text-ink-soft"}`}>
            {name}
            {fees.some((f) => f.channel === key) && <CheckCircle2 size={12} aria-hidden />}
          </button>
        ))}
      </div>
      <div className="mt-3 grid gap-3 @xl:grid-cols-3 @3xl:grid-cols-5">
        {[
          ["c", "Hoa hồng (%)", toPct(cur?.commission_pct)],
          ["p", "Phí thanh toán (%)", toPct(cur?.payment_pct)],
          ["pf", "Phí thanh toán cố định (đ/đơn)", cur?.payment_fixed_vnd?.toString() ?? ""],
          ["s", "Phí dịch vụ (%)", toPct(cur?.service_pct)],
          ["sc", "Phí dịch vụ tối đa (đ/đơn)", cur?.service_cap_vnd?.toString() ?? ""],
        ].map(([k, label, fb]) => (
          <div key={k}>
            <label className="label" htmlFor={`fee-${k}`}>
              {label}
            </label>
            <input id={`fee-${k}`} className="input !py-1.5" inputMode="decimal" value={val(k, fb)} onChange={(e) => set(k, e.target.value)} placeholder="—" />
          </div>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button type="button" className="btn-primary !py-2" onClick={save}>
          <Save size={15} aria-hidden /> Lưu biểu phí {CHANNELS.find(([k]) => k === ch)?.[1]}
        </button>
        <p className="text-xs text-ink-mute">Lấy theo hợp đồng / trang biểu phí của sàn mà shop bạn đang áp dụng. VD hoa hồng 8% → nhập 8.{cur?.updated_at ? ` Cập nhật ${dateTimeVi(cur.updated_at)}.` : ""}</p>
        {msg && <span className="text-sm text-brand">{msg}</span>}
      </div>
      <p className="mt-2 text-xs text-ink-mute">Ví dụ với đơn {vnd(300000)}: hoa hồng 8% = {vnd(24000)}.</p>
    </details>
  );
}

/** Form thêm / sửa một sản phẩm bằng tay. */
export function ProductForm({ initial, onDone }: { initial?: { sku: string; name: string; cost_vnd?: number | null; price_vnd?: number | null; stock?: number | null; category?: string | null } | null; onDone: () => void }) {
  const [f, setF] = useState({ sku: initial?.sku ?? "", name: initial?.name ?? "", cost: initial?.cost_vnd?.toString() ?? "", price: initial?.price_vnd?.toString() ?? "", stock: initial?.stock?.toString() ?? "", category: initial?.category ?? "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const n = (s: string) => (s.trim() === "" ? null : Number(s.replace(/\D/g, "")));
  const save = async () => {
    setBusy(true);
    setErr(null);
    try {
      await api("/san-pham", { body: { sku: f.sku, name: f.name, category: f.category || null, cost_vnd: n(f.cost), price_vnd: n(f.price), stock: n(f.stock) } });
      onDone();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const field = (k: keyof typeof f, label: string, opts: { numeric?: boolean; disabled?: boolean; ph?: string } = {}) => (
    <div>
      <label className="label" htmlFor={`pf-${k}`}>
        {label}
      </label>
      <input id={`pf-${k}`} className="input !py-1.5" disabled={opts.disabled} inputMode={opts.numeric ? "numeric" : undefined} value={f[k]} placeholder={opts.ph} onChange={(e) => setF({ ...f, [k]: opts.numeric ? e.target.value.replace(/\D/g, "") : e.target.value })} />
    </div>
  );
  return (
    <div className="space-y-3 rounded-2xl border border-brand/20 bg-brand-soft/50 p-4">
      <div className="grid gap-3 @xl:grid-cols-2 @3xl:grid-cols-6">
        {field("sku", "SKU *", { disabled: Boolean(initial), ph: "VD: GOM-01" })}
        <div className="@3xl:col-span-2">{field("name", "Tên sản phẩm *", { ph: "VD: Bình gốm men lam" })}</div>
        {field("cost", "Giá vốn (đ)", { numeric: true })}
        {field("price", "Giá bán (đ)", { numeric: true })}
        {field("stock", "Tồn kho", { numeric: true })}
      </div>
      {err && (
        <p className="text-sm text-danger" role="alert">
          {err}
        </p>
      )}
      <div className="flex gap-2">
        <button type="button" className="btn-primary !py-2" disabled={busy} onClick={save}>
          {busy ? <Loader2 size={15} className="animate-spin" aria-hidden /> : <Save size={15} aria-hidden />} {initial ? "Lưu thay đổi" : "Thêm sản phẩm"}
        </button>
        <button type="button" className="btn-ghost !py-2" onClick={onDone}>
          Hủy
        </button>
      </div>
    </div>
  );
}

