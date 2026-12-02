// Admin → "An toàn sàn": the Trust & Safety agent's self-check results, its report, the case queue and admin actions.
import { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Bot, CheckCircle2, ChevronDown, ChevronRight, Loader2, Play, Send, ShieldAlert, XCircle } from 'lucide-react';
import { api } from '../lib/api';
import { useAsync } from '../lib/useAsync';
import { dateTimeVi, vnd } from '../lib/format';
import { DemoBadge, ErrorBox, Spinner, TONE } from '../components/ui';

const SEV: Record<string, { label: string; tone: string }> = { CRITICAL: { label: 'Nghiêm trọng', tone: 'crit' }, HIGH: { label: 'Cao', tone: 'danger' }, MEDIUM: { label: 'Trung bình', tone: 'warn' } };
const STATUS: Record<string, { label: string; tone: string }> = { NEW: { label: 'Mới', tone: 'danger' }, REVIEWING: { label: 'Đang xem', tone: 'warn' }, ACTIONED: { label: 'Đã xử lý', tone: 'trust' }, DISMISSED: { label: 'Báo nhầm', tone: 'ink' } };
const EV_TYPE: Record<string, string> = { order: 'Đơn', review: 'Đánh giá', listing: 'Niêm yết', return: 'Trả hàng', ticket: 'Tin nhắn', event: 'Báo cáo', seller: 'Gian hàng' };
const short = (n: number) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)} tỷ` : n >= 1e6 ? `${(n / 1e6).toFixed(1)}tr` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : `${n}đ`);
const pctTxt = (x?: number | null) => (x == null ? '—' : `${Math.round(x * 100)}%`);
const Chip = ({ tone, children }: { tone: string; children: React.ReactNode }) => <span className={`chip border ${TONE[tone]}`}>{children}</span>;

function Impact({ i }: { i: any }) {
  const parts = [i?.refundExposureVnd > 0 && `Rủi ro hoàn ${short(i.refundExposureVnd)}`, i?.revenueLossVnd > 0 && `Mất phí ~${short(i.revenueLossVnd)}`, i?.fakeGmvVnd > 0 && `Doanh số ảo ${short(i.fakeGmvVnd)}`].filter(Boolean);
  return <span className="text-xs">{parts.length ? parts.join(' · ') : 'Uy tín'}</span>;
}

function CaseDetail({ code, actions, onChanged }: { code: string; actions: Record<string, any>; onChanged: () => void }) {
  const d = useAsync(() => api(`/admin/trust/cases/${code}`), [code]);
  const [pending, setPending] = useState<string | null>(null); const [note, setNote] = useState(''); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  if (d.loading) return <div className="p-4"><Spinner /></div>;
  if (d.error) return <ErrorBox error={d.error} onRetry={d.reload} />;
  const c = d.data;
  const applicable = Object.entries(actions).filter(([, a]) => !a.entity || a.entity === c.entityType);
  const ordered = [...c.recommendedActions, ...applicable.map(([k]) => k).filter((k) => !c.recommendedActions.includes(k))].filter((k) => actions[k] && (!actions[k].entity || actions[k].entity === c.entityType));
  const run = async () => {
    if (!pending) return; setBusy(true); setMsg(null);
    try {
      const r = await api(`/admin/trust/cases/${code}/action`, { method: 'POST', body: { action: pending, note, confirm: true } });
      const eff = Object.entries(r.effect || {}).map(([k, v]) => `${k}: ${v}`).join(', ');
      setMsg({ ok: true, t: `Đã thực hiện: ${actions[pending].label}${eff ? ` (${eff})` : ''}.` }); setPending(null); setNote(''); d.reload(); onChanged();
    } catch (e: any) { setMsg({ ok: false, t: e.message }); } finally { setBusy(false); }
  };
  return (
    <div className="space-y-4 bg-cream/60 p-4 text-sm">
      <p>{c.summary}</p>
      <div className="grid gap-4 lg:grid-cols-2">
        <div><h4 className="mb-1 font-semibold">Tín hiệu (điểm)</h4><ul className="space-y-1">{c.signals.map((s: any) => <li key={s.code} className="flex gap-2"><span className="w-8 shrink-0 text-right font-mono text-xs text-ink-mute">+{s.points}</span><span>{s.detail}</span></li>)}</ul></div>
        <div><h4 className="mb-1 font-semibold">Bằng chứng</h4><ul className="space-y-0.5">{c.evidence.map((e: any) => <li key={`${e.type}${e.ref}`} className="text-xs"><span className="text-ink-mute">{EV_TYPE[e.type] || e.type}</span> <code className="font-mono">{e.ref}</code> — {e.note}</li>)}</ul></div>
      </div>
      <p className="rounded-lg border border-line bg-white p-2"><b>Ảnh hưởng ước tính:</b> {c.impact?.note || '—'} <span className="text-ink-mute">({c.detectorMeta?.harm})</span></p>
      {c.entity?.sellers && <div className="flex flex-wrap gap-2">{c.entity.sellers.map((s: any) => <span key={s.id} className="rounded-lg border border-line bg-white px-2 py-1 text-xs"><b>{s.code}</b> {s.displayName} · {s.status}{s.payoutHold ? ' · đang giữ tiền' : ''} · {s.listings?.ACTIVE || 0} niêm yết đang bán</span>)}</div>}
      {c.entity?.user && <p className="text-xs">Người mua <b>{c.entity.user.name}</b> ({c.entity.user.email}){c.entity.user.returnsRestricted ? ' · đang bị chặn trả hàng' : ''}</p>}
      {c.relatedCases?.length > 0 && <p className="text-xs text-ink-soft">Ca liên quan cùng đối tượng: {c.relatedCases.map((x: any) => `${x.code} (${x.detector}, ${STATUS[x.status]?.label})`).join(', ')}</p>}

      <div className="space-y-2 rounded-xl border border-line bg-white p-3">
        <h4 className="font-semibold">Quyết định của quản trị viên <span className="font-normal text-ink-mute">— agent chỉ đề xuất, không tự thực hiện</span></h4>
        <div className="flex flex-wrap gap-2">{ordered.map((k) => <button key={k} onClick={() => { setPending(k); setMsg(null); }} className={`rounded-lg border px-2.5 py-1 text-xs ${pending === k ? 'border-brand bg-brand text-white' : 'border-line hover:border-brand'} ${c.recommendedActions.includes(k) ? 'font-semibold' : ''}`}>{c.recommendedActions.includes(k) ? '★ ' : ''}{actions[k].label}</button>)}</div>
        {pending && <div className="space-y-2">
          <textarea className="input h-16 text-xs" placeholder={actions[pending].needsNote ? 'Lý do báo nhầm (bắt buộc) — giúp agent tránh lặp lại' : 'Ghi chú (tùy chọn)'} value={note} onChange={(e) => setNote(e.target.value)} maxLength={600} />
          <div className="flex gap-2"><button className="btn-primary !py-1.5 text-xs" disabled={busy} onClick={run}>{busy ? 'Đang thực hiện…' : `Xác nhận: ${actions[pending].label}`}</button><button className="btn-ghost !py-1.5 text-xs" onClick={() => setPending(null)}>Hủy</button></div>
        </div>}
        {msg && <p className={`text-xs ${msg.ok ? 'text-trust' : 'text-danger'}`} role={msg.ok ? 'status' : 'alert'}>{msg.t}</p>}
      </div>
      {c.history?.length > 0 && <details><summary className="cursor-pointer text-xs text-ink-soft">Lịch sử ({c.history.length})</summary><ul className="mt-1 space-y-0.5 text-xs">{c.history.map((h: any, i: number) => <li key={i}>{dateTimeVi(h.at)} · <b>{h.actor}</b> · {h.action} — {h.note}</li>)}</ul></details>}
    </div>
  );
}

export function TrustSafety() {
  const ov = useAsync(() => api('/admin/trust/overview'), []);
  const [status, setStatus] = useState('OPEN'); const [severity, setSeverity] = useState('');
  const cases = useAsync(() => api('/admin/trust/cases', { query: { status, severity } }), [status, severity]);
  const [open, setOpen] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false); const [scanErr, setScanErr] = useState<string | null>(null);
  const [q, setQ] = useState(''); const [answer, setAnswer] = useState<any>(null); const [asking, setAsking] = useState(false);
  const reload = () => { ov.reload(); cases.reload(); };
  const scan = async () => { setScanning(true); setScanErr(null); try { await api('/admin/trust/scan', { method: 'POST', body: {} }); setOpen(null); reload(); } catch (e: any) { setScanErr(e.message); } finally { setScanning(false); } };
  const ask = async () => { if (q.trim().length < 3) return; setAsking(true); setAnswer(null); try { setAnswer(await api('/admin/trust/ask', { method: 'POST', body: { question: q } })); } catch (e: any) { setAnswer({ text: e.message, error: true }); } finally { setAsking(false); } };
  if (ov.loading) return <Spinner />;
  if (ov.error) return <ErrorBox error={ov.error} onRetry={ov.reload} />;
  const o = ov.data; const s = o.latestScan; const ev = s?.evaluation;
  const tiles: [string, string, string?][] = [
    ['Ca mới lượt này', String(s?.newCaseCodes?.length ?? 0)], ['Đang mở', String(o.open.total)], ['Nghiêm trọng', String(o.open.critical), o.open.critical ? 'text-crit' : ''],
    ['Rủi ro hoàn tiền', short(o.open.refundExposureVnd)], ['Mất phí sàn', short(o.open.revenueLossVnd)], ['Độ phủ / chính xác', ev ? `${pctTxt(ev.recall)} / ${pctTxt(ev.precision)}` : '—', 'text-trust'],
  ];
  return (
    <div className="space-y-6">
      <section className="card flex flex-wrap items-center justify-between gap-3 p-5">
        <div className="flex items-start gap-3"><ShieldAlert className="mt-0.5 text-brand" aria-hidden />
          <div><h2 className="font-semibold">Trust &amp; Safety Agent <DemoBadge className="ml-1" /></h2>
            <p className="text-sm text-ink-soft">{s ? <>Quét lần cuối {dateTimeVi(s.startedAt)} ({s.trigger === 'CRON' ? 'tự động' : 'thủ công'}, {Math.round((s.durationMs || 0) / 100) / 10}s) · {s.stats?.orders?.toLocaleString('vi-VN')} đơn, {s.stats?.sellers} gian hàng, {s.stats?.returns} yêu cầu trả hàng · báo cáo: {s.report?.mode === 'ai' ? 'AI' : 'tự động (không dùng AI)'}</> : 'Chưa có lượt quét nào.'}</p></div></div>
        <button className="btn-primary inline-flex items-center gap-2" onClick={scan} disabled={scanning || o.scanning}>{scanning ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <Play size={16} aria-hidden />} {scanning ? 'Đang quét…' : 'Quét ngay'}</button>
        {scanErr && <p className="w-full text-sm text-danger" role="alert">{scanErr}</p>}
      </section>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">{tiles.map(([l, v, cls]) => <div key={l} className="card p-3"><p className="text-xs text-ink-mute">{l}</p><p className={`font-display text-xl font-bold ${cls || ''}`}>{v}</p></div>)}</div>

      {s?.report?.text && <section className="card p-5" aria-labelledby="rep"><h2 id="rep" className="mb-2 flex items-center gap-2 font-semibold"><Bot size={18} aria-hidden /> Báo cáo của agent{s.report.mode !== 'ai' && <span className="text-xs font-normal text-ink-mute">— AI chưa khả dụng ({s.report.fallbackReason}), báo cáo soạn tự động từ cùng dữ liệu</span>}</h2>
        <div className="prose-chat prose-seller overflow-x-auto text-sm leading-relaxed"><ReactMarkdown remarkPlugins={[remarkGfm]}>{s.report.text}</ReactMarkdown></div></section>}

      <section className="card overflow-x-auto" aria-labelledby="cases">
        <div className="flex flex-wrap items-center justify-between gap-2 p-5 pb-3"><h2 id="cases" className="font-semibold">Danh sách ca</h2>
          <div className="flex gap-2"><select className="input !w-auto !py-1.5 text-sm" aria-label="Trạng thái" value={status} onChange={(e) => setStatus(e.target.value)}><option value="OPEN">Đang mở</option><option value="NEW">Mới</option><option value="REVIEWING">Đang xem</option><option value="ACTIONED">Đã xử lý</option><option value="DISMISSED">Báo nhầm</option><option value="ALL">Tất cả</option></select>
            <select className="input !w-auto !py-1.5 text-sm" aria-label="Mức độ" value={severity} onChange={(e) => setSeverity(e.target.value)}><option value="">Mọi mức</option><option value="CRITICAL">Nghiêm trọng</option><option value="HIGH">Cao</option><option value="MEDIUM">Trung bình</option></select></div></div>
        {cases.loading ? <div className="p-5"><Spinner /></div> : cases.error ? <ErrorBox error={cases.error} onRetry={cases.reload} /> : (
          <table className="w-full min-w-[860px] text-left text-sm"><thead className="bg-cream text-xs"><tr><th scope="col" className="p-3">Ca</th><th scope="col" className="p-3">Mức</th><th scope="col" className="p-3">Vấn đề</th><th scope="col" className="p-3">Đối tượng</th><th scope="col" className="p-3">Ảnh hưởng</th><th scope="col" className="p-3">Trạng thái</th></tr></thead>
            <tbody>{cases.data.items.map((c: any) => <FragmentRow key={c.code} c={c} open={open === c.code} onToggle={() => setOpen(open === c.code ? null : c.code)} actions={o.actions} onChanged={reload} />)}
              {!cases.data.items.length && <tr><td colSpan={6} className="p-6 text-center text-ink-soft">Không có ca nào ở bộ lọc này.</td></tr>}</tbody></table>)}
      </section>

      <section className="card space-y-3 p-5" aria-labelledby="ask"><h2 id="ask" className="font-semibold">Hỏi agent</h2>
        <div className="flex gap-2"><input className="input" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && ask()} placeholder='Ví dụ: "Vì sao SLR-707 bị đánh dấu nghiêm trọng?", "Ca nào làm sàn mất tiền nhiều nhất?"' maxLength={800} />
          <button className="btn-primary inline-flex items-center gap-1" onClick={ask} disabled={asking}>{asking ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <Send size={16} aria-hidden />} Hỏi</button></div>
        {answer && <div className={`prose-chat prose-seller overflow-x-auto rounded-lg border border-line p-3 text-sm ${answer.error ? 'text-danger' : ''}`}><ReactMarkdown remarkPlugins={[remarkGfm]}>{answer.text}</ReactMarkdown></div>}
      </section>

      {ev?.rows?.length > 0 && <section className="card overflow-x-auto" aria-labelledby="eval"><h2 id="eval" className="p-5 pb-1 font-semibold">Agent tự kiểm tra trên dữ liệu có đáp án</h2>
        <p className="px-5 pb-3 text-sm text-ink-soft">Bắt đúng <b>{ev.tp}</b> · bỏ sót <b>{ev.fn}</b> · báo nhầm <b>{ev.fp}</b> · đúng là vô hại <b>{ev.tn}</b>. {ev.note}</p>
        <table className="w-full min-w-[760px] text-left text-sm"><thead className="bg-cream text-xs"><tr><th scope="col" className="p-3">Đối tượng</th><th scope="col" className="p-3">Kịch bản</th><th scope="col" className="p-3">Đáp án</th><th scope="col" className="p-3">Agent phát hiện</th><th scope="col" className="p-3">Kết quả</th></tr></thead>
          <tbody>{ev.rows.map((r: any) => <tr key={r.entityCode} className="border-t border-line"><td className="p-3 font-mono text-xs">{r.entityCode}</td><td className="p-3 text-xs"><b>{r.scenario}</b><br /><span className="text-ink-soft">{r.note}</span></td><td className="p-3 text-xs">{r.label === 'FRAUD' ? `Gian lận (${r.expected.join(', ')})` : 'Vô hại'}</td><td className="p-3 text-xs">{r.detected.join(', ') || (r.handled ? 'đã xử lý trước đó' : '—')}</td>
            <td className="p-3">{['TP', 'TN'].includes(r.outcome) ? <span className="inline-flex items-center gap-1 text-trust"><CheckCircle2 size={14} aria-hidden /> {r.outcome === 'TP' ? 'Bắt đúng' : 'Không báo'}</span> : <span className="inline-flex items-center gap-1 text-danger"><XCircle size={14} aria-hidden /> {r.outcome === 'FN' ? 'Bỏ sót' : 'Báo nhầm'}</span>}</td></tr>)}</tbody></table></section>}
    </div>
  );
}

function FragmentRow({ c, open, onToggle, actions, onChanged }: { c: any; open: boolean; onToggle: () => void; actions: any; onChanged: () => void }) {
  return (<>
    <tr className={`cursor-pointer border-t border-line hover:bg-cream/50 ${c.stillDetected ? '' : 'opacity-60'}`} onClick={onToggle}>
      <td className="p-3 font-mono text-xs"><span className="inline-flex items-center gap-1">{open ? <ChevronDown size={14} aria-hidden /> : <ChevronRight size={14} aria-hidden />}<button className="underline-offset-2 hover:underline" aria-expanded={open}>{c.code}</button></span></td>
      <td className="p-3"><Chip tone={SEV[c.severity]?.tone || 'ink'}>{SEV[c.severity]?.label} · {c.score}</Chip></td>
      <td className="p-3">{c.detectorLabel}</td>
      <td className="p-3">{c.entityLabel}</td>
      <td className="p-3"><Impact i={c.impact} /></td>
      <td className="p-3"><Chip tone={STATUS[c.status]?.tone || 'ink'}>{STATUS[c.status]?.label}</Chip>{!c.stillDetected && <span className="ml-1 text-xs text-ink-mute">hết tín hiệu</span>}</td>
    </tr>
    {open && <tr><td colSpan={6} className="p-0"><CaseDetail code={c.code} actions={actions} onChanged={onChanged} /></td></tr>}
  </>);
}

export const vndFull = vnd;
