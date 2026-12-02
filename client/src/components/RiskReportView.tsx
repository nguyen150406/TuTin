import { useState } from 'react';
import { Link } from 'react-router-dom';
import { FileSearch, Flag, Info, ListChecks, ThumbsUp } from 'lucide-react';
import { RiskBadge, TONE, DemoBadge } from './ui';
import { api } from '../lib/api';
import { useApp } from '../lib/store';
import { BAND_META, dateTimeVi } from '../lib/format';

const SEV_TONE: Record<string, string> = { LOW: 'ink', MEDIUM: 'warn', HIGH: 'danger', CRITICAL: 'crit' };
const SEV_LABEL: Record<string, string> = { LOW: 'Thấp', MEDIUM: 'Trung bình', HIGH: 'Cao', CRITICAL: 'Nghiêm trọng' };

export function RiskReportView({ report }: { report: any }) {
  const { user } = useApp();
  const [fb, setFb] = useState(''); const [fbMsg, setFbMsg] = useState<string | null>(null); const [fbErr, setFbErr] = useState<string | null>(null);
  const meta = BAND_META[report.band] || BAND_META.INSUFFICIENT_EVIDENCE;
  const id = report.id || report._id;
  const send = async () => {
    setFbErr(null);
    try { const r = await api(`/ai/reports/${id}/feedback`, { method: 'POST', body: { comment: fb } }); setFbMsg(r.message); setFb(''); } catch (e: any) { setFbErr(e.message); }
  };
  return (
    <section className="space-y-5" aria-labelledby="risk-title">
      <div className={`rounded-xl border p-5 ${TONE[meta.tone]}`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><p className="text-xs font-semibold uppercase tracking-wide opacity-70">Báo cáo rủi ro · {report.targetType === 'SELLER' ? 'Người bán' : 'Niêm yết'}</p>
            <h2 id="risk-title" className="mt-1 font-display text-2xl font-bold">{report.targetLabel}</h2></div>
          <div className="text-right"><RiskBadge band={report.band} score={report.score} /><div className="mt-1"><DemoBadge /></div></div>
        </div>
        <p className="mt-3 text-sm">{meta.desc}</p>
        <p className="mt-2 flex gap-2 text-xs opacity-90"><Info size={14} className="mt-0.5 shrink-0" aria-hidden />{report.scoreNote}</p>
      </div>

      <div className="card p-5">
        <h3 className="mb-3 flex items-center gap-2 font-semibold"><FileSearch size={18} aria-hidden /> Tín hiệu & bằng chứng</h3>
        {report.signals?.length ? (
          <ul className="space-y-3">
            {report.signals.map((s: any) => (
              <li key={s.type} className="rounded-lg border border-line p-3">
                <div className="flex flex-wrap items-center gap-2"><span className={`chip border ${TONE[SEV_TONE[s.severity]]}`}>{SEV_LABEL[s.severity]}</span><b className="text-sm">{s.title}</b>{s.points > 0 && <span className="text-xs text-ink-mute">+{s.points} điểm</span>}</div>
                <p className="mt-1 text-sm text-ink-soft">{s.detail}</p>
                {s.evidence?.length > 0 && <p className="mt-2 flex flex-wrap gap-1.5 text-xs">{s.evidence.slice(0, 8).map((e: any, i: number) => <code key={i} className="rounded bg-cream px-1.5 py-0.5" title={e.note}>{e.ref}</code>)}</p>}
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-ink-soft">Không phát hiện tín hiệu đáng ngờ trong dữ liệu hiện có. Điều này <b>không</b> có nghĩa người bán chắc chắn an toàn.</p>}
        {report.positives?.length > 0 && <div className="mt-4 rounded-lg bg-trust-soft p-3 text-sm text-trust-dark"><b className="flex items-center gap-1"><ThumbsUp size={14} aria-hidden /> Điểm tích cực</b><ul className="mt-1 list-disc pl-5">{report.positives.map((p: string) => <li key={p}>{p}</li>)}</ul></div>}
      </div>

      <div className="grid gap-5 md:grid-cols-2">
        <div className="card p-5"><h3 className="mb-2 font-semibold">Điểm bất định / thiếu dữ liệu</h3><ul className="list-disc space-y-1 pl-5 text-sm text-ink-soft">{report.uncertainties?.map((u: string) => <li key={u}>{u}</li>)}</ul></div>
        <div className="card p-5"><h3 className="mb-2 flex items-center gap-2 font-semibold"><ListChecks size={18} aria-hidden /> Việc nên làm tiếp</h3><ul className="list-disc space-y-1 pl-5 text-sm text-ink-soft">{report.nextSteps?.map((u: string) => <li key={u}>{u}</li>)}</ul></div>
      </div>

      <div className="card p-5">
        <h3 className="mb-2 flex items-center gap-2 font-semibold"><Flag size={18} aria-hidden /> Báo cáo kết quả sai</h3>
        {user ? (
          <div className="flex flex-col gap-2 sm:flex-row"><input className="input" value={fb} onChange={(e) => setFb(e.target.value)} placeholder="Bạn thấy điểm nào chưa chính xác?" aria-label="Nội dung phản hồi" />
            <button className="btn-ghost" disabled={fb.trim().length < 3} onClick={send}>Gửi phản hồi</button></div>
        ) : <p className="text-sm text-ink-soft"><Link className="font-semibold text-brand underline" to="/login">Đăng nhập</Link> để gửi phản hồi nếu bạn cho rằng báo cáo chưa chính xác.</p>}
        {fbMsg && <p className="mt-2 text-sm text-trust" role="status">{fbMsg}</p>}{fbErr && <p className="mt-2 text-sm text-danger" role="alert">{fbErr}</p>}
        <p className="mt-3 text-xs text-ink-mute">Tạo lúc {dateTimeVi(report.createdAt || report.generatedAt)} · Mã báo cáo {id}</p>
      </div>
    </section>
  );
}
