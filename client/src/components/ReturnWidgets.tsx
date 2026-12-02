import { useRef, useState, type ChangeEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CheckCircle2, Circle, ImagePlus, Loader2, PackageCheck, Truck, X, XCircle } from 'lucide-react';
import { api } from '../lib/api';
import { fileToImage } from '../lib/image';
import { dateTimeVi, newIdempotencyKey, vnd } from '../lib/format';
import { TONE } from './ui';

export const RETURN_STATUS_TONE: Record<string, string> = { PENDING_SELLER: 'warn', APPROVED: 'info', IN_TRANSIT: 'info', REFUNDED: 'trust', REJECTED: 'danger', CANCELLED: 'ink' };
const STEPS = ['Gửi yêu cầu', 'Shop duyệt', 'Gửi hàng về shop', 'Hoàn tiền'];
const DONE_INDEX: Record<string, number> = { PENDING_SELLER: 1, APPROVED: 2, IN_TRANSIT: 3, REFUNDED: 4 };

export function ReturnStepper({ status }: { status: string }) {
  if (status === 'REJECTED' || status === 'CANCELLED') return <p className="flex items-center gap-2 text-sm text-danger"><XCircle size={16} aria-hidden /> {status === 'REJECTED' ? 'Shop đã từ chối yêu cầu' : 'Yêu cầu đã được hủy'}</p>;
  const done = DONE_INDEX[status] ?? 1;
  return (
    <ol className="flex items-start" aria-label="Tiến trình trả hàng">{STEPS.map((s, i) => {
      const complete = i < done; const current = i === done && done < 4;
      return (
        <li key={s} className="flex flex-1 flex-col items-center text-center" aria-current={current ? 'step' : undefined}>
          <div className="flex w-full items-center"><span className={`h-0.5 flex-1 ${i === 0 ? 'opacity-0' : complete || current ? 'bg-brand' : 'bg-line'}`} />
            {complete ? <CheckCircle2 size={22} className="text-brand" aria-hidden /> : current ? <Loader2 size={22} className="animate-spin text-sky" aria-hidden /> : <Circle size={22} className="text-line" aria-hidden />}
            <span className={`h-0.5 flex-1 ${i === STEPS.length - 1 ? 'opacity-0' : complete ? 'bg-brand' : 'bg-line'}`} /></div>
          <span className={`mt-1 text-[11px] ${complete || current ? 'font-medium text-ink' : 'text-ink-mute'}`}>{s}</span>
        </li>);
    })}</ol>
  );
}

/** Next simulated step(s) for the current status. The shop/carrier side is mocked; the buyer triggers it explicitly. */
export function nextSteps(status: string): { step: string; label: string }[] {
  if (status === 'PENDING_SELLER') return [{ step: 'seller-approve', label: 'Mô phỏng: shop duyệt' }];
  if (status === 'APPROVED') return [{ step: 'ship', label: 'Mô phỏng: đã gửi hàng về shop' }];
  if (status === 'IN_TRANSIT') return [{ step: 'receive', label: 'Mô phỏng: shop nhận hàng & hoàn tiền' }];
  return [];
}

