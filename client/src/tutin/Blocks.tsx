// Vẽ các "khối" trả lời của TuTin trong khung chat TrustMart (Bé Tín widget và trang Trợ lý).
// Việc có hậu quả (thêm giỏ, hủy đơn, đặt ngân sách…) chỉ chạy khi người dùng bấm – TuTin đề xuất, người dùng quyết.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { AlertTriangle, Check, CheckCircle2, Package, RefreshCw, ShieldAlert, ShieldCheck, ShoppingCart, Sparkles, Wallet, X } from 'lucide-react';
import { ChatCard } from '../components/ChatCards';
import { fmtSold } from '../components/ui';
import { vnd } from '../lib/format';
import { readProfile, saveProfile, type Action, type Line, type Mini, type Pick, type TBlock } from './tutin';

type Ctx = { onSend: (t: string) => void; onRun: (a: Action) => void };

const TONE: Record<string, string> = {
  primary: 'bg-brand text-white hover:bg-brand-dark',
  danger: 'bg-danger text-white hover:opacity-90',
  quiet: 'border border-brand/25 bg-white text-brand hover:border-brand',
};
const Btn = ({ tone = 'quiet', className = '', ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { tone?: string }) => (
  <button type="button" {...p} className={`inline-flex min-h-10 items-center justify-center gap-1.5 rounded-full px-4 text-sm font-semibold transition active:scale-[.98] disabled:opacity-50 ${TONE[tone] || TONE.quiet} ${className}`} />
);
const Card = ({ children, className = '' }: { children: React.ReactNode; className?: string }) => <div className={`rounded-2xl border border-line bg-white p-3 ${className}`}>{children}</div>;

/** Chữ của TuTin: xuống dòng giữ nguyên, **đậm** theo markdown. */
function Text({ text }: { text: string }) {
  return <div className="prose-chat rounded-2xl rounded-bl-sm bg-white px-3.5 py-2.5 text-sm leading-relaxed shadow-sm ring-1 ring-black/5"><ReactMarkdown remarkPlugins={[remarkGfm]}>{text.replace(/\n/g, '  \n')}</ReactMarkdown></div>;
}

const lineOf = (p: Pick, options = p.options): Line => ({ product_id: p.product.id, lid: p.product.lid, options, quantity: p.quantity || 1 });

function MiniCard({ pick, compact, ctx }: { pick: Pick; compact?: boolean; ctx?: Ctx }) {
  const p = pick.product;
  const opts = Object.entries(pick.options || {});
  const body = (
    <>
      <img src={p.img} alt="" loading="lazy" className={`${compact ? 'h-14 w-14' : 'h-16 w-16'} shrink-0 rounded-xl border border-line object-cover`} />
      <div className="min-w-0 flex-1">
        <p className="line-clamp-2 text-sm font-medium leading-snug text-ink">{p.name}</p>
        <p className="mt-0.5 flex flex-wrap items-baseline gap-x-2 text-xs text-ink-mute">
          <b className="text-sm text-price">{vnd(p.price)}</b>
          {p.list_price && p.list_price > p.price && <s>{vnd(p.list_price)}</s>}
          {p.rating ? <span>{p.rating.toFixed(1)}★</span> : null}
          {p.sold > 0 && <span>đã bán {fmtSold(p.sold)}</span>}
        </p>
        {pick.why && <p className="mt-0.5 line-clamp-1 text-xs text-ink-soft">{pick.why}</p>}
        {opts.length > 0 && <p className="mt-0.5 text-xs text-brand">{opts.map(([k, v]) => `${k}: ${v}`).join(' · ')}</p>}
        {pick.missing?.length > 0 && <p className="mt-0.5 text-xs text-warn">Chưa chọn {pick.missing.join(', ').toLowerCase()}</p>}
      </div>
    </>
  );
  return (
    <div className="flex items-start gap-2.5 rounded-xl border border-line bg-white p-2 transition hover:border-brand/40">
      {p.lid ? <Link to={`/item/${p.lid}`} className="flex min-w-0 flex-1 items-start gap-2.5">{body}</Link> : <div className="flex min-w-0 flex-1 items-start gap-2.5">{body}</div>}
      {ctx && p.lid && <button type="button" onClick={() => ctx.onRun({ kind: 'add_to_cart', lines: [lineOf(pick)] })} className="grid h-9 w-9 shrink-0 place-items-center self-center rounded-full bg-brand-soft text-brand hover:bg-brand hover:text-white" aria-label={`Thêm ${p.name} vào giỏ`} title="Thêm vào giỏ"><ShoppingCart size={16} /></button>}
    </div>
  );
}

function ProductsView({ b, ctx }: { b: TBlock; ctx: Ctx }) {
  return (
    <div className="space-y-1.5">
      {b.title && <p className="px-1 text-xs font-semibold text-ink-soft">{b.title}</p>}
      {b.items.map((p: Pick) => <MiniCard key={p.product.id} pick={p} ctx={ctx} />)}
      {b.more && <Link to={b.more} className="inline-block px-1 text-xs font-semibold text-brand underline underline-offset-2">Xem tất cả trên TrustMart</Link>}
    </div>
  );
}

function CartView({ cart, ctx }: { cart: any; ctx: Ctx }) {
  const [sel, setSel] = useState<number[]>(() => cart.items.map(() => 0)); // 0 = món TuTin chọn, 1.. = món thay thế, -1 = bỏ
  const [added, setAdded] = useState(false);
  const current = (it: any, k: number): Pick | undefined => (k < 0 ? undefined : k === 0 ? it : it.alternatives[k - 1]);
  const chosen = cart.items.map((it: any, i: number) => current(it, sel[i])).filter(Boolean) as Pick[];
  const total = chosen.reduce((s, p) => s + p.product.price * (p.quantity || 1), 0);
  const over = cart.budget ? total > cart.budget : false;
  const pct = cart.budget ? Math.min(100, Math.round((total / cart.budget) * 100)) : 0;
  const missing = chosen.filter((p) => p.missing?.length).length;
  return (
    <Card className="space-y-2">
      <div className="flex items-baseline justify-between gap-2"><p className="font-bold text-ink">{cart.need}</p><p className="shrink-0 text-xs text-ink-mute">{chosen.length} món</p></div>
      {cart.budget && cart.budget < 50_000_000 && (
        <div className="space-y-1">
          <div className="h-2 overflow-hidden rounded-full bg-brand-soft"><div className={`h-full rounded-full ${over ? 'bg-danger' : 'bg-brand'}`} style={{ width: `${pct}%` }} /></div>
          <p className="text-xs text-ink-soft"><b className="text-ink">{vnd(total)}</b> / {vnd(cart.budget)} {over ? <b className="text-danger">· vượt {vnd(total - cart.budget)}</b> : <span>· còn {vnd(cart.budget - total)}</span>}</p>
        </div>
      )}
      <ul className="space-y-2">
        {cart.items.map((it: any, i: number) => {
          const p = current(it, sel[i]); const alts = it.alternatives?.length || 0;
          return (
            <li key={it.slot} className="space-y-1">
              <div className="flex items-center justify-between gap-2 px-0.5">
                <span className="text-xs font-bold text-brand">{it.slot}</span>
                <span className="flex gap-1">
                  {p && alts > 0 && <button type="button" onClick={() => setSel((s) => s.map((x, j) => (j === i ? (x + 1) % (alts + 1) : x)))} className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-semibold text-brand hover:bg-brand-soft"><RefreshCw size={12} aria-hidden /> Đổi ({sel[i] + 1}/{alts + 1})</button>}
                  <button type="button" onClick={() => setSel((s) => s.map((x, j) => (j === i ? (x < 0 ? 0 : -1) : x)))} aria-label={p ? `Bỏ ${it.slot}` : `Lấy lại ${it.slot}`} className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-semibold text-ink-mute hover:bg-cream">{p ? <X size={13} /> : 'Lấy lại'}</button>
                </span>
              </div>
              {p ? <MiniCard pick={p} compact /> : <p className="rounded-xl border border-dashed border-line px-3 py-2 text-xs text-ink-mute">Đã bỏ khỏi giỏ</p>}
            </li>
          );
        })}
      </ul>
      {cart.missing?.length > 0 && <ul className="space-y-0.5 rounded-xl bg-cream px-3 py-2 text-xs text-ink-soft">{cart.missing.map((m: any) => <li key={m.slot}><b className="text-ink">{m.slot}:</b> {m.reason}</li>)}</ul>}
      {cart.notes?.map((n: string) => <p key={n} className="text-xs text-ink-soft">{n}</p>)}
      {added ? (
        <div className="flex flex-wrap items-center gap-2"><p className="flex w-full items-center gap-1.5 text-sm font-semibold text-trust-dark"><Check size={15} aria-hidden /> Đã thêm {chosen.length} món vào giỏ</p>
          <Btn tone="primary" onClick={() => ctx.onRun({ kind: 'go', href: '/cart' })}>Xem giỏ hàng</Btn><Btn onClick={() => ctx.onRun({ kind: 'go', href: '/checkout' })}>Thanh toán</Btn></div>
      ) : (
        <Btn tone="primary" className="w-full" disabled={!chosen.length} onClick={() => { ctx.onRun({ kind: 'add_to_cart', lines: chosen.map((p) => lineOf(p)), quiet: true }); setAdded(true); }}><ShoppingCart size={16} aria-hidden /> Thêm cả giỏ ({chosen.length} món · {vnd(total)})</Btn>
      )}
      {!added && missing > 0 && <p className="text-xs text-warn">Món chưa chọn size vẫn được thêm; chọn size trong giỏ trước khi thanh toán.</p>}
    </Card>
  );
}

function SizeView({ b, ctx }: { b: TBlock; ctx: Ctx }) {
  const basis: Record<string, string> = { shop: 'theo bảng size của shop', chuan: 'theo bảng size phổ biến', chan: 'theo chiều dài bàn chân', eo: 'theo vòng eo' };
  return (
    <Card className="space-y-2">
      <div className="flex items-center gap-3">
        <span className="flex min-w-16 flex-col items-center rounded-xl bg-navy px-3 py-2 text-white"><span className="text-[11px] font-semibold text-white/75">{b.option}</span><span className="text-2xl font-extrabold leading-tight">{b.advice.value}</span></span>
        <div className="min-w-0"><p className="line-clamp-2 text-sm font-medium">{b.product.name}</p><p className="text-xs text-ink-mute">Gợi ý {basis[b.advice.basis] || ''}</p></div>
      </div>
      <p className="text-sm text-ink-soft">{b.advice.reason}.</p>
      <p className="text-xs text-ink-mute">Shop có: {b.values.join(', ')}</p>
      {b.product.lid && <Btn tone="primary" onClick={() => ctx.onRun({ kind: 'add_to_cart', lines: [{ product_id: b.product.id, lid: b.product.lid, options: { [b.option]: b.advice.value }, quantity: 1 }] })}><ShoppingCart size={15} aria-hidden /> Thêm vào giỏ – {b.option.toLowerCase()} {b.advice.value}</Btn>}
    </Card>
  );
}

function ProfileForm({ b, ctx }: { b: TBlock; ctx: Ctx }) {
  const p: any = readProfile() || {};
  const [gender, setGender] = useState<'nam' | 'nu' | undefined>(p.gender);
  const [h, setH] = useState(p.height_cm ? String(p.height_cm) : ''); const [w, setW] = useState(p.weight_kg ? String(p.weight_kg) : ''); const [f, setF] = useState(p.foot_cm ? String(p.foot_cm) : '');
  const [done, setDone] = useState(false);
  const num = (s: string, lo: number, hi: number) => { const n = Number(s.replace(',', '.')); return s && Number.isFinite(n) && n >= lo && n <= hi ? n : undefined; };
  const height = num(h, 80, 220); const weight = num(w, 15, 200); const foot = num(f, 12, 33);
  const ok = Boolean(gender || height || weight || foot);
  if (done) return <p className="flex items-center gap-1.5 px-1 text-sm text-trust-dark"><Check size={15} aria-hidden /> Đã lưu số đo trên máy này.</p>;
  return (
    <form className="space-y-3 rounded-2xl border border-line bg-white p-3" onSubmit={(e) => { e.preventDefault(); if (!ok) return; saveProfile({ ...p, gender, height_cm: height, weight_kg: weight, foot_cm: foot }); setDone(true); if (b.resend) ctx.onSend(b.resend); }}>
      <fieldset className="flex gap-2"><legend className="label">Giới tính</legend>
        {(['nam', 'nu'] as const).map((g) => <button key={g} type="button" aria-pressed={gender === g} onClick={() => setGender(g)} className={`min-h-10 flex-1 rounded-xl border-2 text-sm font-semibold ${gender === g ? 'border-brand bg-brand-soft text-brand' : 'border-line text-ink-soft'}`}>{g === 'nam' ? 'Nam' : 'Nữ'}</button>)}
      </fieldset>
      <div className="grid grid-cols-3 gap-2">
        {([['Cao (cm)', h, setH, '165'], ['Nặng (kg)', w, setW, '55'], ['Chân (cm)', f, setF, '24']] as const).map(([label, v, set, ph]) => (
          <label key={label} className="label !mb-0">{label}<input inputMode="decimal" value={v} onChange={(e) => set(e.target.value)} placeholder={ph} className="input mt-1 !px-2.5 !py-2" /></label>))}
      </div>
      <p className="text-xs text-ink-mute">Chỉ lưu trên máy này, gửi kèm khi bạn hỏi TuTin – máy chủ không lưu.</p>
      <Btn tone="primary" className="w-full" disabled={!ok} type="submit">Lưu số đo</Btn>
    </form>
  );
}

function OrdersView({ b, ctx }: { b: TBlock; ctx: Ctx }) {
  return (
    <div className="space-y-1.5">
      {b.title && <p className="px-1 text-xs font-semibold text-ink-soft">{b.title}</p>}
      {b.orders.map((o: any) => (
        <div key={o.id} className="flex items-start gap-2.5 rounded-xl border border-line bg-white p-2">
          {o.img ? <img src={o.img} alt="" className="h-12 w-12 shrink-0 rounded-lg border border-line object-cover" /> : <span className="grid h-12 w-12 shrink-0 place-items-center rounded-lg bg-cream text-ink-mute"><Package size={18} /></span>}
          <div className="min-w-0 flex-1 text-sm">
            <p className="line-clamp-1 font-medium">{o.product}</p>
            <p className="text-xs text-ink-mute">{o.code} · <b className="text-ink">{vnd(o.total)}</b></p>
            <p className={`text-xs ${o.status === 'da_huy' ? 'text-ink-mute' : 'text-brand'}`}>{o.status_label}</p>
            {o.return_label && <p className="text-xs text-warn">{o.return_label}</p>}
            <div className="mt-1 flex flex-wrap gap-1.5">
              {o.oid && <Link to={`/orders/${o.oid}`} className="rounded-full border border-line px-2.5 py-1 text-xs font-semibold text-ink-soft hover:border-brand hover:text-brand">Mở đơn</Link>}
              {b.pick && <button type="button" onClick={() => ctx.onSend(`${b.pick} ${o.code}`)} className="rounded-full bg-brand px-2.5 py-1 text-xs font-semibold text-white hover:bg-brand-dark">{b.pick}</button>}
            </div>
          </div>
        </div>))}
    </div>
  );
}

function BudgetView({ b, ctx }: { b: TBlock; ctx: Ctx }) {
  const st = b.state; const pct = Math.min(100, st.pct ?? 0);
  const tone = st.level === 'over' ? 'bg-danger' : st.level === 'warn' ? 'bg-warn' : 'bg-brand';
  return (
    <Card className="space-y-2">
      <p className="flex items-center gap-1.5 text-sm font-bold"><Wallet size={16} className="text-brand" aria-hidden /> Tháng {st.month.slice(5)}/{st.month.slice(0, 4)}</p>
      {st.limit ? <>
        <div className="h-2.5 overflow-hidden rounded-full bg-brand-soft"><div className={`h-full rounded-full ${tone}`} style={{ width: `${pct}%` }} /></div>
        <p className="text-sm">Đã chi <b>{vnd(st.spent)}</b> / {vnd(st.limit)} {st.remaining != null && <span className="text-ink-soft">· còn {vnd(st.remaining)}</span>}</p>
      </> : <p className="text-sm">Đã chi <b>{vnd(st.spent)}</b> tháng này · chưa đặt ngân sách.</p>}
      {b.cats?.length > 0 && <ul className="space-y-0.5 text-xs text-ink-soft">{b.cats.slice(0, 5).map((c: any) => <li key={c.key} className="flex justify-between gap-2"><span>{c.name}</span><b className="text-ink">{vnd(c.spent)}</b></li>)}</ul>}
      {b.tips?.map((t: string) => <p key={t} className="text-xs text-ink-soft">• {t}</p>)}
      <Btn onClick={() => ctx.onRun({ kind: 'go', href: '/budget' })}>Mở trang ngân sách</Btn>
    </Card>
  );
}

function CompareView({ b }: { b: TBlock }) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-line bg-white">
      <table className="w-full min-w-[300px] text-left text-xs"><caption className="sr-only">So sánh</caption>
        <thead className="bg-cream"><tr><th scope="col" className="p-2">Tiêu chí</th>{b.items.map((m: Mini) => <th key={m.id} scope="col" className="p-2 align-top font-semibold">{m.lid ? <Link to={`/item/${m.lid}`} className="line-clamp-2 hover:text-brand">{m.name}</Link> : <span className="line-clamp-2">{m.name}</span>}</th>)}</tr></thead>
        <tbody>{b.rows.map((r: any) => <tr key={r.label} className="border-t border-line"><th scope="row" className="p-2 font-medium text-ink-soft">{r.label}</th>{r.values.map((v: string, i: number) => <td key={i} className={`p-2 ${r.best === i ? 'font-bold text-trust-dark' : ''}`}>{v}</td>)}</tr>)}</tbody>
      </table>
      {b.verdict && <p className="border-t border-line p-2 text-xs text-ink-soft">{b.verdict}</p>}
    </div>
  );
}

