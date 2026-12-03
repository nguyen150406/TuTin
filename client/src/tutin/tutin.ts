// TuTin trong TrustMart (phía trình duyệt): hỏi /api/v1/tutin/chat trước (luật, 0 token); câu TuTin chưa lo được
// (server trả fallback) thì khung chat hỏi tiếp trợ lý AI /ai/chat như cũ.
// Hồ sơ số đo và hạn mức từng danh mục chỉ ở trên máy này (localStorage), gửi kèm từng lượt; ngân sách tháng nằm trong tài khoản.
import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { useApp } from '../lib/store';
import { vnd } from '../lib/format';

export type Mini = { id: string; lid?: string; name: string; img: string; price: number; list_price?: number; rating?: number; reviews: number; sold: number; cat: string; shop: string };
export type Pick = { product: Mini; why?: string; options: Record<string, string>; missing: string[]; quantity: number };
export type Line = { product_id: string; lid?: string; options: Record<string, string>; quantity: number };
export type Action = { kind: string; [k: string]: any };
export type TBlock = { type: string; [k: string]: any };
export type TutinReply = { blocks: TBlock[]; memory?: unknown; route: string; ms: number; fallback: boolean; engine?: string };

const PROFILE = 'tutin:profile';
const BUDGET = 'tutin:budget'; // { cats?: {catKey: limit}, warn_pct?: number, monthly?: number (chỉ khi chưa đăng nhập) }
const read = <T,>(k: string): T | undefined => { try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : undefined; } catch { return undefined; } };
const write = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage full / private mode */ } };
export const readProfile = () => read<Record<string, unknown>>(PROFILE);
export const saveProfile = (p: Record<string, unknown>) => write(PROFILE, Object.fromEntries(Object.entries(p).filter(([, v]) => v !== undefined && v !== '')));
type Budget = { cats?: Record<string, number>; warn_pct?: number; monthly?: number };
export const readBudget = () => read<Budget>(BUDGET) || {};
const saveBudget = (b: Budget) => write(BUDGET, b);

/** Mở khung chat và hỏi TuTin từ chỗ khác trong trang (vd. nút "TuTin chọn size giúp" ở trang sản phẩm). */
export const askTutin = (text: string) => window.dispatchEvent(new CustomEvent('tutin:ask', { detail: text }));

const text = (t: string): TBlock => ({ type: 'text', text: t });
const goCart: TBlock = { type: 'actions', items: [{ label: 'Xem giỏ hàng', action: { kind: 'go', href: '/cart' }, tone: 'primary' }, { label: 'Thanh toán', action: { kind: 'go', href: '/checkout' }, tone: 'quiet' }] };
const toVariant = (o: Record<string, string> = {}) => Object.entries(o).filter(([, v]) => v).map(([name, value]) => ({ name, value }));

export type RunResult = { ok: boolean; blocks?: TBlock[] };

