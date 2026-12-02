import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertOctagon, AlertTriangle, CheckCircle2, Info, Loader2, Plus, ShieldCheck, Sparkles, Trash2 } from 'lucide-react';
import { api } from '../lib/api';
import { vnd } from '../lib/format';
import { TONE } from './ui';

interface Issue { rule: string; severity: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW'; field: string; terms: string[]; explanation: string; suggestion: string }
interface Compliance { score: number; blocking: boolean; issues: Issue[] }
const SEV: Record<string, { label: string; tone: string; Icon: typeof AlertTriangle }> = {
  CRITICAL: { label: 'Nghiêm trọng', tone: 'crit', Icon: AlertOctagon }, HIGH: { label: 'Cao', tone: 'danger', Icon: AlertTriangle },
  MEDIUM: { label: 'Trung bình', tone: 'warn', Icon: AlertTriangle }, LOW: { label: 'Gợi ý', tone: 'info', Icon: Info },
};
const FIELD: Record<string, string> = { title: 'Tiêu đề', description: 'Mô tả', attributes: 'Thuộc tính' };

export function ComplianceList({ c }: { c: Compliance }) {
  return (
    <div className="space-y-1.5">
      <p className="flex items-center gap-2 text-sm font-semibold"><ShieldCheck size={16} className={c.score >= 80 ? 'text-[#047857]' : c.score >= 50 ? 'text-warn' : 'text-danger'} aria-hidden /> Kiểm tra quy định sàn: {c.score}/100{!c.issues.length && <span className="font-normal text-[#047857]">— không thấy vấn đề</span>}</p>
      {c.issues.map((i, k) => { const m = SEV[i.severity]; return (
        <div key={k} className={`rounded-lg border px-2.5 py-1.5 text-xs ${TONE[m.tone]}`}>
          <p className="flex items-center gap-1 font-semibold"><m.Icon size={12} aria-hidden /> {m.label} · {FIELD[i.field] || i.field}{i.terms.length > 0 && <>: “{i.terms.join('”, “')}”</>}</p>
          <p className="mt-0.5">{i.explanation} <b>Gợi ý:</b> {i.suggestion}</p>
        </div>); })}
    </div>
  );
}

/** Editable AI draft of a listing. Nothing is published until the seller presses "Xác nhận đăng bán". */
export function ListingDraftEditor({ data, onCreated }: { data: any; onCreated?: (r: any) => void }) {
  const d = data.draft;
  const [f, setF] = useState({ title: d.title || '', categorySlug: d.categorySlug, brand: d.brand || '', description: d.description || '', priceVnd: d.priceVnd ? String(d.priceVnd) : '', costPriceVnd: '', stockQuantity: '', leadTimeDays: '7' });
  const [attrs, setAttrs] = useState<[string, string][]>(Object.entries(d.attributes || {}));
  const [comp, setComp] = useState<Compliance>(data.compliance);
  const [checking, setChecking] = useState(false); const [accept, setAccept] = useState(false);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null); const [done, setDone] = useState<any>(null);
  const t = useRef<number>();
  const attributes = Object.fromEntries(attrs.filter(([k, v]) => k.trim() && v.trim()));
  useEffect(() => {
    window.clearTimeout(t.current);
    t.current = window.setTimeout(async () => { setChecking(true); try { setComp(await api('/seller/listings/check-content', { method: 'POST', body: { title: f.title, description: f.description, attributes } })); } catch { /* keep last result */ } finally { setChecking(false); } }, 600);
    return () => window.clearTimeout(t.current);
  }, [f.title, f.description, JSON.stringify(attrs)]); // eslint-disable-line react-hooks/exhaustive-deps
  const hasHigh = comp.issues.some((i) => i.severity === 'HIGH');
  const ready = f.title.trim().length >= 5 && Number(f.priceVnd) >= 1000 && f.stockQuantity !== '' && !comp.blocking && (!hasHigh || accept);
  const submit = async () => {
    setBusy(true); setErr(null);
    try {
      const r = await api('/seller/listings/from-draft', { method: 'POST', body: { title: f.title.trim(), categorySlug: f.categorySlug, brand: f.brand, description: f.description, attributes, imageAssetId: data.image?.id, priceVnd: Number(f.priceVnd), costPriceVnd: f.costPriceVnd ? Number(f.costPriceVnd) : undefined, stockQuantity: Number(f.stockQuantity), leadTimeDays: Number(f.leadTimeDays) || 7, acceptWarnings: accept } });
      setDone(r); onCreated?.(r);
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  const num = (k: 'priceVnd' | 'costPriceVnd' | 'stockQuantity' | 'leadTimeDays') => ({ value: f[k], inputMode: 'numeric' as const, onChange: (e: any) => setF({ ...f, [k]: e.target.value.replace(/\D/g, '') }) });

  if (done) return (
    <div className="rounded-xl border border-[#047857]/30 bg-[#e7f8f1] p-4 text-sm text-[#065f46]" role="status">
      <p className="flex items-center gap-2 font-bold"><CheckCircle2 size={18} aria-hidden /> Đã đăng bán {done.code}</p>
      <p className="mt-1">“{f.title}” · {vnd(Number(f.priceVnd))} · tồn {f.stockQuantity}. Sản phẩm đã hiển thị cho người mua.</p>
      <div className="mt-2 flex gap-3"><Link className="font-semibold underline" to={`/seller?tab=products&product=${done.listingId}`}>Mở trong Kênh người bán</Link></div>
    </div>
  );
  return (
    <div className="space-y-4 rounded-xl border-2 border-brand/30 bg-white p-4">
      <div className="flex flex-wrap items-center gap-2"><span className="chip bg-gradient-to-r from-[#0b74c4] to-[#7a4fa3] text-white"><Sparkles size={12} aria-hidden /> Bản nháp {data.mode === 'ai' ? 'do AI soạn từ ảnh' : 'mẫu (AI chưa đọc được ảnh)'}</span>{d.confidence && <span className="text-xs text-ink-mute">Độ tin cậy: {({ high: 'cao', medium: 'trung bình', low: 'thấp' } as any)[d.confidence]}</span>}</div>
      <div className="grid gap-4 md:grid-cols-[160px_1fr]">
        <div className="space-y-2">{data.image?.url && <img src={data.image.url} alt="Ảnh sản phẩm đã tải lên" className="aspect-square w-full rounded-xl border border-line object-cover" />}
          {d.visibleText?.length > 0 && <p className="text-[11px] text-ink-mute">Chữ đọc được trên ảnh: {d.visibleText.join(' · ')}</p>}</div>
        <div className="space-y-3">
          <div><label className="label" htmlFor="ld-title">Tiêu đề <span className="font-normal text-ink-mute">({f.title.length}/120)</span></label><input id="ld-title" className="input" value={f.title} maxLength={140} onChange={(e) => setF({ ...f, title: e.target.value })} /></div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div><label className="label" htmlFor="ld-cat">Danh mục</label><select id="ld-cat" className="input" value={f.categorySlug} onChange={(e) => setF({ ...f, categorySlug: e.target.value })}>{data.categories.map((c: any) => <option key={c.slug} value={c.slug}>{c.name}</option>)}</select></div>
            <div><label className="label" htmlFor="ld-brand">Thương hiệu</label><input id="ld-brand" className="input" value={f.brand} onChange={(e) => setF({ ...f, brand: e.target.value })} placeholder="Không rõ thì để trống" /></div>
          </div>
        </div>
      </div>
      {d.highlights?.length > 0 && <div className="flex flex-wrap gap-1.5">{d.highlights.map((h: string) => <span key={h} className="chip bg-brand-soft text-brand">{h}</span>)}</div>}
      <div><label className="label" htmlFor="ld-desc">Mô tả (có thể sửa trực tiếp)</label><textarea id="ld-desc" className="input h-56 font-mono text-xs leading-relaxed" value={f.description} maxLength={3000} onChange={(e) => setF({ ...f, description: e.target.value })} /></div>
      <div>
        <p className="label">Thuộc tính</p>
        <div className="space-y-1.5">{attrs.map(([k, v], i) => (
          <div key={i} className="flex gap-2"><input className="input !py-1.5 text-xs" aria-label="Tên thuộc tính" value={k} onChange={(e) => setAttrs(attrs.map((a, j) => (j === i ? [e.target.value, a[1]] : a)))} /><input className="input !py-1.5 text-xs" aria-label={`Giá trị ${k}`} value={v} onChange={(e) => setAttrs(attrs.map((a, j) => (j === i ? [a[0], e.target.value] : a)))} />
            {d.attributeSources?.[k] === 'inferred' && <span className="chip shrink-0 bg-warn-soft text-[10px] text-warn" title="AI suy luận, không thấy trực tiếp trong ảnh">suy luận</span>}
            <button type="button" className="btn-ghost !p-2" onClick={() => setAttrs(attrs.filter((_, j) => j !== i))} aria-label={`Xóa ${k}`}><Trash2 size={14} /></button></div>))}
          <button type="button" className="text-xs font-semibold text-brand hover:underline" onClick={() => setAttrs([...attrs, ['', '']])}><Plus size={12} className="inline" aria-hidden /> Thêm thuộc tính</button></div>
      </div>
      {d.needsConfirmation?.length > 0 && <div className="rounded-lg bg-warn-soft p-3 text-xs text-warn"><b>Cần bạn xác nhận:</b><ul className="mt-1 list-disc pl-5">{d.needsConfirmation.map((x: string) => <li key={x}>{x}</li>)}</ul></div>}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div><label className="label" htmlFor="ld-p">Giá bán (đ) *</label><input id="ld-p" className="input" {...num('priceVnd')} /></div>
        <div><label className="label" htmlFor="ld-c">Giá vốn (đ)</label><input id="ld-c" className="input" {...num('costPriceVnd')} /></div>
        <div><label className="label" htmlFor="ld-s">Tồn kho *</label><input id="ld-s" className="input" {...num('stockQuantity')} /></div>
        <div><label className="label" htmlFor="ld-l">Ngày về hàng</label><input id="ld-l" className="input" {...num('leadTimeDays')} /></div>
      </div>
      <div className="relative">{checking && <Loader2 size={14} className="absolute right-0 top-0 animate-spin text-ink-mute" aria-label="Đang kiểm tra" />}<ComplianceList c={comp} /></div>
      {hasHigh && !comp.blocking && <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={accept} onChange={(e) => setAccept(e.target.checked)} /> Tôi đã xem các cảnh báo mức cao và vẫn muốn đăng</label>}
      {comp.blocking && <p className="text-xs font-semibold text-crit">Cần xóa các từ ngữ vi phạm nghiêm trọng trước khi đăng.</p>}
      {err && <p className="text-sm text-danger" role="alert">{err}</p>}
      <div className="flex flex-wrap items-center gap-3"><button type="button" className="btn-primary" disabled={!ready || busy} onClick={submit}>{busy ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <CheckCircle2 size={16} aria-hidden />} Xác nhận đăng bán</button><span className="text-xs text-ink-mute">AI không tự đăng — chỉ khi bạn bấm xác nhận.</span></div>
    </div>
  );
}
