import type { Product } from "@/lib/cho-mau/products";
import { findProducts, pickOf, type Scored, type Who } from "./catalog";
import { vndShort } from "./parse";
import type { Plan, Slot } from "./templates";
import type { CartItem, ComposedCart } from "./types";

// Soạn giỏ: mỗi vị trí trong kế hoạch lấy vài ứng viên từ kho hàng, rồi chọn tổ hợp tốt nhất
// không vượt ngân sách (quy hoạch động kiểu cái túi nhiều lựa chọn). Không gọi model.

const WEIGHT = { 1: 3, 2: 1.6, 3: 0.8 } as const;
const BONUS = { 1: 4, 2: 1.5, 3: 0.5 } as const;
const PER_SLOT = 8;
const WEAR = new Set(["thoi-trang", "giay-dep", "the-thao", "gym", "phu-kien-thoi-trang"]);

type Cand = { s: Scored; cost: number; util: number };

function candidates(slot: Slot, who: Who, max: number | undefined, exclude: Set<string>): Scored[] {
  let c = findProducts({ heads: slot.heads, prefer: slot.prefer, avoid: slot.avoid, cats: slot.cats, who, max, exclude, ids: slot.ids }, PER_SLOT * 2);
  // Hồ sơ lọc mất hết (vd món chỉ ghi "nữ" mà hồ sơ là nam) → bỏ lọc hồ sơ, giữ lọc người nhận.
  if (!c.length && who.profile && !who.gender) c = findProducts({ heads: slot.heads, prefer: slot.prefer, avoid: slot.avoid, cats: slot.cats, max, exclude, ids: slot.ids }, PER_SLOT * 2);
  return c.slice(0, PER_SLOT);
}

/** Sàn có món nào cho vị trí này không (bỏ qua giá). */
export const slotAvailable = (slot: Slot, who: Who) => candidates(slot, who, undefined, new Set()).length > 0;

function utilities(slot: Slot, list: Scored[], qty: number): Cand[] {
  const maxPrice = Math.max(...list.map((x) => x.p.price), 1);
  const maxRel = Math.max(...list.map((x) => x.rel), 1);
  return list.map((s) => ({
    s,
    cost: s.p.price * qty,
    util: BONUS[slot.priority] + WEIGHT[slot.priority] * (0.7 * s.q + 0.3 * (s.rel / maxRel) + 0.12 * (s.p.price / maxPrice)),
  }));
}

/** Chọn mỗi vị trí tối đa một món, tổng tiền ≤ budget, tổng điểm lớn nhất. */
export function optimize(groups: Cand[][], budget: number): (number | undefined)[] {
  const unit = Math.max(1000, Math.ceil(budget / 4000));
  const B = Math.floor(budget / unit);
  let dp = new Float64Array(B + 1);
  const choice = groups.map(() => new Int8Array(B + 1).fill(-1));
  groups.forEach((cands, gi) => {
    const next = dp.slice();
    cands.forEach((c, j) => {
      const w = Math.ceil(c.cost / unit);
      // Hòa điểm thì chọn món rẻ hơn.
      const u = c.util - c.cost * 1e-9;
      for (let b = B; b >= w; b--) {
        const v = dp[b - w] + u;
        if (v > next[b] + 1e-12) {
          next[b] = v;
          choice[gi][b] = j;
        }
      }
    });
    dp = next;
  });
  const out: (number | undefined)[] = groups.map(() => undefined);
  let b = B;
  for (let gi = groups.length - 1; gi >= 0; gi--) {
    const j = choice[gi][b];
    if (j >= 0) {
      out[gi] = j;
      b -= Math.ceil(groups[gi][j].cost / unit);
    }
  }
  return out;
}