export function SimulatePanel({ request, onChange }: { request: any; onChange: (r: any) => void }) {
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null);
  const steps = nextSteps(request.status); const canCancel = ['PENDING_SELLER', 'APPROVED'].includes(request.status);
  const run = async (list: string[]) => {
    setBusy(true); setErr(null);
    try { let cur = request; for (const s of list) { const r = await api(`/returns/${cur.id}/${s}`, { method: 'POST', body: { confirm: true } }); cur = r.request; } onChange(cur); } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  if (!steps.length && !canCancel) return null;
  const all = request.status === 'PENDING_SELLER' ? ['seller-approve', 'ship', 'receive'] : request.status === 'APPROVED' ? ['ship', 'receive'] : ['receive'];
  return (
    <div className="rounded-sm border border-dashed border-sky bg-info-soft p-3 text-sm" role="group" aria-label="Mô phỏng tiến trình">
      <p className="mb-2 text-xs text-info"><b>Mô phỏng phía shop và vận chuyển</b> — trong bản demo không có shop hay đơn vị vận chuyển thật; bạn tự bấm để xem luồng hoàn tiền.</p>
      <div className="flex flex-wrap gap-2">
        {steps.map((s) => <button key={s.step} className="btn-outline !py-1.5" disabled={busy} onClick={() => run([s.step])}>{s.label}</button>)}
        {all.length > 1 && <button className="btn-primary !py-1.5" disabled={busy} onClick={() => run(all)}>{busy ? 'Đang chạy…' : 'Chạy mô phỏng tới khi hoàn tiền'}</button>}
        {canCancel && <button className="btn-ghost !py-1.5 text-danger" disabled={busy} onClick={() => run(['cancel'])}>Hủy yêu cầu</button>}
      </div>
      {err && <p className="mt-2 text-danger" role="alert">{err}</p>}
    </div>
  );
}

type Photo = { id: string; url: string; preview?: string };
const DEFAULT_RULES = { minPhotos: 1, maxPhotos: 6, minDetailChars: 40, maxDetailChars: 1000, hint: '' };

/** Photos of the received item: picked files are downscaled, uploaded right away and shown as removable thumbnails. */
function EvidencePicker({ photos, setPhotos, max, disabled }: { photos: Photo[]; setPhotos: (f: (p: Photo[]) => Photo[]) => void; max: number; disabled?: boolean }) {
  const input = useRef<HTMLInputElement>(null); const [uploading, setUploading] = useState(0); const [err, setErr] = useState<string | null>(null);
  const add = async (files: File[]) => {
    setErr(null);
    const room = max - photos.length - uploading; const pick = files.slice(0, Math.max(0, room));
    if (files.length > pick.length) setErr(`Tối đa ${max} ảnh.`);
    setUploading((n) => n + pick.length);
    await Promise.all(pick.map(async (f) => {
      try {
        const img = await fileToImage(f, 1600);
        const r = await api('/returns/evidence', { method: 'POST', body: { image: { mimeType: img.mimeType, data: img.data } } });
        setPhotos((p) => (p.length < max ? [...p, { id: r.id, url: r.url, preview: img.preview }] : p));
      } catch (e: any) { setErr(e.message); } finally { setUploading((n) => n - 1); }
    }));
  };
  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {photos.map((p) => (
          <div key={p.id} className="relative h-20 w-20"><img src={p.preview || p.url} alt="Ảnh minh chứng" className="h-full w-full rounded-sm border border-line object-cover" />
            {!disabled && <button type="button" className="absolute -right-1.5 -top-1.5 grid h-5 w-5 place-items-center rounded-full bg-ink text-white" aria-label="Xóa ảnh" onClick={() => setPhotos((x) => x.filter((y) => y.id !== p.id))}><X size={12} /></button>}</div>))}
        {Array.from({ length: uploading }).map((_, i) => <div key={`u${i}`} className="grid h-20 w-20 place-items-center rounded-sm border border-dashed border-line"><Loader2 size={18} className="animate-spin text-ink-mute" aria-label="Đang tải ảnh" /></div>)}
        {photos.length + uploading < max && !disabled && (
          <button type="button" className="grid h-20 w-20 place-items-center rounded-sm border-2 border-dashed border-brand/50 text-brand hover:bg-brand-soft" onClick={() => input.current?.click()} aria-label="Thêm ảnh minh chứng">
            <span className="flex flex-col items-center text-[11px]"><ImagePlus size={20} aria-hidden /> Thêm ảnh</span></button>)}
      </div>
      <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" multiple className="sr-only" aria-label="Chọn ảnh minh chứng" onChange={(e: ChangeEvent<HTMLInputElement>) => { void add([...(e.target.files || [])]); e.target.value = ''; }} />
      {err && <p className="mt-1 text-xs text-danger" role="alert">{err}</p>}
    </div>
  );
}

