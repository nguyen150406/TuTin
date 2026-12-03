import { useCallback, useEffect, useRef, useState, type ChangeEvent, type ClipboardEvent, type DragEvent, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import ReactMarkdown from 'react-markdown';
import { AlertTriangle, Bot, ImagePlus, Loader2, MessageSquarePlus, RefreshCw, Send, ShieldCheck, User, X } from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { useApp } from '../lib/store';
import { ChatCard } from '../components/ChatCards';
import { useAsync } from '../lib/useAsync';

import { fileToImage, type Img } from '../lib/image';
import { TutinBadge, TutinBlocks } from '../tutin/Blocks';
import { plainOf, useTutinTurn, type Action, type TBlock } from '../tutin/tutin';
interface Msg { id: string; role: 'user' | 'assistant'; content: string; mode?: string; agents?: string[]; cards?: any[]; error?: { code: string; message?: string; retryable?: boolean }; plan?: string[]; image?: string; tutin?: TBlock[]; ms?: number }
const AGENT_LABEL: Record<string, string> = { shopping: 'Shopping', fraud: 'Fraud & Trust', finance: 'Finance', checkout: 'Checkout', deals: 'Deal Finder', returns: 'Trả hàng & Hoàn tiền', support: 'CSKH' };
const SUGGESTIONS = [
  'Soạn giỏ đi cắm trại 2 người dưới 1,5 triệu', 'Quà sinh nhật cho mẹ tầm 500k', 'Mua ngay tai nghe bluetooth rẻ nhất dưới 300k', 'Shop nhắn zalo bảo chuyển khoản trước 500k để giữ hàng', 'Tháng này tôi tiêu bao nhiêu?',
  'Cách dùng sản phẩm này cụ thể như thế nào? (mở từ trang sản phẩm)', 'Đơn hàng của tôi đang ở đâu, khi nào giao?',
  'Tôi muốn trả hàng món này vì nó giao sai màu', 'Tìm mua sản phẩm trong ảnh ở chỗ rẻ nhất và uy tín nhất (đính kèm ảnh chụp màn hình)',
  'Tìm tai nghe Bluetooth dưới 1 triệu, pin tốt, dùng với iPhone.', 'So sánh ba máy lọc không khí phù hợp phòng 25 m².', 'Tôi có 3 triệu, chọn giúp một bàn phím và một con chuột, không vượt ngân sách.',
  'Shop mới mở nhưng giá thấp hơn 45%, tôi nên kiểm tra gì?', 'Thêm sản phẩm tốt nhất vào giỏ hàng, nhưng chưa đặt đơn.', 'Yêu cầu trả hàng của tôi đang ở bước nào?',
];
const ERR_TITLE: Record<string, string> = {
  QUOTA_EXCEEDED: 'Trợ lý AI đang quá tải / hết hạn mức', AI_TIMEOUT: 'Trợ lý AI phản hồi quá chậm', AI_NOT_CONFIGURED: 'Trợ lý AI chưa được cấu hình', AI_AUTH_ERROR: 'Khóa API AI không hợp lệ', AI_MODEL_NOT_FOUND: 'Model AI không khả dụng',
  UPSTREAM_ERROR: 'Dịch vụ AI tạm gián đoạn', MALFORMED_OUTPUT: 'AI trả về kết quả không hợp lệ', RATE_LIMITED: 'Bạn gửi quá nhanh', NETWORK_ERROR: 'Mất kết nối máy chủ', AI_INTERNAL_ERROR: 'Lỗi nội bộ khi chạy trợ lý AI',
  AI_BILLING_REQUIRED: 'Khóa Gemini chưa dùng được (cần bật thanh toán)', AI_REGION_UNSUPPORTED: 'Khu vực máy chủ chưa được Gemini hỗ trợ', INVALID_IMAGE: 'Ảnh không hợp lệ', VALIDATION_ERROR: 'Tin nhắn hoặc ảnh không hợp lệ',
};

export default function Assistant() {
  const { user } = useApp(); const [sp] = useSearchParams();
  const ctx = { productId: sp.get('productId') || undefined, sellerId: sp.get('sellerId') || undefined, listingId: sp.get('listingId') || undefined, reportId: sp.get('reportId') || undefined, orderId: sp.get('orderId') || undefined };
  const [msgs, setMsgs] = useState<Msg[]>([]); const [text, setText] = useState(sp.get('prompt') || ''); const [busy, setBusy] = useState(false); const [convId, setConvId] = useState<string | undefined>();
  const [image, setImage] = useState<Img | null>(null); const [imgErr, setImgErr] = useState<string | null>(null); const [drag, setDrag] = useState(false);
  const [last, setLast] = useState<{ message: string; image: Img | null } | null>(null); const end = useRef<HTMLDivElement>(null); const file = useRef<HTMLInputElement>(null);
  const convs = useAsync(() => (user ? api('/ai/conversations') : Promise.resolve({ items: [] })), [user?.id, msgs.length]);
  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [msgs, busy]);
  const tutin = useTutinTurn(`p:${user?.id || 'guest'}`);
  const buyerMode = !user || user.role === 'buyer';
  const runAct = async (a: Action) => {
    const r = await tutin.run(a);
    if (r.blocks && !(a.quiet && r.ok)) setMsgs((m) => [...m, { id: `r${Date.now()}`, role: 'assistant', content: plainOf(r.blocks!), tutin: r.blocks }]);
  };

  const attach = useCallback(async (f?: File | null) => {
    if (!f) return; setImgErr(null);
    try { setImage(await fileToImage(f)); } catch (e: any) { setImgErr(e.message); }
  }, []);
  const onPaste = (e: ClipboardEvent) => { const f = [...e.clipboardData.files].find((x) => x.type.startsWith('image/')); if (f) { e.preventDefault(); void attach(f); } };
  const onDrop = (e: DragEvent) => { e.preventDefault(); setDrag(false); void attach(e.dataTransfer.files?.[0]); };

  const send = async (message: string, img: Img | null = image) => {
    if ((!message.trim() && !img) || busy) return;
    const msg = message.trim() || 'Tôi muốn mua sản phẩm này ở chỗ giá rẻ nhất và uy tín nhất';
    setBusy(true); setLast({ message: msg, image: img }); setText(''); setImage(null); setImgErr(null);
    setMsgs((m) => [...m, { id: `u${Date.now()}`, role: 'user', content: msg, image: img?.preview }]);
    try {
      if (buyerMode && !img) { // TuTin trước (luật, 0 token); câu nó chưa lo được thì hỏi trợ lý AI
        try {
          const history = msgs.slice(-8).filter((m) => m.content && !m.error).map((m) => ({ role: m.role, text: m.content.slice(0, 1200) }));
          const t = await tutin.turn(msg, history, { path: '/assistant', listingId: ctx.listingId, orderId: ctx.orderId });
          if (t) { setMsgs((m) => [...m, ...t.replies.map((blocks, k) => ({ id: `t${Date.now()}-${k}`, role: 'assistant' as const, content: plainOf(blocks), tutin: blocks, ms: k === 0 ? t.ms : undefined }))]); return; }
        } catch { /* TuTin lỗi: để trợ lý AI trả lời */ }
      }
      const r = await api('/ai/chat', { method: 'POST', body: { message: msg, conversationId: convId, context: Object.values(ctx).some(Boolean) ? ctx : undefined, image: img ? { mimeType: img.mimeType, data: img.data } : undefined } });
      setConvId(r.conversationId);
      setMsgs((m) => [...m, { id: r.message.id, role: 'assistant', content: r.message.content, agents: r.message.agents, cards: r.message.cards, plan: r.message.plan, mode: r.message.mode }]);
    } catch (e) {
      const err = e as ApiError; if ((err.details as any)?.conversationId) setConvId((err.details as any).conversationId);
      setMsgs((m) => [...m, { id: `e${Date.now()}`, role: 'assistant', content: err.message, error: { code: err.code, retryable: err.retryable } }]);
    } finally { setBusy(false); }
  };
  const submit = (e: FormEvent) => { e.preventDefault(); void send(text); };
  const open = async (id: string) => { const c = await api(`/ai/conversations/${id}`); setConvId(id); setMsgs(c.messages.map((m: any) => ({ id: m.id, role: m.role, content: m.content, agents: m.agents, cards: m.cards, error: m.error }))); };
  const reset = () => { setMsgs([]); setConvId(undefined); setImage(null); tutin.reset(); };
  const ctxLabels = [ctx.productId && 'sản phẩm đang xem', ctx.listingId && 'niêm yết đang xem', ctx.sellerId && 'người bán đang xem', ctx.orderId && 'đơn hàng đang xem'].filter(Boolean);

  return (
    <div className="grid gap-4 lg:grid-cols-[260px_1fr]">
      <aside className="space-y-3 lg:sticky lg:top-32 lg:h-fit">
        <button className="btn-ghost w-full" onClick={reset}><MessageSquarePlus size={16} aria-hidden /> Cuộc trò chuyện mới</button>
        <div className="card p-4"><h2 className="mb-2 text-sm font-semibold">Lịch sử</h2>
          {!user ? <p className="text-xs text-ink-soft"><Link className="font-semibold text-brand underline" to="/login" state={{ from: '/assistant' }}>Đăng nhập</Link> để lưu lịch sử, dùng giỏ hàng và trả hàng qua trợ lý.</p>
            : convs.data?.items.length ? <ul className="space-y-1">{convs.data.items.map((c: any) => <li key={c.id}><button onClick={() => open(c.id)} className={`w-full truncate rounded-sm px-2 py-1.5 text-left text-sm hover:bg-cream ${c.id === convId ? 'bg-brand-soft' : ''}`}>{c.title}</button></li>)}</ul> : <p className="text-xs text-ink-mute">Chưa có cuộc trò chuyện nào.</p>}</div>
        <div className="card p-4 text-xs text-ink-soft"><b className="flex items-center gap-1 text-ink"><ShieldCheck size={14} aria-hidden /> Cách trợ lý làm việc</b><ul className="mt-2 list-disc space-y-1 pl-4"><li>Việc quen thuộc (soạn giỏ theo ngân sách, size theo số đo, đơn, trả hàng, ngân sách, soi tin nhắn đòi chuyển tiền) do TuTin làm bằng luật – không tốn token, phản hồi tức thì; câu lạ mới hỏi AI.</li><li>Truy vấn dữ liệu thật qua công cụ; số tiền do máy chủ tính.</li><li>Gửi ảnh chụp màn hình sản phẩm: trợ lý tìm shop rẻ nhất và uy tín nhất.</li><li>Trả hàng: chỉ cần nhắn lý do, trợ lý tự làm hết (hoàn tiền là mô phỏng).</li><li>Hỏi cách dùng, bảo hành, còn hàng, đơn ở đâu: trợ lý tra dữ liệu thật trước khi trả lời; câu khó được chuyển cho shop.</li><li>Không tự đặt hàng hay thanh toán.</li></ul></div>
      </aside>

      <section className={`card flex min-h-[70vh] flex-col ${drag ? 'ring-2 ring-sky' : ''}`} aria-label="Khung trò chuyện với trợ lý TrustMart" onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={onDrop}>
        <header className="flex items-center gap-3 border-b border-line p-4"><span className="grid h-9 w-9 place-items-center rounded-md bg-brand text-white"><Bot size={18} aria-hidden /></span><div><h1 className="font-display text-xl font-bold leading-tight">Trợ lý TrustMart</h1><p className="text-xs text-ink-mute">Mua sắm · Rủi ro · Ngân sách · Thanh toán · Tìm shop tốt nhất · Trả hàng — điều phối bởi Orchestrator</p></div></header>
        {ctxLabels.length > 0 && <p className="border-b border-line bg-info-soft px-4 py-2 text-xs text-info">Ngữ cảnh: trợ lý biết bạn đang hỏi về {ctxLabels.join(', ')}.</p>}
        <div className="flex-1 space-y-4 overflow-y-auto p-4" role="log" aria-live="polite" aria-relevant="additions">
          {!msgs.length && (
            <div className="py-6"><p className="font-display text-xl">Bạn cần gì hôm nay?</p><p className="mt-1 text-sm text-ink-soft">Nhắn bằng ngôn ngữ tự nhiên, hoặc dán/kéo thả ảnh chụp màn hình sản phẩm. Gợi ý:</p>
              <div className="mt-3 flex flex-wrap gap-2">{SUGGESTIONS.map((s) => <button key={s} className="rounded-full border border-line bg-white px-3 py-1.5 text-left text-xs text-ink-soft hover:border-brand hover:text-brand" onClick={() => (s.includes('đính kèm ảnh') ? file.current?.click() : send(s, null))}>{s}</button>)}</div></div>)}
          {msgs.map((m) => m.role === 'user' ? (
            <div key={m.id} className="flex justify-end gap-2"><div className="max-w-[85%] space-y-2 rounded-2xl rounded-br-sm bg-brand px-4 py-2.5 text-sm text-white">{m.image && <img src={m.image} alt="Ảnh chụp màn hình bạn đã gửi" className="max-h-48 rounded-md border border-white/30" />}<p>{m.content}</p></div><span className="mt-1 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-cream text-ink-soft"><User size={14} aria-hidden /></span></div>
          ) : m.error ? (
            <div key={m.id} className="flex gap-2"><span className="mt-1 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-danger-soft text-danger"><AlertTriangle size={14} aria-hidden /></span>
              <div className="max-w-[90%] rounded-2xl rounded-bl-sm border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger" role="alert"><b>{ERR_TITLE[m.error.code] || 'Có lỗi xảy ra'}</b><p className="mt-0.5">{m.content}</p>
                {m.error.retryable && last && <button className="btn-ghost mt-2 !py-1.5" disabled={busy} onClick={() => send(last.message, last.image)}><RefreshCw size={14} aria-hidden /> Thử lại</button>}
                {m.error.code === 'AI_NOT_CONFIGURED' && <p className="mt-1 text-xs">Bạn vẫn có thể duyệt sản phẩm, dùng nút “Kiểm tra rủi ro” và gửi yêu cầu trả hàng thủ công (không cần AI).</p>}</div></div>
          ) : m.tutin ? (
            <div key={m.id} className="flex gap-2"><span className="mt-1 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-brand-soft text-brand"><Bot size={14} aria-hidden /></span>
              <div className="min-w-0 max-w-[92%] flex-1 space-y-1.5"><TutinBlocks blocks={m.tutin} onSend={(t) => void send(t, null)} onRun={(a) => void runAct(a)} />{m.ms != null && <TutinBadge ms={m.ms} />}</div></div>
          ) : (
            <div key={m.id} className="flex gap-2"><span className="mt-1 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-brand-soft text-brand"><Bot size={14} aria-hidden /></span>
              <div className="min-w-0 max-w-[92%] space-y-2">
                {m.agents && m.agents.length > 0 && <p className="flex flex-wrap gap-1.5">{m.agents.map((a) => <span key={a} className="chip bg-cream text-ink-soft">{AGENT_LABEL[a] || a} Agent</span>)}</p>}
                {m.mode === 'rules' && <p className="text-xs text-warn">Trợ lý AI đang quá tải — câu trả lời được soạn trực tiếp từ dữ liệu sản phẩm.</p>}
                <div className="prose-chat rounded-2xl rounded-bl-sm border border-line bg-white px-4 py-3 text-sm leading-relaxed"><ReactMarkdown>{m.content}</ReactMarkdown></div>
                {m.cards?.map((c, i) => <ChatCard key={i} card={c} />)}</div></div>))}
          {busy && <div className="flex items-center gap-2 text-sm text-ink-soft" role="status"><Loader2 size={16} className="animate-spin" aria-hidden /> Trợ lý đang tra cứu dữ liệu…</div>}
          <div ref={end} />
        </div>
        {image && (
          <div className="flex items-center gap-3 border-t border-line bg-cream px-3 py-2"><img src={image.preview} alt="Ảnh sẽ gửi" className="h-14 w-14 rounded-sm border border-line object-cover" /><p className="flex-1 text-xs text-ink-soft">Ảnh chụp màn hình đã sẵn sàng. Hãy nhắn thêm yêu cầu (ví dụ “mua ở chỗ rẻ nhất và uy tín nhất”) hoặc bấm Gửi.</p><button className="btn-ghost !p-1.5" onClick={() => setImage(null)} aria-label="Bỏ ảnh"><X size={16} /></button></div>)}
        {imgErr && <p className="border-t border-line bg-danger-soft px-3 py-2 text-sm text-danger" role="alert">{imgErr}</p>}
        <form onSubmit={submit} className="flex gap-2 border-t border-line p-3">
          <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" aria-label="Chọn ảnh chụp màn hình" onChange={(e: ChangeEvent<HTMLInputElement>) => { void attach(e.target.files?.[0]); e.target.value = ''; }} />
          <button type="button" className="btn-ghost !px-3" onClick={() => file.current?.click()} aria-label="Đính kèm ảnh chụp màn hình" title="Đính kèm ảnh chụp màn hình (hoặc dán Ctrl+V)"><ImagePlus size={18} aria-hidden /></button>
          <label className="sr-only" htmlFor="chat-input">Tin nhắn</label>
          <input id="chat-input" className="input" value={text} maxLength={1500} onChange={(e) => setText(e.target.value)} onPaste={onPaste} placeholder="Nhập yêu cầu, hoặc dán ảnh chụp màn hình… (không nhập số thẻ, mật khẩu, OTP)" autoComplete="off" />
          <button className="btn-primary" disabled={busy || (!text.trim() && !image)} aria-label="Gửi"><Send size={16} aria-hidden /> <span className="hidden sm:inline">Gửi</span></button>
        </form>
      </section>
    </div>
  );
}
