import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { ImagePlus, Maximize2, RefreshCw, RotateCcw, Send, X } from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { useApp } from '../lib/store';
import { fileToImage, type Img } from '../lib/image';
import { ChatCard } from './ChatCards';
import { SellerChatCard } from './SellerCards';
import { TutinBadge, TutinBlocks } from '../tutin/Blocks';
import { plainOf, useTutinTurn, type Action, type TBlock } from '../tutin/tutin';

/** Bé Tín — TrustMart's mascot: a small rounded robot with a visor face, blinking eyes and a glowing antenna. */
export function Mascot({ size = 56, waving = false, className = '' }: { size?: number; waving?: boolean; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden className={className}>
      <defs>
        <linearGradient id="tm-body" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#3aa0e8" /><stop offset="1" stopColor="#1B365D" /></linearGradient>
        <radialGradient id="tm-glow"><stop offset="0" stopColor="#fff7c2" /><stop offset="1" stopColor="#ffc933" /></radialGradient>
      </defs>
      <line x1="32" y1="12" x2="32" y2="5" stroke="#1B365D" strokeWidth="2.5" strokeLinecap="round" />
      <circle cx="32" cy="5" r="3.6" fill="url(#tm-glow)" stroke="#e0a800" strokeWidth="0.8" />
      <rect x="7" y="27" width="5" height="11" rx="2.5" fill="#1B365D" />
      <rect x="52" y="27" width="5" height="11" rx="2.5" fill="#1B365D" />
      <rect x="10" y="11" width="44" height="40" rx="17" fill="url(#tm-body)" />
      <rect x="15.5" y="18" width="33" height="23" rx="11.5" fill="#f4fbff" />
      <g className="tm-blink"><ellipse cx="25.5" cy="28" rx="3.1" ry="3.8" fill="#1B365D" /><ellipse cx="38.5" cy="28" rx="3.1" ry="3.8" fill="#1B365D" /></g>
      <circle cx="26.6" cy="26.6" r="1" fill="#fff" /><circle cx="39.6" cy="26.6" r="1" fill="#fff" />
      <ellipse cx="20.5" cy="34" rx="2.6" ry="1.6" fill="#ff9db0" opacity="0.8" /><ellipse cx="43.5" cy="34" rx="2.6" ry="1.6" fill="#ff9db0" opacity="0.8" />
      <path d="M28.5 34.5 q3.5 3.2 7 0" fill="none" stroke="#1B365D" strokeWidth="2" strokeLinecap="round" />
      <path d="M26 51 h12 l-2 6 h-8 z" fill="#1B365D" />
      <path d="M27 46.5 l5 -3.5 l5 3.5 l-5 2.5 z" fill="#A0E0EF" opacity="0.9" />
      {waving && <g className="tm-wave"><circle cx="58" cy="22" r="4" fill="url(#tm-body)" /><rect x="55.5" y="24" width="5" height="9" rx="2.5" fill="#1B365D" /></g>}
    </svg>
  );
}

type Mode = 'buyer' | 'seller' | 'admin'; // one assistant per role: shopping / Seller Copilot / Trust & Safety
interface Msg { id: string; role: 'user' | 'assistant'; content: string; image?: string; cards?: any[]; steps?: { label: string; ok: boolean }[]; mode?: string; error?: { code: string; retryable?: boolean }; tutin?: TBlock[]; ms?: number }
interface Conv { msgs: Msg[]; convId?: string }
const KEY = (m: Mode) => `tm_widget_${m}`;
const load = (m: Mode): Conv => { try { return JSON.parse(sessionStorage.getItem(KEY(m)) || '') as Conv; } catch { return { msgs: [] }; } };
const save = (m: Mode, c: Conv) => { try { sessionStorage.setItem(KEY(m), JSON.stringify({ convId: c.convId, msgs: c.msgs.slice(-30).map((x) => ({ ...x, image: undefined })) })); } catch { /* storage full */ } };