export function composeCart(plan: Plan, opts: { budget?: number; who: Who; text: string; exclude?: Set<string>; budgetSource?: ComposedCart["budget_source"] }): ComposedCart {
  const exclude = opts.exclude ?? new Set<string>();
  const used = new Set<string>();
  const slots = plan.slots.slice(0, 7);
  const groups: Cand[][] = slots.map((slot) => {
    const qty = slot.qty ?? 1;
    const list = candidates(slot, opts.who, opts.budget ? Math.floor(opts.budget / qty) : undefined, exclude);
    return list.length ? utilities(slot, list, qty) : [];
  });
  // Cùng một món không nằm ở hai vị trí: vị trí sau bỏ món đã có ở vị trí ưu tiên hơn.
  const order = slots.map((s, i) => i).sort((a, b) => slots[a].priority - slots[b].priority);
  const seen = new Set<string>();
  for (const i of order) {
    const rest = groups[i].filter((c) => !seen.has(c.s.p.id));
    // Vị trí người dùng tự thêm ("thêm đèn pin") không bị vị trí khác giành hết món.
    groups[i] = rest.length || !slots[i].ids ? rest : groups[i];
    groups[i].slice(0, 3).forEach((c) => seen.add(c.s.p.id));
  }

  let picks: (number | undefined)[];
  if (opts.budget) picks = optimize(groups, opts.budget);
  else picks = groups.map((g) => (g.length ? g.reduce((bi, c, j) => (c.util > g[bi].util ? j : bi), 0) : undefined));

  // Cùng một món được chọn ở hai vị trí (chỉ xảy ra với vị trí tự thêm): giữ ở vị trí ưu tiên hơn.
  const taken = new Set<string>();
  for (const i of order) {
    const j = picks[i];
    if (j === undefined) continue;
    const id = groups[i][j].s.p.id;
    if (taken.has(id)) picks[i] = undefined;
    else taken.add(id);
  }

  const items: CartItem[] = [];
  const missing: ComposedCart["missing"] = [];
  const shortOf: number[] = [];
  slots.forEach((slot, i) => {
    const g = groups[i];
    const j = picks[i];
    if (j === undefined) {
      if (!g.length) missing.push({ slot: slot.slot, reason: "Chợ Mẫu chưa có món phù hợp" });
      else {
        const cheapest = Math.min(...g.map((c) => c.cost));
        if (slot.priority === 1) shortOf.push(cheapest);
        missing.push({ slot: slot.slot, reason: `Không đủ ngân sách (món rẻ nhất khoảng ${vndShort(cheapest)})` });
      }
      return;
    }
    const chosen = g[j].s.p;
    used.add(chosen.id);
    const qty = slot.qty ?? 1;
    const alts = altsFor(g, j)
      .map((p) => pickOf(p, opts.who, opts.text, [], qty));
    items.push({ ...pickOf(chosen, opts.who, opts.text, slot.why ? [slot.why] : [], qty), slot: slot.slot, alternatives: alts });
  });

  const total = items.reduce((s, it) => s + it.product.price * it.quantity, 0);
  const notes: string[] = [];
  if (opts.budget && shortOf.length) {
    const need = shortOf.reduce((a, b) => a + b, 0) + total - opts.budget;
    notes.push(`Ngân sách hơi thấp để có đủ món cần thiết; thêm khoảng ${vndShort(Math.max(need, 10_000))} sẽ đủ.`);
  }
  if (opts.budget && total < opts.budget * 0.6 && items.length && !shortOf.length) notes.push(`Còn dư ${vndShort(opts.budget - total)}: bấm "Đổi" ở từng món để lên đời món tốt hơn.`);
  const needPick = items.filter((it) => it.missing.length);
  if (needPick.some((it) => WEAR.has(it.product.cat)))
    notes.push(opts.who.profile ? "Vài món cần chọn size mà số đo trong Hồ sơ chưa đủ để đoán – bạn chọn trong giỏ nhé." : "Vài món quần áo / giày cần size: nhập số đo ở Hồ sơ để TuTin chọn giúp, hoặc chọn trong giỏ.");
  else if (needPick.length) notes.push("Vài món cần chọn phân loại (kích cỡ) trong giỏ trước khi đặt.");
  return { need: plan.need, budget: opts.budget, budget_source: opts.budgetSource, items, total, missing, recipient: plan.recipient, notes };
}

/** Hai lựa chọn thay thế: một món rẻ hơn tốt nhất và một món điểm cao hơn. */
function altsFor(g: Cand[], j: number): Product[] {
  const chosen = g[j];
  const others = g.filter((_, k) => k !== j);
  const cheaper = others.filter((c) => c.cost < chosen.cost).sort((a, b) => b.util - a.util)[0];
  const better = others.filter((c) => c !== cheaper && c.s.q > chosen.s.q).sort((a, b) => b.s.q - a.s.q)[0];
  const rest = others.filter((c) => c !== cheaper && c !== better).sort((a, b) => b.util - a.util);
  return [cheaper, better, ...rest].filter(Boolean).slice(0, 3).map((c) => c!.s.p);
}
