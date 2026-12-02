import { useMemo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { AlertOctagon, AlertTriangle, Bot, CheckCircle2, ClipboardCopy, Download, FileSpreadsheet, FileUp, History, Info, Loader2, Play, Scale, Sparkles, Trash2 } from 'lucide-react';
import { api, tokens } from '../lib/api';
import { useAsync } from '../lib/useAsync';
import { dateTimeVi, vnd } from '../lib/format';
import { ErrorBox, Spinner, TONE } from '../components/ui';
import { vndShort } from '../components/SellerCharts';

const BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) || '/api/v1';
const CH_OPTS: [string, string][] = [['AUTO', 'Tự nhận diện'], ['TRUSTMART', 'TrustMart'], ['SHOPGO', 'ShopGo'], ['MUANHANH', 'MuaNhanh']];
const SEV: Record<string, { tone: string; label: string; Icon: typeof AlertTriangle }> = { HIGH: { tone: 'danger', label: 'Cao', Icon: AlertOctagon }, MEDIUM: { tone: 'warn', label: 'Trung bình', Icon: AlertTriangle }, LOW: { tone: 'info', label: 'Thấp', Icon: Info } };
const isoDate = (d: string | Date) => new Date(d).toLocaleDateString('sv-SE');
interface UpFile { name: string; content: string; channel: string; bankReceivedVnd: string }

async function fetchSample(key: string) {
  const r = await fetch(`${BASE}/seller/reconciliation/samples/${key}`, { headers: { Authorization: `Bearer ${tokens.access}` } });
  if (!r.ok) throw new Error('Không tải được file mẫu.');
  return r.text();
}
function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a'); a.href = url; a.download = name; a.click(); URL.revokeObjectURL(url);
}
const guessChannel = (n: string) => (/shopgo/i.test(n) ? 'SHOPGO' : /muanhanh|mua_nhanh/i.test(n) ? 'MUANHANH' : /trustmart/i.test(n) ? 'TRUSTMART' : 'AUTO');