function CheckoutView({ b, ctx }: { b: TBlock; ctx: Ctx }) {
  const [opts, setOpts] = useState<Record<string, string>[]>(() => b.lines.map((l: any) => ({ ...l.options })));
  const [done, setDone] = useState(false);
  const lines = b.lines.map((l: any, i: number) => ({ ...l, options: opts[i] }));
  const missing = lines.some((l: any) => Object.keys(l.option_values || {}).some((k) => !l.options[k]));
  const subtotal = lines.reduce((s: number, l: any) => s + l.product.price * l.quantity, 0);
  return (
    <Card className="space-y-2 border-2 border-brand/30">
      <p className="font-bold">{b.title}</p>
      <ul className="space-y-2">{lines.map((l: any, i: number) => (
        <li key={l.product.id} className="space-y-1">
          <MiniCard pick={{ product: l.product, options: l.options, missing: [], quantity: l.quantity }} compact />
          {Object.entries(l.option_values || {}).map(([k, vals]: any) => (
            <label key={k} className="flex items-center gap-2 pl-1 text-xs text-ink-soft">{k}
              <select className="input !w-auto !py-1.5" value={l.options[k] || ''} onChange={(e) => setOpts((o) => o.map((x, j) => (j === i ? { ...x, [k]: e.target.value } : x)))}>
                <option value="">Chọn…</option>{vals.map((v: string) => <option key={v} value={v}>{v}</option>)}
              </select></label>))}
        </li>))}</ul>
      <p className="flex justify-between border-t border-line pt-2 text-sm"><span className="text-ink-soft">Tiền hàng</span><b className="text-price">{vnd(subtotal)}</b></p>
      <p className="text-xs text-ink-mute">Phí giao và tổng cuối do máy chủ TrustMart tính ở bước thanh toán. Thanh toán mô phỏng, không trừ tiền thật.</p>
      {b.budget_note && <p className="text-xs text-warn">{b.budget_note}</p>}
      {b.others_in_cart > 0 && <p className="text-xs text-warn">Giỏ đang có {b.others_in_cart} món khác – trang thanh toán tính cả giỏ, bạn bỏ bớt ở Giỏ hàng nếu chỉ muốn đặt món này.</p>}
      {done ? <p className="flex items-center gap-1.5 text-sm text-trust-dark"><Check size={15} aria-hidden /> Đã mở trang thanh toán – nhập địa chỉ rồi bấm đặt hàng.</p>
        : <Btn tone="primary" className="w-full" disabled={missing} onClick={() => { ctx.onRun({ kind: 'checkout', lines, from_cart: b.from_cart }); setDone(true); }}>{b.from_cart ? 'Mở trang thanh toán' : 'Bỏ vào giỏ và mở trang thanh toán'}</Btn>}
      {missing && <p className="text-xs text-warn">Chọn đủ phân loại trước khi đặt.</p>}
      <p className="text-[11px] text-ink-mute">TuTin không tự đặt đơn hay trả tiền – bạn xác nhận ở trang thanh toán.</p>
    </Card>
  );
}