/** Confirmation card (used when the agent could not auto-submit, or for the manual form preview). The buyer must add photos and a detailed description. */
export function ReturnConfirmCard({ card }: { card: any }) {
  const nav = useNavigate(); const key = useRef(newIdempotencyKey());
  const rules = { ...DEFAULT_RULES, ...(card.evidenceRules || {}) };
  const [detail, setDetail] = useState<string>(card.reasonDetail || ''); const [photos, setPhotos] = useState<Photo[]>(card.photos || []);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null);
  const len = detail.trim().length; const needPhotos = photos.length < rules.minPhotos; const needDetail = len < rules.minDetailChars;
  const submit = async () => {
    setBusy(true); setErr(null);
    try {
      const r = await api('/returns', { method: 'POST', body: { confirm: true, confirmToken: card.confirmToken, idempotencyKey: key.current, orderId: card.orderId, itemId: card.itemId, quantity: card.quantity, reasonCode: card.reasonCode, reasonDetail: detail.trim(), evidenceIds: photos.map((p) => p.id), via: card.via } });
      nav(`/returns/${r.request.id}`);
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <div className="rounded-sm border-2 border-brand/40 bg-white p-3 text-sm">
      <p className="font-semibold">Yêu cầu trả hàng đã soạn sẵn</p>
      <dl className="mt-2 space-y-1">
        <div className="flex justify-between gap-3"><dt className="text-ink-mute">Sản phẩm</dt><dd className="text-right">{card.itemName} × {card.quantity}<br /><span className="text-xs text-ink-mute">{card.seller} · đơn {card.orderCode}</span></dd></div>
        <div className="flex justify-between gap-3"><dt className="text-ink-mute">Lý do</dt><dd className="text-right">{card.reasonLabel}</dd></div>
        <div className="flex justify-between gap-3"><dt className="text-ink-mute">Phí gửi trả</dt><dd>{card.process?.returnShippingBy === 'SELLER' ? 'Shop chịu' : 'Người mua chịu'}</dd></div>
        <div className="flex justify-between gap-3"><dt className="text-ink-mute">Xử lý</dt><dd className="text-right">{card.process?.autoApproved ? 'Tự động duyệt' : 'Chờ shop duyệt'}</dd></div>
        <div className="flex justify-between border-t border-line pt-1 text-base"><dt className="font-semibold">Số tiền hoàn</dt><dd className="font-bold text-price">{vnd(card.refund?.totalVnd)}</dd></div>
      </dl>
      <p className="mt-1 text-xs text-ink-mute">{card.refund?.method}. Còn {card.daysLeft} ngày trong thời hạn đổi trả. Hoàn tiền mô phỏng — không có tiền thật được chuyển.</p>
      <div className="mt-3 space-y-3 border-t border-line pt-3">
        <p className="rounded-sm bg-cream p-2 text-xs text-ink-soft"><b>Shop sẽ xem ảnh và mô tả để quyết định.</b> {rules.hint}</p>
        <div><p className="label">Ảnh minh chứng <span className="font-normal text-ink-mute">(bắt buộc, {rules.minPhotos}–{rules.maxPhotos} ảnh)</span></p>
          <EvidencePicker photos={photos} setPhotos={setPhotos} max={rules.maxPhotos} disabled={busy} /></div>
        <div><label className="label" htmlFor={`rd-${card.itemId}`}>Mô tả chi tiết cho shop <span className="font-normal text-ink-mute">(bắt buộc)</span></label>
          <textarea id={`rd-${card.itemId}`} className="input h-28" maxLength={rules.maxDetailChars} value={detail} disabled={busy} onChange={(e) => setDetail(e.target.value)}
            placeholder="Ví dụ: Mình đặt áo size M màu xanh nhưng nhận được size L màu đen. Áo chưa mặc, còn nguyên tem mác và túi. Mình phát hiện ngay khi mở hàng, mong shop hỗ trợ trả hàng." />
          <p className={`mt-0.5 text-right text-[11px] ${needDetail ? 'text-warn' : 'text-ink-mute'}`}>{len}/{rules.maxDetailChars} ký tự{needDetail && ` · cần thêm ít nhất ${rules.minDetailChars - len} ký tự`}</p></div>
      </div>
      {err && <p className="mt-2 rounded-sm bg-danger-soft p-2 text-danger" role="alert">{err}</p>}
      <button className="btn-primary mt-3 w-full" disabled={busy || needPhotos || needDetail} onClick={submit}><PackageCheck size={16} aria-hidden /> {busy ? 'Đang gửi…' : 'Gửi yêu cầu trả hàng'}</button>
      {(needPhotos || needDetail) && <p className="mt-1 text-center text-xs text-ink-mute">Cần {[needPhotos && 'ít nhất 1 ảnh minh chứng', needDetail && 'mô tả chi tiết hơn'].filter(Boolean).join(' và ')} trước khi gửi.</p>}
    </div>
  );
}