/** Làm một việc TuTin đề xuất bằng API thật của TrustMart. Việc ghi chỉ chạy khi người dùng bấm (hoặc khối "do" – việc đảo ngược được). */
export function useTutinRunner() {
  const nav = useNavigate(); const { user, refreshCart, setUser } = useApp();
  return useCallback(async (a: Action): Promise<RunResult> => {
    const login: RunResult = { ok: false, blocks: [text('Đăng nhập bằng tài khoản người mua để TuTin làm việc này cho bạn.'), { type: 'actions', items: [{ label: 'Đăng nhập', action: { kind: 'go', href: '/login' }, tone: 'primary' }] }] };
    const addLines = async (lines: Line[]) => {
      const ok = lines.filter((l) => l.lid);
      for (const l of ok) await api('/cart/items', { method: 'POST', body: { listingId: l.lid, quantity: l.quantity || 1, variant: toVariant(l.options) } });
      await refreshCart();
      return ok.reduce((s, l) => s + (l.quantity || 1), 0);
    };
    try {
      switch (a.kind) {
        case 'go':
          if (a.href === '#ho-so') return { ok: true, blocks: [text('Số đo giúp TuTin chọn size đúng. Chỉ lưu trên máy này.'), { type: 'profile_form', resend: '' }] };
          nav(a.href); return { ok: true };
        case 'add_to_cart': {
          if (!user) return login;
          const n = await addLines(a.lines || []);
          return { ok: true, blocks: [text(`Đã thêm ${n} món vào giỏ – chưa đặt đơn.`), goCart] };
        }
        case 'edit_cart': {
          if (!user) return login;
          const cart = await api('/cart');
          const drop = new Set((a.remove || []).map((id: string) => `CM-${id}`));
          for (const l of cart.items) if (drop.has(l.listingCode)) await api(`/cart/items/${l.itemId}`, { method: 'DELETE' });
          await addLines(a.add || []);
          return { ok: true, blocks: [text(a.done || 'Đã sửa giỏ.'), goCart] };
        }
        case 'checkout': { // phiếu đặt hàng TuTin soạn: bỏ món vào giỏ rồi mở trang thanh toán – người dùng tự bấm đặt
          if (!user) return login;
          if (!a.from_cart) await addLines(a.lines || []);
          nav('/checkout');
          return { ok: true };
        }
        case 'cancel_order': { if (!user) return login; const r = await api(`/orders/${a.oid}/cancel`, { method: 'POST' }); return { ok: true, blocks: [text(`Đã hủy đơn ${r.order.code}. Đơn đã hủy không tính vào chi tiêu tháng này.`)] }; }
        case 'confirm_received': { if (!user) return login; const r = await api(`/orders/${a.oid}/receive`, { method: 'POST' }); return { ok: true, blocks: [text(`Đã xác nhận nhận đơn ${r.order.code}. Có vấn đề thì bạn vẫn trả hàng được trong 7 ngày kể từ ngày đặt.`), { type: 'suggest', items: [`Đơn ${r.order.code} có vấn đề, muốn trả hàng`] }] }; }
        case 'cancel_return': { if (!user) return login; const r = await api(`/returns/${a.return_id}/cancel`, { method: 'POST', body: {} }); return { ok: true, blocks: [text(`Đã hủy yêu cầu trả hàng ${r.request.code}. Còn hạn thì bạn vẫn gửi lại được.`)] }; }
        case 'set_budget': {
          if (user) { const r = await api('/auth/me', { method: 'PATCH', body: { budget: { monthlyVnd: a.monthly } } }); setUser(r.user); }
          else saveBudget({ ...readBudget(), monthly: a.monthly });
          return { ok: true, blocks: [text(`Đã đặt ngân sách ${vnd(a.monthly)} mỗi tháng${user ? ' (lưu trong tài khoản, xem ở trang Ngân sách)' : ' (lưu trên máy này)'}. Mình sẽ nhắc khi giỏ hoặc đơn sắp vượt.`), { type: 'suggest', items: ['Tháng này tôi tiêu bao nhiêu?', 'Soạn giỏ trong ngân sách còn lại'] }] };
        }
        case 'set_warn': saveBudget({ ...readBudget(), warn_pct: a.pct }); return { ok: true, blocks: [text(`Đã đổi mức nhắc thành ${a.pct}% ngân sách tháng (lưu trên máy này).`)] };
        case 'set_cat_budget': { const b = readBudget(); saveBudget({ ...b, cats: { ...(b.cats || {}), [a.cat]: a.limit } }); return { ok: true, blocks: [text(`Đã đặt hạn mức ${vnd(a.limit)} mỗi tháng cho mục này (lưu trên máy này).`)] }; }
        case 'clear_budget': {
          const b = readBudget();
          if (a.cat) { const cats = { ...(b.cats || {}) }; delete cats[a.cat]; saveBudget({ ...b, cats }); return { ok: true, blocks: [text('Đã bỏ hạn mức của mục này.')] }; }
          if (user) { const r = await api('/auth/me', { method: 'PATCH', body: { budget: { monthlyVnd: 0 } } }); setUser(r.user); } else saveBudget({ ...b, monthly: undefined });
          return { ok: true, blocks: [text('Đã tắt ngân sách tháng. Hạn mức theo danh mục (nếu có) vẫn giữ.')] };
        }
        case 'save_profile': saveProfile({ ...(readProfile() || {}), ...(a.patch || {}) }); return { ok: true, blocks: [text('Đã lưu số đo vào hồ sơ trên máy này.')] };
        default: return { ok: false };
      }
    } catch (e: any) {
      return { ok: false, blocks: [text(e?.message || 'Chưa làm được, bạn thử lại nhé.')] };
    }
  }, [nav, user, refreshCart, setUser]);
}

export type Where = { path: string; listingId?: string; orderId?: string };
type Hist = { role: 'user' | 'assistant'; text: string }[];

/** Chữ gọn của một lượt trả lời (để gửi lại làm lịch sử hội thoại). */
export const plainOf = (blocks: TBlock[]) => blocks.filter((b) => b.type === 'text').map((b) => b.text).join('\n').slice(0, 1200);

/**
 * Một lượt TuTin: gọi máy chủ, tự làm các khối "do" (việc đảo ngược được: thêm giỏ, mở trang), trả về các tin nhắn cần hiện.
 * Trả null khi máy chủ bảo để trợ lý AI trả lời (fallback).
 */
export function useTutinTurn(scope: string) {
  const run = useTutinRunner();
  const key = `tutin:mem:${scope}`;
  const turn = useCallback(async (message: string, history: Hist, where: Where): Promise<{ replies: TBlock[][]; ms: number; route: string } | null> => {
    let memory: unknown; try { memory = JSON.parse(sessionStorage.getItem(key) || 'null') || undefined; } catch { memory = undefined; }
    const b = readBudget();
    const r: TutinReply = await api('/tutin/chat', { method: 'POST', body: { message, history: history.slice(-8), memory, profile: readProfile(), budget: { cats: b.cats, warn_pct: b.warn_pct, monthly: b.monthly }, where } });
    if (r.fallback) return null;
    try { sessionStorage.setItem(key, JSON.stringify(r.memory ?? null)); } catch { /* ignore */ }
    const out: TBlock[][] = [];
    const blocks: TBlock[] = [];
    const later: TBlock[][] = [];
    for (const blk of r.blocks) {
      if (blk.type !== 'do') { blocks.push(blk); continue; }
      const res = await run(blk.action);
      blocks.push({ ...blk, status: res.ok ? 'ok' : 'error' });
      if (!res.ok && res.blocks) later.push(res.blocks);
      else if (res.ok && ['add_to_cart', 'edit_cart'].includes(blk.action.kind)) blocks.push(goCart);
    }
    out.push(blocks, ...later);
    return { replies: out, ms: r.ms, route: r.route };
  }, [key, run]);
  const reset = useCallback(() => { try { sessionStorage.removeItem(key); } catch { /* ignore */ } }, [key]);
  return { turn, run, reset };
}