function ScanView({ b }: { b: TBlock }) {
  const head = b.verdict === 'dung'
    ? { cls: 'border-danger/40 bg-danger-soft text-danger', icon: <ShieldAlert size={18} aria-hidden />, title: 'Dừng lại – đừng chuyển tiền', sub: 'Tin nhắn có dấu hiệu lừa đảo thường gặp.' }
    : b.verdict === 'can_than'
      ? { cls: 'border-warn/40 bg-warn-soft text-warn', icon: <AlertTriangle size={18} aria-hidden />, title: 'Cẩn thận trước khi trả tiền', sub: 'Có dấu hiệu cần kiểm tra thêm.' }
      : { cls: 'border-line bg-cream text-ink', icon: <ShieldCheck size={18} aria-hidden />, title: 'Chưa thấy dấu hiệu rõ', sub: 'Không phải bảo đảm an toàn.' };
  return (
    <div className={`space-y-2 rounded-2xl border p-3 ${head.cls}`} role={b.verdict === 'dung' ? 'alert' : 'status'}>
      <p className="flex items-center gap-2 font-bold">{head.icon}{head.title}</p>
      <p className="text-xs">{head.sub}</p>
      {b.signals?.length > 0 && <ul className="space-y-1 text-sm text-ink">{b.signals.map((s: any) => <li key={s.code}>• <b>{s.text}</b>{s.quote && <span className="text-xs text-ink-mute"> – “{s.quote}”</span>}</li>)}</ul>}
      <p className="text-xs text-ink-soft">Chỉ thanh toán trong TrustMart. Shop đòi chuyển khoản riêng, đặt cọc ngoài sàn hay xin mã OTP là dấu hiệu lừa – không làm theo.{b.masked ? ' Số tài khoản / số điện thoại đã được che trước khi soi.' : ''}</p>
    </div>
  );
}

