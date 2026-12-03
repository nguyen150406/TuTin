"use client";

import { AlertOctagon, AlertTriangle, Bot, CheckCircle2, ClipboardCopy, Download, FileUp, Info, Loader2, Play, Scale } from "lucide-react";
import { useMemo, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { ReconRes, ReconRun } from "@/lib/ban-hang/api-types";
import { api } from "./api";
import { ChannelChip, Fold, ScrollHint, TONE, vnd, vndShort } from "./ui";

// Đối soát tiền sàn trả: so file quyết toán đã nhập với đơn hàng và biểu phí. Máy chủ tính; AI tóm tắt + soạn thư.

const SEV: Record<string, { tone: string; label: string; Icon: typeof AlertTriangle }> = {
  HIGH: { tone: "danger", label: "Cao", Icon: AlertOctagon },
  MEDIUM: { tone: "warn", label: "Trung bình", Icon: AlertTriangle },
  LOW: { tone: "info", label: "Thấp", Icon: Info },
};
const iso = (d: Date) => new Date(d.getTime() + 7 * 3600_000).toISOString().slice(0, 10);
const SRC: Record<string, string> = { khai: "theo biểu phí bạn khai", khai_mot_phan: "khai một phần, phần còn lại suy từ file", suy_tu_file: "suy từ mức phổ biến trong file" };

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

export function Reconcile({ ask, goImport }: { ask: (q: string) => void; goImport: () => void }) {
  const [from, setFrom] = useState(() => iso(new Date(Date.now() - 45 * 86_400_000)));
  const [to, setTo] = useState(() => iso(new Date(Date.now() - 9 * 86_400_000)));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [run, setRun] = useState<ReconRes | null>(null);
  const start = async () => {
    setBusy(true);
    setErr(null);
    try {
      setRun(await api<ReconRes>("/doi-soat", { body: { from, to } }));
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-5">
      <Fold id="recon-upload" title="Đối soát tiền các sàn trả" defaultOpen>
      <section className="card p-5">
        <div className="flex flex-wrap items-start gap-4">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-[#0b74c4] to-[#7a4fa3] text-white">
            <Scale size={22} aria-hidden />
          </span>
          <div className="min-w-[260px] flex-1">
            <h2 className="text-lg font-bold">Đối soát tiền các sàn trả</h2>
            <p className="mt-1 text-sm text-ink-soft">
              So <b>từng dòng quyết toán</b> với đơn hàng và <b>biểu phí</b>: đơn hoàn thành chưa được trả, phí thu dư, đơn hủy/trả vẫn bị thu phí, tiền hàng bị trừ voucher, trả trùng, thực nhận sai công thức. Chưa khai biểu phí thì lấy mức phổ biến trong chính file làm chuẩn. Các khoản lệch (mã đơn, số tiền) được gửi cho Google Gemini để tóm tắt và soạn sẵn thư khiếu nại.
            </p>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-end gap-3">
          <div>
            <label className="label" htmlFor="rc-from">
              Đơn đặt từ
            </label>
            <input id="rc-from" type="date" className="input !py-1.5" value={from} onChange={(e) => setFrom(e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="rc-to">
              đến
            </label>
            <input id="rc-to" type="date" className="input !py-1.5" value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
          <button type="button" className="btn-primary" disabled={busy} onClick={start}>
            {busy ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <Play size={16} aria-hidden />} {busy ? "Đang khớp đơn & kiểm phí…" : "Chạy đối soát"}
          </button>
          <p className="text-xs text-ink-mute">Mặc định: đơn đã quá hạn sàn trả tiền (đặt từ 45 đến 9 ngày trước).</p>
        </div>
        {err && (
          <p className="mt-3 text-sm text-danger" role="alert">
            {err}
          </p>
        )}
      </section>
      </Fold>
      {run && "empty" in run && (
        <section className="card p-6 text-center text-sm text-ink-soft">
          Shop chưa nhập file quyết toán nào. Vào <b>Nhập dữ liệu</b>, chọn loại <b>“Quyết toán / doanh thu”</b> và tải file tiền sàn trả của từng sàn.
          <div className="mt-3">
            <button type="button" className="btn-outline" onClick={goImport}>
              <FileUp size={15} aria-hidden /> Nhập file quyết toán
            </button>
          </div>
        </section>
      )}
      {run && !("empty" in run) && <Result run={run} ask={ask} />}
    </div>
  );
}

function Result({ run, ask }: { run: ReconRun; ask: (q: string) => void }) {
  const [ch, setCh] = useState("");
  const [type, setType] = useState("");
  const [open, setOpen] = useState<number | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const types = useMemo(() => [...new Set(run.issues.map((i) => i.type as string))], [run]);
  const rows = run.issues.filter((i) => (!ch || i.channel === ch) && (!type || i.type === type));
  const titleOf = (t: string) => run.issues.find((i) => i.type === t)?.title ?? t;
  const copy = async (k: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(k);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      /* chặn clipboard */
    }
  };
  const exportCsv = () => {
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    download(`doi-soat-${run.period.label.replace(/\//g, "-")}.csv`, `﻿${[["Sàn", "Loại", "Mức độ", "Mã đơn", "Dòng trong file", "Số tiền (đ)", "Giải thích"], ...run.issues.map((i) => [i.channel_name, i.title, i.severity, i.order_code, i.line_no, i.amount_vnd, i.explanation])].map((r) => r.map(esc).join(",")).join("\r\n")}`);
  };
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 @3xl:grid-cols-4">
        {[
          ["Kỳ (ngày đặt đơn)", run.period.label, ""],
          ["Dòng quyết toán đã xét", run.total.payout_lines.toLocaleString("vi-VN"), ""],
          ["Các sàn còn nợ shop", vnd(run.total.owed_vnd), "text-danger"],
          ["Khoản lệch", `${run.total.issue_count}${run.total.overpaid_vnd ? ` · trả dư ${vndShort(run.total.overpaid_vnd)}` : ""}`, ""],
        ].map(([l, v, c]) => (
          <div key={l} className="card p-4">
            <p className="text-xs text-ink-mute">{l}</p>
            <p className={`mt-1 text-lg font-extrabold tabular-nums ${c}`}>{v}</p>
          </div>
        ))}
      </div>
      {run.ai?.summary && (
        <Fold id="recon-summary" title="Tóm tắt đối soát" defaultOpen>
        <section className="card p-5">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 font-bold">
              <Bot size={17} aria-hidden /> Tóm tắt {run.ai.mode === "ai" ? "của AI" : "(chế độ tự động)"}
            </h3>
            <button type="button" className="btn-ghost !py-1.5 text-xs" onClick={() => ask("Sàn nào đang trả thiếu tiền cho shop, vì sao, và tôi nên làm gì trước?")}>
              <Bot size={13} aria-hidden /> Hỏi tiếp Trợ lý AI
            </button>
          </div>
          <div className="prose-chat prose-seller text-sm leading-relaxed">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{run.ai.summary}</ReactMarkdown>
          </div>
        </section>
        </Fold>
      )}
      <Fold id="recon-channels" title="Theo từng sàn" defaultOpen>
      <section className="relative card overflow-x-auto">
        <h3 className="p-5 pb-2 font-bold">Theo từng sàn</h3>
        <ScrollHint pad="px-5" />
        <table className="w-full min-w-[820px] text-left text-sm">
          <caption className="sr-only">Kết quả theo sàn</caption>
          <thead className="bg-cream text-xs text-ink-mute">
            <tr>
              {["Sàn", "Đơn tới hạn", "Dòng quyết toán", "Dự kiến nhận", "Sàn ghi", "Khoản lệch", "Cần đòi"].map((h, i) => (
                <th key={h} scope="col" className={`p-3 ${i ? "text-right" : ""}`}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {run.channels.map((c) => (
              <tr key={c.channel} className="border-t border-line align-top">
                <td className="p-3">
                  <ChannelChip channel={c.channel} name={c.name} />
                  <span className="mt-1 block text-xs text-ink-mute">
                    {c.schedule_note} <i>({SRC[c.schedule_source]})</i>
                  </span>
                </td>
                <td className="p-3 text-right tabular-nums">{c.completed_due}</td>
                <td className="p-3 text-right tabular-nums">{c.payout_lines}</td>
                <td className="p-3 text-right tabular-nums">{vnd(c.expected_net_vnd)}</td>
                <td className="p-3 text-right tabular-nums">{vnd(c.actual_net_vnd)}</td>
                <td className="p-3 text-right tabular-nums">{c.issue_count}</td>
                <td className="p-3 text-right font-bold text-danger tabular-nums">{vnd(c.owed_vnd)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      </Fold>
      <Fold id="recon-diffs" title="Khoản lệch" defaultOpen>
      <section className="card overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 p-5 pb-3">
          <h3 className="mr-auto font-bold">Khoản lệch ({rows.length})</h3>
          <select className="input !w-auto !py-1.5 text-xs" aria-label="Lọc sàn" value={ch} onChange={(e) => setCh(e.target.value)}>
            <option value="">Tất cả sàn</option>
            {run.channels.map((c) => (
              <option key={c.channel} value={c.channel}>
                {c.name}
              </option>
            ))}
          </select>
          <select className="input !w-auto !py-1.5 text-xs" aria-label="Lọc loại" value={type} onChange={(e) => setType(e.target.value)}>
            <option value="">Tất cả loại</option>
            {types.map((t) => (
              <option key={t} value={t}>
                {titleOf(t)}
              </option>
            ))}
          </select>
          <button type="button" className="btn-ghost !py-1.5 text-xs" onClick={exportCsv}>
            <Download size={13} aria-hidden /> Xuất CSV
          </button>
        </div>
        <div className="relative overflow-x-auto">
          <ScrollHint />
          <table className="w-full min-w-[760px] text-left text-sm">
            <caption className="sr-only">Danh sách khoản lệch</caption>
            <thead className="bg-cream text-xs text-ink-mute">
              <tr>
                <th className="p-3">Mức độ</th>
                <th className="p-3">Loại</th>
                <th className="p-3">Mã đơn</th>
                <th className="p-3">Sàn</th>
                <th className="p-3 text-right">Số tiền</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((i, k: number) => {
                const m = SEV[i.severity];
                return [
                  <tr key={k} className="cursor-pointer border-t border-line hover:bg-cream" onClick={() => setOpen(open === k ? null : k)} aria-expanded={open === k}>
                    <td className="p-3">
                      <span className={`chip border ${TONE[m.tone]}`}>
                        <m.Icon size={12} aria-hidden /> {m.label}
                      </span>
                    </td>
                    <td className="p-3 font-semibold">{i.title}</td>
                    <td className="p-3 font-mono text-xs">{i.order_code}</td>
                    <td className="p-3 text-xs text-ink-soft">
                      {i.channel_name}
                      {i.line_no ? ` · dòng ${i.line_no}` : ""}
                    </td>
                    <td className={`p-3 text-right font-bold tabular-nums ${i.amount_vnd > 0 ? "text-danger" : i.amount_vnd < 0 ? "text-warn" : "text-ink-mute"}`}>{i.amount_vnd > 0 ? `+${vnd(i.amount_vnd)}` : i.amount_vnd < 0 ? `−${vnd(-i.amount_vnd)}` : "kiểm tra"}</td>
                  </tr>,
                  open === k && (
                    <tr key={`${k}x`} className="bg-cream/60">
                      <td colSpan={5} className="px-4 pb-3 text-sm text-ink-soft">
                        {i.explanation}
                      </td>
                    </tr>
                  ),
                ];
              })}
              {!rows.length && (
                <tr>
                  <td colSpan={5} className="p-8 text-center text-ink-soft">
                    <CheckCircle2 size={18} className="mr-1 inline text-[#047857]" aria-hidden /> Không có khoản lệch.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="border-t border-line px-5 py-2 text-xs text-ink-mute">+ = sàn còn nợ shop · − = sàn trả dư (có thể bị thu hồi) · bấm một dòng để xem giải thích.</p>
      </section>
      </Fold>
      {run.ai.disputes.length > 0 && (
        <Fold id="recon-letters" title="Thư khiếu nại soạn sẵn" defaultOpen>
        <section className="card space-y-4 p-5">
          <h3 className="font-bold">Thư khiếu nại soạn sẵn {run.ai.mode === "ai" ? "(AI)" : "(mẫu)"}</h3>
          {run.ai.disputes.map((x) => (
            <div key={x.channel} className="rounded-xl border border-line p-3">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <b className="text-sm">{x.subject}</b>
                <button type="button" className="btn-ghost !py-1.5 text-xs" onClick={() => void copy(x.channel, `${x.subject}\n\n${x.body}`)}>
                  <ClipboardCopy size={13} aria-hidden /> {copied === x.channel ? "Đã sao chép" : "Sao chép"}
                </button>
              </div>
              <pre className="max-h-64 overflow-y-auto rounded-lg bg-cream p-3 font-sans text-xs whitespace-pre-wrap text-ink-soft">{x.body}</pre>
            </div>
          ))}
          <p className="text-xs text-ink-mute">TuTin không tự gửi thư cho sàn – bạn kiểm tra rồi gửi qua kênh hỗ trợ người bán của sàn.</p>
        </section>
        </Fold>
      )}
    </div>
  );
}