/** Status card shown after the agent filed the request (or when asked for status). */
export function ReturnStatusCard({ card }: { card: any }) {
  const [r, setR] = useState(card);
  return (
    <div className="space-y-3 rounded-sm border border-line bg-white p-3 text-sm">
      {card.justSubmitted && <p className="flex items-center gap-1 font-semibold text-brand"><CheckCircle2 size={16} aria-hidden /> Trợ lý đã gửi yêu cầu trả hàng cho bạn</p>}
      <div className="flex flex-wrap items-center justify-between gap-2"><b>{r.code}</b><span className={`chip border ${TONE[RETURN_STATUS_TONE[r.status]]}`}>{r.statusLabel}</span></div>
      <p>{r.name} × {r.quantity} <span className="text-xs text-ink-mute">· {r.seller}</span><br /><span className="text-xs text-ink-mute">Lý do: {r.reasonLabel}</span></p>
      {r.evidence?.length > 0 && <EvidenceGallery photos={r.evidence} size="h-14 w-14" />}
      <ReturnStepper status={r.status} />
      <p className="flex flex-wrap items-center justify-between gap-2"><span>Tiền hoàn: <b className="text-price">{vnd(r.refundAmountVnd)}</b> <span className="text-xs text-ink-mute">(mô phỏng)</span></span>
        {r.pickupCode && r.status !== 'REFUNDED' && <span className="inline-flex items-center gap-1 text-xs"><Truck size={13} aria-hidden /> Mã lấy hàng: <b className="font-mono">{r.pickupCode}</b></span>}</p>
      {r.returnShippingBy && <p className="text-xs text-ink-mute">Phí gửi trả: {r.returnShippingBy === 'SELLER' ? 'shop chịu' : 'người mua chịu'}.</p>}
      <SimulatePanel request={{ ...r, id: r.id }} onChange={(x) => setR({ ...r, ...x })} />
      <Link className="text-xs font-semibold text-brand underline" to={`/returns/${r.id}`}>Xem chi tiết & lịch sử</Link>
      {r.timeline?.length > 0 && <p className="text-[11px] text-ink-mute">Cập nhật gần nhất: {dateTimeVi(r.timeline[r.timeline.length - 1].at)}</p>}
    </div>
  );
}

/** Read-only thumbnails of the evidence photos; each opens full size in a new tab. */
export function EvidenceGallery({ photos, size = 'h-24 w-24' }: { photos: { id: string; url: string }[]; size?: string }) {
  return (
    <ul className="flex flex-wrap gap-2" aria-label="Ảnh minh chứng">{photos.map((p, i) => (
      <li key={p.id}><a href={p.url} target="_blank" rel="noreferrer"><img src={p.url} alt={`Ảnh minh chứng ${i + 1}`} className={`${size} rounded-sm border border-line object-cover hover:opacity-90`} /></a></li>))}</ul>
  );
}

export function Spinner2() { return <Loader2 className="animate-spin" size={16} aria-hidden />; }