/** Page context from the current URL so "this product / this shop / this order" just works. */
function useContext(): { ctx: Record<string, string>; where: string | null } {
  const { pathname } = useLocation();
  return useMemo((): { ctx: Record<string, string>; where: string | null } => {
    const m = pathname.match(/^\/(item|products|sellers|orders)\/([a-f0-9]{24})/);
    if (!m) return { ctx: {}, where: null };
    const [, kind, id] = m;
    if (kind === 'item') return { ctx: { listingId: id }, where: 'sản phẩm đang xem' };
    if (kind === 'products') return { ctx: { productId: id }, where: 'sản phẩm đang xem' };
    if (kind === 'sellers') return { ctx: { sellerId: id }, where: 'shop đang xem' };
    return { ctx: { orderId: id }, where: 'đơn hàng đang xem' };
  }, [pathname]);
}

function suggestions(mode: Mode, where: string | null, pathname: string): string[] {
  if (mode === 'admin') return ['Hôm nay cần xử lý ca nào trước?', 'Liệt kê các shop có dấu hiệu lừa đảo khách hàng', 'Shop nào làm sàn mất phí nhiều nhất?', 'Có người mua nào lạm dụng hoàn tiền không?'];
  if (mode === 'seller') return pathname.startsWith('/seller') && /tab=reconcile/.test(window.location.search)
    ? ['Sàn nào đang trả thiếu tiền cho tôi, vì sao?', 'Soạn giúp thư khiếu nại cho ShopGo', 'Hôm nay shop cần ưu tiên làm gì?']
    : ['Sản phẩm nào sắp hết hàng, cần nhập bao nhiêu để bán 1 tháng?', 'Vì sao doanh thu tháng này giảm? Nên làm gì?', 'Khách đang chê gì nhiều nhất?', 'Sàn nào đang trả thiếu tiền cho tôi?'];
  if (where === 'sản phẩm đang xem') return ['Mình nên lấy size nào?', 'Món này có đáng mua không?', 'Có món nào rẻ hơn không?', 'Mua sản phẩm này ở shop nào rẻ và uy tín nhất?'];
  if (where === 'shop đang xem') return ['Shop này có đáng tin không? Giải thích bằng bằng chứng.', 'Shop này bán sản phẩm nào tốt?'];
  if (where === 'đơn hàng đang xem') return ['Đơn này khi nào giao?', 'Tôi muốn trả hàng đơn này vì giao sai màu'];
  return ['Soạn giỏ đi biển 3 ngày dưới 1 triệu', 'Quà sinh nhật cho mẹ tầm 500k', 'Đơn hàng của tôi đang ở đâu?', 'Shop bảo chuyển khoản trước 500k, có sao không?', 'Tháng này tôi tiêu bao nhiêu?'];
}

const ERR: Record<string, string> = { QUOTA_EXCEEDED: 'Trợ lý đang quá tải, thử lại sau ít phút nhé.', AI_NOT_CONFIGURED: 'Trợ lý AI chưa được cấu hình trên máy chủ.', RATE_LIMITED: 'Bạn gửi hơi nhanh, chờ một chút nhé.', NETWORK_ERROR: 'Mất kết nối máy chủ.' };