/** Các khối của một lượt trả lời. */
export function TutinBlocks({ blocks, onSend, onRun }: { blocks: TBlock[]; onSend: (t: string) => void; onRun: (a: Action) => void }) {
  const ctx: Ctx = { onSend, onRun };
  return (
    <div className="space-y-2">
      {blocks.map((b, i) => {
        switch (b.type) {
          case 'text': return <Text key={i} text={b.text} />;
          case 'products': return <ProductsView key={i} b={b} ctx={ctx} />;
          case 'cart': return <CartView key={i} cart={b.cart} ctx={ctx} />;
          case 'size': return <SizeView key={i} b={b} ctx={ctx} />;
          case 'profile_form': return <ProfileForm key={i} b={b} ctx={ctx} />;
          case 'orders': return <OrdersView key={i} b={b} ctx={ctx} />;
          case 'budget': return <BudgetView key={i} b={b} ctx={ctx} />;
          case 'compare': return <CompareView key={i} b={b} />;
          case 'checkout': return <CheckoutView key={i} b={b} ctx={ctx} />;
          case 'scan': return <ScanView key={i} b={b} />;
          case 'tm_card': return <ChatCard key={i} card={b.card} />;
          case 'do': return <p key={i} className={`flex items-center gap-1.5 px-1 text-sm ${b.status === 'error' ? 'text-danger' : 'text-trust-dark'}`}>{b.status === 'error' ? <X size={15} aria-hidden /> : <CheckCircle2 size={15} aria-hidden />}{b.status === 'error' ? 'Chưa làm được:' : ''} {b.done}</p>;
          case 'actions': return <div key={i} className="flex flex-wrap gap-2">{b.items.map((it: any, k: number) => <Btn key={k} tone={it.tone} onClick={() => (it.action.kind === 'ask' ? onSend(it.action.text) : onRun(it.action))}>{it.label}</Btn>)}</div>;
          case 'suggest': return <div key={i} className="flex flex-wrap gap-1.5">{b.items.map((s: string) => <button key={s} type="button" onClick={() => onSend(s)} className="rounded-full border border-brand/20 bg-white px-3 py-1.5 text-left text-xs text-brand transition hover:border-brand hover:bg-brand-soft">{s}</button>)}</div>;
          default: return null;
        }
      })}
    </div>
  );
}

/** Nhãn nhỏ cho biết lượt này TuTin trả lời bằng luật, không tốn token. */
export function TutinBadge({ ms }: { ms?: number }) {
  return <p className="flex items-center gap-1 text-[11px] text-ink-mute"><Sparkles size={11} className="text-brand" aria-hidden /> TuTin · trả lời bằng luật, không tốn token{ms != null ? ` · ${ms} ms` : ''}</p>;
}