export default function Reconciliation({ ask }: { ask: (q: string) => void }) {
  const page = useAsync(() => api('/seller/reconciliation'), []);
  const [files, setFiles] = useState<UpFile[]>([]); const [period, setPeriod] = useState<{ from: string; to: string } | null>(null);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null); const [run, setRun] = useState<any>(null);
  const input = useRef<HTMLInputElement>(null);
  if (page.loading && !page.data) return <Spinner />;
  if (page.error) return <ErrorBox error={page.error} onRetry={page.reload} />;
  const d = page.data;
  const per = period || { from: isoDate(d.defaultPeriod.from), to: isoDate(d.defaultPeriod.to) };
  const shown = run || d.latest;
  const add = async (list: FileList | File[] | null) => {
    if (!list) return; setErr(null);
    const out: UpFile[] = [];
    for (const f of Array.from(list)) {
      if (!/\.(csv|txt)$/i.test(f.name)) { setErr(`"${f.name}": hiện hỗ trợ file CSV (Excel → Lưu thành CSV UTF-8).`); continue; }
      if (f.size > 3_000_000) { setErr(`"${f.name}" lớn hơn 3MB.`); continue; }
      out.push({ name: f.name, content: await f.text(), channel: guessChannel(f.name), bankReceivedVnd: '' });
    }
    setFiles((x) => [...x, ...out].slice(0, 6));
  };
  const loadSamples = async () => {
    setErr(null);
    try { const keys = ['TRUSTMART', 'SHOPGO', 'MUANHANH']; const texts = await Promise.all(keys.map(fetchSample)); setFiles(keys.map((k, i) => ({ name: d.samples.find((s: any) => s.key === k).file, content: texts[i], channel: 'AUTO', bankReceivedVnd: '' }))); } catch (e: any) { setErr(e.message); }
  };
  const start = async () => {
    setBusy(true); setErr(null);
    try { setRun(await api('/seller/reconciliation/run', { method: 'POST', body: { files: files.map((f) => ({ name: f.name, content: f.content, channel: f.channel, bankReceivedVnd: f.bankReceivedVnd ? Number(f.bankReceivedVnd) : null })), from: per.from, to: per.to } })); page.reload(); }
    catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  const openRun = async (id: string) => { try { setRun(await api(`/seller/reconciliation/runs/${id}`)); } catch (e: any) { setErr(e.message); } };
  return (
    <div className="space-y-5">
      <section className="card p-5">
        <div className="flex flex-wrap items-start gap-4">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-[#0b74c4] to-[#7a4fa3] text-white"><Scale size={22} aria-hidden /></span>
          <div className="min-w-[260px] flex-1"><h2 className="text-lg font-bold">Đối soát tài chính nhiều sàn</h2>
            <p className="mt-1 text-sm text-ink-soft">Tải file quyết toán (payout) của từng sàn. Hệ thống khớp <b>từng đơn</b> với sổ đơn của shop và <b>biểu phí trong hợp đồng</b>, đánh dấu khoản lệch (đơn chưa được trả, phí thu dư, đơn hủy vẫn bị thu phí, trùng dòng…) và tính số tiền sàn còn nợ. AI đọc file có định dạng lạ, giải thích bằng tiếng Việt và soạn sẵn thư khiếu nại.</p>
            <ol className="mt-3 grid gap-2 text-xs text-ink-soft sm:grid-cols-3">{['Tải file CSV của các sàn (hoặc dùng file mẫu)', 'Bấm Chạy đối soát — máy chủ tính, không đoán', 'Xem khoản lệch, gửi thư khiếu nại / hỏi AI'].map((t, i) => <li key={t} className="flex gap-2 rounded-xl bg-cream p-2.5"><b className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-brand text-[11px] text-white">{i + 1}</b>{t}</li>)}</ol></div>
        </div>
        <details className="mt-4 text-xs"><summary className="cursor-pointer font-semibold text-ink-soft">Biểu phí hợp đồng đang dùng để đối chiếu</summary>
          <ul className="mt-2 space-y-1">{d.channels.map((c: any) => <li key={c.key}><b>{c.name}</b> — {c.feeNote} Thanh toán sau {c.payoutLagDays} ngày.</li>)}</ul>
          <p className="mt-1 text-ink-mute">ShopGo và MuaNhanh là sàn hư cấu dùng để minh họa các định dạng file khác nhau; dữ liệu là mô phỏng.</p></details>
      </section>

      <section className="card space-y-4 p-5" aria-labelledby="up">
        <div className="flex flex-wrap items-center justify-between gap-2"><h3 id="up" className="font-bold">1. Tải file quyết toán</h3>
          <div className="flex flex-wrap gap-2">{d.samples.map((s: any) => <button key={s.key} type="button" title={s.label} className="btn-ghost !px-3 !py-1.5 text-xs" onClick={async () => { try { download(s.file, await fetchSample(s.key)); } catch (e: any) { setErr(e.message); } }}><Download size={13} aria-hidden /> {s.file}</button>)}</div></div>
        <div onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); void add(e.dataTransfer.files); }} className="flex flex-wrap items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-line bg-cream p-6 text-sm text-ink-soft">
          <FileUp size={22} className="text-ink-mute" aria-hidden /> Kéo thả file CSV vào đây, hoặc
          <button type="button" className="btn-ghost !py-1.5" onClick={() => input.current?.click()}>Chọn file</button>
          <span className="text-ink-mute">hoặc</span>
          <button type="button" className="btn-outline !py-1.5" onClick={loadSamples}><Sparkles size={14} aria-hidden /> Dùng thử 3 file mẫu</button>
          <input ref={input} type="file" accept=".csv,.txt,text/csv" multiple className="sr-only" aria-label="Chọn file quyết toán" onChange={(e) => { void add(e.target.files); e.target.value = ''; }} />
        </div>
        {files.length > 0 && <div className="overflow-x-auto"><table className="w-full min-w-[620px] text-left text-sm"><caption className="sr-only">File sẽ đối soát</caption>
          <thead className="text-xs text-ink-mute"><tr><th scope="col" className="p-2">File</th><th scope="col" className="p-2">Sàn</th><th scope="col" className="p-2">Tiền thực về tài khoản (tùy chọn)</th><th scope="col" className="p-2" /></tr></thead>
          <tbody>{files.map((f, i) => <tr key={i} className="border-t border-line"><td className="p-2"><span className="flex items-center gap-2"><FileSpreadsheet size={16} className="text-brand" aria-hidden /><b>{f.name}</b><span className="text-xs text-ink-mute">{Math.max(0, f.content.trim().split(/\r?\n/).length - 1)} dòng</span></span></td>
            <td className="p-2"><select className="input !w-auto !py-1.5" aria-label={`Sàn của ${f.name}`} value={f.channel} onChange={(e) => setFiles(files.map((x, j) => (j === i ? { ...x, channel: e.target.value } : x)))}>{CH_OPTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></td>
            <td className="p-2"><input className="input !w-44 !py-1.5" inputMode="numeric" aria-label={`Tiền về tài khoản cho ${f.name}`} placeholder="VD: 52000000" value={f.bankReceivedVnd} onChange={(e) => setFiles(files.map((x, j) => (j === i ? { ...x, bankReceivedVnd: e.target.value.replace(/\D/g, '') } : x)))} /></td>
            <td className="p-2 text-right"><button type="button" className="btn-ghost !p-2" aria-label={`Bỏ ${f.name}`} onClick={() => setFiles(files.filter((_, j) => j !== i))}><Trash2 size={14} /></button></td></tr>)}</tbody></table></div>}
        <div className="flex flex-wrap items-end gap-3">
          <div><label className="label" htmlFor="rc-from">Kỳ đối soát từ</label><input id="rc-from" type="date" className="input !py-1.5" value={per.from} onChange={(e) => setPeriod({ ...per, from: e.target.value })} /></div>
          <div><label className="label" htmlFor="rc-to">đến</label><input id="rc-to" type="date" className="input !py-1.5" value={per.to} onChange={(e) => setPeriod({ ...per, to: e.target.value })} /></div>
          <button type="button" className="btn-primary" disabled={!files.length || busy} onClick={start}>{busy ? <><Loader2 size={16} className="animate-spin" aria-hidden /> Đang khớp đơn & kiểm tra phí…</> : <><Play size={16} aria-hidden /> Chạy đối soát</>}</button>
          <p className="text-xs text-ink-mute">Kỳ mặc định: các đơn đã quá hạn thanh toán (kết thúc 7 ngày trước).</p>
        </div>
        {err && <p className="text-sm text-danger" role="alert">{err}</p>}
      </section>

      {shown ? <RunResult run={shown} ask={ask} /> : <p className="card p-6 text-center text-sm text-ink-soft">Chưa có lần đối soát nào. Bấm <b>Dùng thử 3 file mẫu</b> rồi <b>Chạy đối soát</b> để xem kết quả.</p>}

      {d.history.length > 0 && <section className="card p-5"><h3 className="mb-2 flex items-center gap-2 font-bold"><History size={16} aria-hidden /> Lịch sử đối soát</h3>
        <ul className="divide-y divide-line text-sm">{d.history.map((h: any) => <li key={h.id}><button type="button" className={`flex w-full flex-wrap items-center justify-between gap-2 py-2 text-left hover:text-brand ${shown?.id === h.id ? 'font-semibold text-brand' : ''}`} onClick={() => openRun(h.id)}><span>{dateTimeVi(h.createdAt)} · {h.files.join(', ')}</span><span>{h.issueCount} khoản lệch · cần đòi {vnd(h.owedVnd)}</span></button></li>)}</ul></section>}
    </div>
  );
}

function RunResult({ run, ask }: { run: any; ask: (q: string) => void }) {
  const [ch, setCh] = useState(''); const [type, setType] = useState(''); const [open, setOpen] = useState<number | null>(null); const [copied, setCopied] = useState<string | null>(null);
  const s = run.summary;
  const types = useMemo(() => [...new Set(run.issues.map((i: any) => i.type))] as string[], [run]);
  const rows = run.issues.filter((i: any) => (!ch || i.channel === ch) && (!type || i.type === type));
  const titleOf = (t: string) => run.issues.find((i: any) => i.type === t)?.title || t;
  const copy = async (k: string, text: string) => { try { await navigator.clipboard.writeText(text); setCopied(k); setTimeout(() => setCopied(null), 1500); } catch { /* clipboard blocked */ } };
  const exportCsv = () => {
    const esc = (v: any) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    download(`doi-soat-${isoDate(run.createdAt)}.csv`, `﻿${[['Sàn', 'Loại', 'Mức độ', 'Mã đơn', 'File', 'Dòng', 'Số tiền (đ)', 'Giải thích'], ...run.issues.map((i: any) => [i.channelName, i.title, i.severity, i.orderId, i.file, i.row, i.amountVnd, i.explanation])].map((r) => r.map(esc).join(',')).join('\r\n')}`);
  };
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {[['Kỳ', s.periodLabel, ''], ['Dự kiến nhận (theo hợp đồng)', vndShort(s.expectedNetVnd), ''], ['Sàn ghi trong file', vndShort(s.actualNetVnd), ''], ['Sàn còn nợ shop', vnd(s.owedVnd), 'text-danger'], ['Khoản lệch', `${s.issueCount}${s.overpaidVnd ? ` · trả trùng ${vndShort(s.overpaidVnd)}` : ''}`, '']].map(([l, v, c]) => <div key={l} className="card p-4"><p className="text-xs text-ink-mute">{l}</p><p className={`mt-1 text-lg font-extrabold tabular-nums ${c}`}>{v}</p></div>)}
      </div>

      {run.ai?.summary && <section className="card p-5"><div className="mb-2 flex flex-wrap items-center justify-between gap-2"><h3 className="flex items-center gap-2 font-bold"><Bot size={17} aria-hidden /> Tóm tắt {run.ai.mode === 'ai' ? 'của AI' : '(chế độ tự động)'}</h3>
        <button type="button" className="btn-ghost !py-1.5 text-xs" onClick={() => ask('Tóm tắt kết quả đối soát gần nhất: sàn nào trả thiếu bao nhiêu, vì sao, và tôi nên làm gì trước?')}><Bot size={13} aria-hidden /> Hỏi tiếp Trợ lý AI</button></div>
        <div className="prose-chat prose-seller text-sm leading-relaxed"><ReactMarkdown remarkPlugins={[remarkGfm]}>{run.ai.summary}</ReactMarkdown></div></section>}

      <section className="card overflow-x-auto"><h3 className="p-5 pb-2 font-bold">Theo từng sàn</h3>
        <table className="w-full min-w-[760px] text-left text-sm"><caption className="sr-only">Kết quả theo sàn</caption>
          <thead className="bg-cream text-xs text-ink-mute"><tr><th scope="col" className="p-3">Sàn</th><th scope="col" className="p-3 text-right">Đơn trong sổ</th><th scope="col" className="p-3 text-right">Dòng trong file</th><th scope="col" className="p-3 text-right">Dự kiến nhận</th><th scope="col" className="p-3 text-right">File ghi</th><th scope="col" className="p-3 text-right">Chênh lệch</th><th scope="col" className="p-3 text-right">Cần đòi</th></tr></thead>
          <tbody>{run.channels.map((c: any) => <tr key={c.channel} className="border-t border-line"><td className="p-3"><b>{c.channelName}</b><span className="block text-xs text-ink-mute">{c.feeNote}</span></td><td className="p-3 text-right tabular-nums">{c.completedOrders}/{c.ledgerOrders}</td><td className="p-3 text-right tabular-nums">{c.fileLines}</td><td className="p-3 text-right tabular-nums">{vnd(c.expectedNetVnd)}</td><td className="p-3 text-right tabular-nums">{vnd(c.actualNetVnd)}</td><td className={`p-3 text-right tabular-nums ${c.differenceVnd > 0 ? 'text-danger' : ''}`}>{vnd(c.differenceVnd)}</td><td className="p-3 text-right font-bold tabular-nums text-danger">{vnd(c.owedVnd)}</td></tr>)}</tbody></table>
        <div className="space-y-1 border-t border-line p-4 text-xs text-ink-soft">{run.files.map((f: any) => <p key={f.name} className="flex flex-wrap items-center gap-2"><FileSpreadsheet size={13} aria-hidden /><b>{f.name}</b> → {f.channel || '?'} · {f.rows} dòng · đọc cột bằng <span className={`chip !py-0 ${f.mappingSource === 'ai' ? 'bg-gradient-to-r from-[#0b74c4] to-[#7a4fa3] text-white' : 'bg-cream'}`}>{f.mappingSource === 'ai' ? 'AI nhận diện' : f.mappingSource?.startsWith('template') ? 'mẫu đã biết' : f.mappingSource || '—'}</span>{f.quality != null && <span>· {Math.round(f.quality * 100)}% dòng khớp công thức</span>}{f.warning && <span className="text-warn">· {f.warning}</span>}{f.error && <span className="text-danger">· {f.error}</span>}</p>)}</div>
      </section>

      <section className="card overflow-hidden" aria-labelledby="iss">
        <div className="flex flex-wrap items-center gap-2 p-5 pb-3"><h3 id="iss" className="mr-auto font-bold">Khoản lệch ({rows.length})</h3>
          <select className="input !w-auto !py-1.5 text-xs" aria-label="Lọc sàn" value={ch} onChange={(e) => setCh(e.target.value)}><option value="">Tất cả sàn</option>{run.channels.map((c: any) => <option key={c.channel} value={c.channel}>{c.channelName}</option>)}</select>
          <select className="input !w-auto !py-1.5 text-xs" aria-label="Lọc loại lỗi" value={type} onChange={(e) => setType(e.target.value)}><option value="">Tất cả loại</option>{types.map((t) => <option key={t} value={t}>{titleOf(t)}</option>)}</select>
          <button type="button" className="btn-ghost !py-1.5 text-xs" onClick={exportCsv}><Download size={13} aria-hidden /> Xuất CSV</button></div>
        <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm"><caption className="sr-only">Danh sách khoản lệch</caption>
          <thead className="bg-cream text-xs text-ink-mute"><tr><th scope="col" className="p-3">Mức độ</th><th scope="col" className="p-3">Loại</th><th scope="col" className="p-3">Mã đơn</th><th scope="col" className="p-3">Sàn / vị trí</th><th scope="col" className="p-3 text-right">Số tiền</th></tr></thead>
          <tbody>{rows.map((i: any, k: number) => { const m = SEV[i.severity]; return [
            <tr key={k} className="cursor-pointer border-t border-line hover:bg-cream" onClick={() => setOpen(open === k ? null : k)} aria-expanded={open === k}>
              <td className="p-3"><span className={`chip border ${TONE[m.tone]}`}><m.Icon size={12} aria-hidden /> {m.label}</span></td><td className="p-3 font-semibold">{i.title}</td><td className="p-3 font-mono text-xs">{i.orderId || '—'}</td>
              <td className="p-3 text-xs text-ink-soft">{i.channelName}{i.row ? ` · ${i.file} dòng ${i.row}` : ''}</td>
              <td className={`p-3 text-right font-bold tabular-nums ${i.amountVnd > 0 ? 'text-danger' : i.amountVnd < 0 ? 'text-warn' : 'text-ink-mute'}`}>{i.amountVnd > 0 ? `+${vnd(i.amountVnd)}` : i.amountVnd < 0 ? `−${vnd(-i.amountVnd)}` : 'kiểm tra'}</td></tr>,
            open === k && <tr key={`${k}x`} className="bg-cream/60"><td colSpan={5} className="px-4 pb-3 text-sm text-ink-soft">{i.explanation}{i.expected && i.actual && <span className="mt-1 block text-xs text-ink-mute">Theo hợp đồng: {Object.entries(i.expected).map(([a, b]) => `${a} ${vnd(b as number)}`).join(', ')} · Sàn ghi: {Object.entries(i.actual).map(([a, b]) => `${a} ${vnd(b as number)}`).join(', ')}</span>}</td></tr>]; })}
            {!rows.length && <tr><td colSpan={5} className="p-8 text-center text-ink-soft"><CheckCircle2 size={18} className="mr-1 inline text-[#047857]" aria-hidden />Không có khoản lệch.</td></tr>}</tbody></table></div>
        <p className="border-t border-line px-5 py-2 text-xs text-ink-mute">+ = sàn còn nợ shop · − = sàn trả dư (có thể bị thu hồi) · bấm một dòng để xem giải thích.</p>
      </section>

      {run.ai?.disputes?.length > 0 && <section className="card space-y-4 p-5"><h3 className="font-bold">Thư khiếu nại soạn sẵn {run.ai.mode === 'ai' ? '(AI)' : '(mẫu)'}</h3>
        {run.ai.disputes.map((x: any) => <div key={x.channel} className="rounded-xl border border-line p-3"><div className="mb-2 flex flex-wrap items-center justify-between gap-2"><b className="text-sm">{x.subject}</b><button type="button" className="btn-ghost !py-1.5 text-xs" onClick={() => copy(x.channel, `${x.subject}\n\n${x.body}`)}><ClipboardCopy size={13} aria-hidden /> {copied === x.channel ? 'Đã sao chép' : 'Sao chép'}</button></div>
          <pre className="max-h-64 overflow-y-auto whitespace-pre-wrap rounded-lg bg-cream p-3 font-sans text-xs text-ink-soft">{x.body}</pre></div>)}
        <p className="text-xs text-ink-mute">Hệ thống không tự gửi thư cho sàn — bạn kiểm tra rồi gửi qua kênh hỗ trợ người bán của sàn.</p></section>}
    </div>
  );
}