export default function AssistantWidget() {
  const { user } = useApp(); const loc = useLocation(); const nav = useNavigate();
  const { ctx, where } = useContext();
  const mode: Mode = user?.role === 'seller' ? 'seller' : user?.role === 'admin' ? 'admin' : 'buyer';
  const GREET: Record<Mode, string> = { buyer: '', seller: 'Đang hỗ trợ shop của bạn', admin: 'Trust & Safety · giám sát toàn sàn' };
  const [open, setOpen] = useState(false); const [teaser, setTeaser] = useState(false); const [unread, setUnread] = useState(0);
  const [conv, setConv] = useState<Conv>(() => load(mode)); const [text, setText] = useState(''); const [busy, setBusy] = useState(false);
  const [image, setImage] = useState<Img | null>(null); const [imgErr, setImgErr] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null); const input = useRef<HTMLInputElement>(null); const file = useRef<HTMLInputElement>(null);
  const hidden = loc.pathname === '/assistant' || (loc.pathname.startsWith('/seller') && new URLSearchParams(loc.search).get('tab') === 'ai');
  const tutin = useTutinTurn(`w:${user?.id || 'guest'}`);
  const sendRef = useRef<(raw: string, img?: Img | null) => Promise<void>>();
  useEffect(() => { // "TuTin chọn size giúp" và các nút khác trong trang: mở khung chat rồi hỏi
    const h = (e: Event) => { setOpen(true); void sendRef.current?.(String((e as CustomEvent).detail || ''), null); };
    window.addEventListener('tutin:ask', h); return () => window.removeEventListener('tutin:ask', h);
  }, []);

  useEffect(() => { setConv(load(mode)); }, [mode, user?.id]);
  useEffect(() => { save(mode, conv); }, [mode, conv]);
  useEffect(() => { if (open) { setUnread(0); setTeaser(false); setTimeout(() => input.current?.focus(), 50); } }, [open]);
  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [conv.msgs.length, busy, open]);
  useEffect(() => { // friendly greeting once per session, contextual on product pages
    if (sessionStorage.getItem('tm_widget_teased') || open) return undefined;
    const t = setTimeout(() => { setTeaser(true); sessionStorage.setItem('tm_widget_teased', '1'); }, 2500);
    return () => clearTimeout(t);
  }, [open]);
  useEffect(() => { if (!open) return undefined; const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [open]);

  if (hidden) return null;
  const attach = async (f?: File | null) => { if (!f) return; setImgErr(null); try { setImage(await fileToImage(f, mode === 'seller' ? 1024 : 1280)); } catch (e: any) { setImgErr(e.message); } };
  const push = (m: Msg) => setConv((c) => ({ ...c, msgs: [...c.msgs, m] }));
  const runAct = async (a: Action) => {
    const r = await tutin.run(a);
    if (r.blocks && !(a.quiet && r.ok)) push({ id: `r${Date.now()}`, role: 'assistant', content: plainOf(r.blocks), tutin: r.blocks });
  };
  const send = async (raw: string, img: Img | null = image) => {
    const msg = raw.trim() || (img && mode !== 'admin' ? (mode === 'seller' ? 'Hãy tự tạo thông tin mô tả cho sản phẩm này của tôi' : 'Tìm mua sản phẩm này ở chỗ rẻ nhất và uy tín nhất') : '');
    if (!msg || busy) return;
    setBusy(true); setText(''); setImage(null);
    const sentMode = mode;
    setConv((c) => ({ ...c, msgs: [...c.msgs, { id: `u${Date.now()}`, role: 'user', content: msg, image: img?.preview }] }));
    try {
      if (sentMode === 'buyer' && !img) { // TuTin trước (luật, 0 token); câu nó chưa lo được thì hỏi trợ lý AI như cũ
        try {
          const history = conv.msgs.slice(-8).filter((m) => m.content && !m.error).map((m) => ({ role: m.role, text: m.content.slice(0, 1200) }));
          const t = await tutin.turn(msg, history, { path: loc.pathname, listingId: ctx.listingId, orderId: ctx.orderId });
          if (t) {
            t.replies.forEach((blocks, k) => push({ id: `t${Date.now()}-${k}`, role: 'assistant', content: plainOf(blocks), tutin: blocks, ms: k === 0 ? t.ms : undefined }));
            if (!open) setUnread((n) => n + 1);
            return;
          }
        } catch { /* TuTin lỗi mạng / máy chủ: để trợ lý AI trả lời */ }
      }
      const body: any = { message: msg, conversationId: conv.convId, image: img ? { mimeType: img.mimeType, data: img.data } : undefined };
      if (sentMode === 'buyer' && Object.keys(ctx).length) body.context = ctx;
      const r = await api(sentMode === 'seller' ? '/seller/ai/chat' : '/ai/chat', { method: 'POST', body });
      setConv((c) => ({ convId: r.conversationId, msgs: [...c.msgs, { id: r.message.id, role: 'assistant', content: r.message.content, cards: r.message.cards, steps: r.message.steps, mode: r.message.mode }] }));
      if (!open) setUnread((n) => n + 1);
    } catch (e) {
      const err = e as ApiError;
      setConv((c) => ({ ...c, convId: (err.details as any)?.conversationId || c.convId, msgs: [...c.msgs, { id: `e${Date.now()}`, role: 'assistant', content: ERR[err.code] || (err.status >= 500 && err.code === 'HTTP_ERROR' ? 'Máy chủ đang khởi động lại, bạn thử lại sau vài giây nhé.' : err.message), error: { code: err.code, retryable: err.retryable || err.status >= 500 || err.code === 'NETWORK_ERROR' } }] }));
    } finally { setBusy(false); }
  };
  sendRef.current = send;
  const submit = (e: FormEvent) => { e.preventDefault(); void send(text); };
  const lastUser = [...conv.msgs].reverse().find((m) => m.role === 'user');
  const fullHref = mode === 'seller' ? '/seller?tab=ai' : mode === 'admin' ? '/admin' : `/assistant${Object.keys(ctx).length ? `?${new URLSearchParams(ctx).toString()}` : ''}`;
  const sugg = suggestions(mode, where, loc.pathname);

  return (
    <div className="fixed bottom-4 right-4 z-[60] flex flex-col items-end gap-3 sm:bottom-6 sm:right-6">
      {open && (
        <section role="dialog" aria-label={mode === 'seller' ? 'Trợ lý AI người bán' : mode === 'admin' ? 'Trust & Safety Agent' : 'Trợ lý mua sắm TrustMart'} className="tm-pop flex h-[min(640px,calc(100vh-7.5rem))] w-[min(410px,calc(100vw-2rem))] flex-col overflow-hidden rounded-3xl bg-white shadow-[0_24px_60px_-12px_rgba(16,40,80,.45)] ring-1 ring-black/5">
          <header className="relative bg-gradient-to-br from-[#123a6b] via-[#005A9C] to-[#3aa0e8] px-4 pb-3 pt-3.5 text-white">
            <div className="flex items-center gap-3">
              <span className="grid h-11 w-11 place-items-center rounded-2xl bg-white/15"><Mascot size={38} /></span>
              <div className="min-w-0 flex-1"><p className="font-bold leading-tight">Bé Tín <span className="font-normal text-white/80">· trợ lý AI</span></p>
                <p className="flex items-center gap-1.5 text-xs text-white/85"><span className="h-2 w-2 rounded-full bg-[#6ee7a8]" aria-hidden /> {mode !== 'buyer' ? GREET[mode] : where ? `Đang xem cùng bạn: ${where}` : 'Sẵn sàng giúp bạn mua sắm'}</p></div>
              <button type="button" className="rounded-full p-1.5 hover:bg-white/15" onClick={() => { setConv({ msgs: [] }); tutin.reset(); }} aria-label="Cuộc trò chuyện mới" title="Cuộc trò chuyện mới"><RotateCcw size={16} /></button>
              <Link to={fullHref} onClick={() => setOpen(false)} className="rounded-full p-1.5 hover:bg-white/15" aria-label="Mở toàn màn hình" title="Mở toàn màn hình"><Maximize2 size={16} /></Link>
              <button type="button" className="rounded-full p-1.5 hover:bg-white/15" onClick={() => setOpen(false)} aria-label="Thu nhỏ trợ lý"><X size={18} /></button>
            </div>

          </header>

          <div className="flex-1 space-y-3 overflow-y-auto bg-[#f6f9fc] p-3" role="log" aria-live="polite" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); void attach(e.dataTransfer.files?.[0]); }}>
            {!conv.msgs.length && (
              <div className="space-y-3 py-2">
                <div className="flex items-end gap-2"><Mascot size={40} waving className="shrink-0" />
                  <div className="rounded-2xl rounded-bl-sm bg-white px-3.5 py-2.5 text-sm shadow-sm ring-1 ring-black/5">
                    {mode === 'admin' ? <>Chào quản trị viên! Mình theo dõi <b>các ca gian lận</b> agent tự phát hiện: shop tự mua đẩy lượt bán, kéo khách ngoài sàn, hàng giả, không giao hàng, người mua lạm dụng hoàn tiền… Hỏi mình để biết nên xử lý ca nào trước.</> : mode === 'seller' ? <>Chào chủ shop! Mình kiểm tra tồn kho, doanh thu, đánh giá, đối soát sàn… và <b>gửi ảnh sản phẩm</b> là mình viết sẵn mô tả để đăng bán.</> : <>Xin chào! Mình là <b>Bé Tín</b>, chạy trợ lý <b>TuTin</b>: nói nhu cầu và ngân sách là mình <b>soạn cả giỏ</b>, chọn size theo số đo, theo dõi đơn, soạn phiếu trả hàng, soi tin nhắn đòi chuyển tiền… Bạn chỉ bấm xác nhận.</>}
                  </div></div>
                <div className="flex flex-wrap gap-1.5 pl-12">{sugg.map((s) => <button key={s} type="button" onClick={() => send(s, null)} className="rounded-full border border-brand/20 bg-white px-3 py-1.5 text-left text-xs text-brand transition hover:border-brand hover:bg-brand-soft">{s}</button>)}</div>
              </div>)}
            {conv.msgs.map((m) => m.role === 'user' ? (
              <div key={m.id} className="flex justify-end"><div className="max-w-[85%] space-y-1.5 rounded-2xl rounded-br-sm bg-brand px-3.5 py-2 text-sm text-white">{m.image && <img src={m.image} alt="Ảnh bạn đã gửi" className="max-h-36 rounded-lg" />}<p>{m.content}</p></div></div>
            ) : m.error ? (
              <div key={m.id} className="flex items-start gap-2"><Mascot size={28} className="mt-0.5 shrink-0" /><div className="rounded-2xl rounded-bl-sm bg-danger-soft px-3.5 py-2 text-sm text-danger" role="alert">{m.content}{m.error.retryable && lastUser && <button type="button" className="ml-2 inline-flex items-center gap-1 font-semibold underline" onClick={() => send(lastUser.content, null)}><RefreshCw size={12} aria-hidden /> Thử lại</button>}</div></div>
            ) : m.tutin ? (
              <div key={m.id} className="flex items-start gap-2"><Mascot size={28} className="mt-0.5 shrink-0" />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <TutinBlocks blocks={m.tutin} onSend={(t) => void send(t, null)} onRun={(a) => void runAct(a)} />
                  {m.ms != null && <TutinBadge ms={m.ms} />}
                </div></div>
            ) : (
              <div key={m.id} className="flex items-start gap-2"><Mascot size={28} className="mt-0.5 shrink-0" />
                <div className="min-w-0 flex-1 space-y-2">
                  {m.steps && m.steps.length > 0 && <p className="text-[11px] text-ink-mute">✓ {m.steps.map((s) => s.label).join(' · ')}</p>}
                  {m.mode === 'rules' && <p className="text-[11px] text-warn">Chế độ phân tích tự động (AI tạm quá tải) — soạn từ số liệu thật.</p>}
                  <div className="prose-chat prose-seller rounded-2xl rounded-bl-sm bg-white px-3.5 py-2.5 text-sm leading-relaxed shadow-sm ring-1 ring-black/5"><ReactMarkdown remarkPlugins={[remarkGfm]}>{m.content}</ReactMarkdown></div>
                  {m.cards?.map((c, i) => (String(c.type).startsWith('seller_') || c.type === 'listing_draft' ? <SellerChatCard key={i} card={c} onOpenProduct={(id) => nav(`/seller?tab=products&product=${id}`)} /> : <ChatCard key={i} card={c} />))}
                </div></div>))}
            {busy && <div className="flex items-center gap-2"><Mascot size={28} className="shrink-0" /><span className="flex gap-1 rounded-2xl bg-white px-3 py-2.5 shadow-sm ring-1 ring-black/5" role="status" aria-label="Bé Tín đang trả lời">{[0, 1, 2].map((i) => <span key={i} className="tm-dot h-1.5 w-1.5 rounded-full bg-brand" style={{ animationDelay: `${i * 0.15}s` }} />)}</span></div>}
            <div ref={end} />
          </div>

          {image && <div className="flex items-center gap-2 border-t border-line bg-cream px-3 py-2"><img src={image.preview} alt="Ảnh sẽ gửi" className="h-11 w-11 rounded-lg object-cover" /><p className="flex-1 text-xs text-ink-soft">{mode === 'seller' ? 'Gửi để mình viết mô tả niêm yết.' : 'Gửi để mình tìm chỗ mua tốt nhất.'}</p><button type="button" className="rounded-full p-1 hover:bg-white" onClick={() => setImage(null)} aria-label="Bỏ ảnh"><X size={14} /></button></div>}
          {imgErr && <p className="border-t border-line bg-danger-soft px-3 py-1.5 text-xs text-danger" role="alert">{imgErr}</p>}
          <form onSubmit={submit} className="flex items-center gap-1.5 border-t border-line bg-white p-2.5">
            <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" aria-label="Chọn ảnh" onChange={(e) => { void attach(e.target.files?.[0]); e.target.value = ''; }} />
            {mode !== 'admin' && <button type="button" className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-ink-soft hover:bg-cream hover:text-brand" onClick={() => file.current?.click()} aria-label="Đính kèm ảnh" title="Đính kèm ảnh (hoặc dán Ctrl+V)"><ImagePlus size={18} /></button>}
            <label htmlFor="tm-widget-input" className="sr-only">Nhắn cho Bé Tín</label>
            <input id="tm-widget-input" ref={input} value={text} maxLength={1500} onChange={(e) => setText(e.target.value)} onPaste={(e) => { if (mode === 'admin') return; const f = [...e.clipboardData.files].find((x) => x.type.startsWith('image/')); if (f) { e.preventDefault(); void attach(f); } }}
              className="min-w-0 flex-1 rounded-full bg-cream px-3.5 py-2 text-sm outline-none ring-brand/30 placeholder:text-ink-mute focus:ring-2" placeholder={mode === 'seller' ? 'Hỏi về shop, hoặc gửi ảnh sản phẩm…' : mode === 'admin' ? 'Hỏi về các ca gian lận, shop đáng ngờ…' : 'Nhắn cho Bé Tín…'} autoComplete="off" />
            <button className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand text-white transition hover:bg-brand-dark disabled:opacity-40" disabled={busy || (!text.trim() && !image)} aria-label="Gửi"><Send size={16} /></button>
          </form>
          <p className="bg-white pb-1.5 text-center text-[10px] text-ink-mute">AI không tự đặt hàng hay thanh toán · không nhập mật khẩu, OTP</p>
        </section>
      )}

      {!open && teaser && (
        <div className="tm-pop relative max-w-[240px] rounded-2xl rounded-br-sm bg-white px-3.5 py-2.5 text-sm shadow-lg ring-1 ring-black/5">
          <button type="button" className="absolute -right-1.5 -top-1.5 grid h-5 w-5 place-items-center rounded-full bg-white text-ink-mute shadow ring-1 ring-black/5 hover:text-ink" onClick={() => setTeaser(false)} aria-label="Ẩn lời chào"><X size={11} /></button>
          <button type="button" className="text-left" onClick={() => setOpen(true)}>
            {mode === 'admin' ? <>Có <b>ca gian lận</b> cần xem — hỏi mình nên xử lý ca nào trước nhé.</> : mode === 'seller' ? <>Chào chủ shop 👋 Cần mình kiểm tra <b>hàng sắp hết</b> hay <b>doanh thu</b> không?</> : where === 'sản phẩm đang xem' ? <>Bạn muốn biết <b>cách dùng</b> hay <b>chỗ mua rẻ, uy tín nhất</b> cho sản phẩm này? Hỏi mình nhé!</> : <>Xin chào 👋 Mình là <b>Bé Tín</b>, hỏi mình bất cứ điều gì nhé!</>}
          </button>
        </div>)}

      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-label={open ? 'Thu nhỏ trợ lý AI' : 'Mở trợ lý AI Bé Tín'} className="group relative grid h-16 w-16 place-items-center rounded-full bg-white shadow-[0_10px_30px_-6px_rgba(0,90,156,.55)] ring-1 ring-brand/15 transition hover:scale-105 active:scale-95">
        {!open && <span className="tm-ring absolute inset-0 rounded-full bg-[#3aa0e8]" aria-hidden />}
        <span className={open ? '' : 'tm-bob'}>{open ? <X size={26} className="text-brand" /> : <Mascot size={54} waving={teaser} />}</span>
        {!open && unread > 0 && <span className="absolute -right-0.5 -top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-[#ff5a4e] px-1 text-[11px] font-bold text-white ring-2 ring-white">{unread}</span>}
      </button>
    </div>
  );
}
