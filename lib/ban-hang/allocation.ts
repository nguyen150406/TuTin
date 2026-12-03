import type { Line, ShopData } from "./analytics";
import { CHANNELS, type Channel } from "./channels";

// Chia tồn kho giữa các sàn (hàm thuần, kiểm thử được). Kho thật chỉ có một, nhưng mỗi sàn hiện một con số riêng và số
// liệu từ sàn về chậm (người bán nhập file) → không thể cho mọi sàn cùng bán chung một con số mà không bị bán quá.
// Cách an toàn: mỗi sàn một HẠN MỨC. Trợ lý chia lại hạn mức theo tốc độ bán từng sàn để số ngày đủ bán trên các sàn
// bằng nhau: sàn bán chạy không hết hàng sớm trong khi sàn bán chậm ôm hàng.
// - Giữ lại trong kho một phần dự phòng (bán ngoài sàn qua QR MoMo, hàng lỗi, số liệu lệch).
// - Mỗi sàn đang bán giữ tối thiểu `min_per_channel` món để sản phẩm không bị ẩn.
// - Chỉ chia lại khi chênh lệch đủ lớn (tránh bắt người bán sửa số trên sàn liên tục).
// - Số còn lại trên một sàn = hạn mức lúc đặt − số đã bán trên sàn đó kể từ lúc đặt (từ đơn đã nhập).

export const ALLOC_CHANNELS = ["shopee", "tiktok", "lazada", "tiki"] as const satisfies readonly Channel[];
export type AllocChannel = (typeof ALLOC_CHANNELS)[number];
export const isAllocChannel = (c: unknown): c is AllocChannel => (ALLOC_CHANNELS as readonly unknown[]).includes(c);

export type AllocSettings = { auto: boolean; reserve_pct: number; min_per_channel: number; locked_skus: string[]; locked_channels: AllocChannel[] };
export const ALLOC_DEFAULTS: AllocSettings = { auto: true, reserve_pct: 10, min_per_channel: 2, locked_skus: [], locked_channels: [] };
export type AllocRow = { sku: string; channel: AllocChannel; qty: number; set_at: Date };

/** Số ngày dự phòng cho bán ngoài sàn (QR MoMo, kênh khác) khi tính phần giữ lại trong kho. */
const OFF_PLATFORM_DAYS = 7;
/** Chỉ chia lại khi có sàn đang bán còn đủ hàng dưới chừng này ngày (sàn nào cũng còn dư thì không bắt người bán sửa số). */
export const SHORT_COVER_DAYS = 30;
const DAY = 86_400_000;
const counts = (s: Line["status"]) => s === "hoan_thanh" || s === "dang_xu_ly";
const r2 = (n: number) => Math.round(n * 100) / 100;

export type ChannelPlan = {
  channel: AllocChannel;
  name: string;
  /** Món/ngày trên sàn này (60% trung bình 14 ngày + 40% trung bình 28 ngày, như dự báo nhập hàng). */
  velocity: number;
  /** Số đã bán trên sàn kể từ lần đặt hạn mức gần nhất. */
  sold_since: number;
  /** Số còn lại trên sàn hiện giờ (null = chưa từng chia). */
  current: number | null;
  target: number;
  locked: boolean;
  cover_before: number | null;
  cover_after: number | null;
};
export type Move = { from: AllocChannel | null; to: AllocChannel | null; qty: number };
export type ItemPlan = {
  sku: string;
  name: string;
  stock: number;
  reserve: number;
  off_platform_velocity: number;
  locked: boolean;
  channels: ChannelPlan[];
  moves: Move[];
  moved_units: number;
  change: boolean;
  reason: string;
};

const name = (c: AllocChannel | null) => (c ? CHANNELS[c].name : "kho");
const coverText = (q: number, v: number) => (v > 0 ? `đủ ${Math.floor(q / v)} ngày` : "chưa bán được");
/** Số thập phân kiểu Việt (0,8): dấu chấm ở tiếng Việt là phân cách nghìn. */
const num = (n: number) => n.toLocaleString("vi-VN", { maximumFractionDigits: 2 });

/** Chia `total` theo trọng số (phần dư lớn nhất), mọi phần là số nguyên ≥ 0 và tổng đúng bằng `total`. */
export function apportion(total: number, weights: number[]): number[] {
  if (total <= 0 || !weights.length) return weights.map(() => 0);
  const sum = weights.reduce((a, b) => a + b, 0);
  const w = sum > 0 ? weights : weights.map(() => 1);
  const s = sum > 0 ? sum : weights.length;
  const raw = w.map((x) => (total * x) / s);
  const out = raw.map(Math.floor);
  let left = total - out.reduce((a, b) => a + b, 0);
  const order = raw.map((x, i) => [x - Math.floor(x), w[i], i] as const).sort((a, b) => b[0] - a[0] || b[1] - a[1] || a[2] - b[2]);
  for (let k = 0; left > 0; k = (k + 1) % order.length, left--) out[order[k][2]]++;
  return out;
}

/** Ghép bên thừa với bên thiếu thành các lượt chuyển "từ sàn A sang sàn B" (null = kho). */
export function toMoves(before: Map<AllocChannel, number>, after: Map<AllocChannel, number>): Move[] {
  const give: [AllocChannel | null, number][] = [];
  const take: [AllocChannel | null, number][] = [];
  for (const [c, b] of before) {
    const d = (after.get(c) ?? 0) - b;
    if (d < 0) give.push([c, -d]);
    else if (d > 0) take.push([c, d]);
  }
  for (const [c, a] of after) if (!before.has(c) && a > 0) take.push([c, a]);
  const g = give.reduce((s, x) => s + x[1], 0);
  const t = take.reduce((s, x) => s + x[1], 0);
  if (t > g) give.push([null, t - g]);
  if (g > t) take.push([null, g - t]);
  give.sort((a, b) => b[1] - a[1]);
  take.sort((a, b) => b[1] - a[1]);
  const out: Move[] = [];
  let i = 0;
  let j = 0;
  while (i < give.length && j < take.length) {
    const q = Math.min(give[i][1], take[j][1]);
    if (q > 0 && (give[i][0] || take[j][0])) out.push({ from: give[i][0], to: take[j][0], qty: q });
    give[i][1] -= q;
    take[j][1] -= q;
    if (!give[i][1]) i++;
    if (!take[j][1]) j++;
  }
  return out;
}

/** Tốc độ bán từng SKU × sàn trong 28 ngày, số bán ngoài sàn, và các sàn shop đang bán. */
function salesStats(d: ShopData) {
  const end = d.now.getTime() + 1;
  const by = new Map<string, { d14: number; d28: number }>();
  const skuChannels = new Map<string, Set<AllocChannel>>();
  const shopChannels = new Set<AllocChannel>();
  for (const l of d.lines) {
    if (!counts(l.status)) continue;
    const age = end - l.placed_at.getTime();
    if (age < 0 || age > 56 * DAY) continue;
    if (isAllocChannel(l.channel)) {
      shopChannels.add(l.channel);
      if (!skuChannels.has(l.sku)) skuChannels.set(l.sku, new Set());
      skuChannels.get(l.sku)!.add(l.channel);
    }
    if (age > 28 * DAY) continue;
    const key = `${l.sku}|${isAllocChannel(l.channel) ? l.channel : "ngoai_san"}`;
    const e = by.get(key) ?? { d14: 0, d28: 0 };
    e.d28 += l.quantity;
    if (age <= 14 * DAY) e.d14 += l.quantity;
    by.set(key, e);
  }
  const velocity = (sku: string, ch: AllocChannel | "ngoai_san") => {
    const e = by.get(`${sku}|${ch}`);
    return e ? r2(0.6 * (e.d14 / 14) + 0.4 * (e.d28 / 28)) : 0;
  };
  return { velocity, skuChannels, shopChannels };
}

/** Số đã bán trên từng sàn kể từ lúc đặt hạn mức. */
function soldSince(d: ShopData, rows: AllocRow[]) {
  const since = new Map(rows.map((r) => [`${r.sku}|${r.channel}`, r.set_at.getTime()]));
  const sold = new Map<string, number>();
  for (const l of d.lines) {
    if (!counts(l.status) || !isAllocChannel(l.channel)) continue;
    const k = `${l.sku}|${l.channel}`;
    const t = since.get(k);
    if (t == null || l.placed_at.getTime() < t || l.placed_at.getTime() > d.now.getTime()) continue;
    sold.set(k, (sold.get(k) ?? 0) + l.quantity);
  }
  return sold;
}

/** Kế hoạch chia lại tồn kho cho mọi SKU có tồn kho. Không ghi gì: người gọi quyết định áp dụng hay chỉ hiển thị. */
export function planAllocation(d: ShopData, rows: AllocRow[], settings: Partial<AllocSettings> = {}) {
  const s = { ...ALLOC_DEFAULTS, ...settings };
  const { velocity, skuChannels, shopChannels } = salesStats(d);
  const sold = soldSince(d, rows);
  const lockedCh = new Set(s.locked_channels);
  const lockedSku = new Set(s.locked_skus);
  const bySku = new Map<string, AllocRow[]>();
  for (const r of rows) (bySku.get(r.sku) ?? bySku.set(r.sku, []).get(r.sku)!).push(r);
  for (const r of rows) shopChannels.add(r.channel);

  const items: ItemPlan[] = [];
  for (const p of d.products) {
    if (p.stock == null) continue;
    const stock = Math.max(0, p.stock);
    const existing = bySku.get(p.sku) ?? [];
    const chs = new Set<AllocChannel>([...(skuChannels.get(p.sku) ?? []), ...existing.map((r) => r.channel)]);
    if (!chs.size) for (const c of shopChannels) chs.add(c);
    if (!chs.size) continue;
    const list = ALLOC_CHANNELS.filter((c) => chs.has(c));
    const cur = new Map<AllocChannel, number | null>(list.map((c) => [c, null]));
    const soldMap = new Map<AllocChannel, number>();
    for (const r of existing) {
      const n = sold.get(`${p.sku}|${r.channel}`) ?? 0;
      soldMap.set(r.channel, n);
      cur.set(r.channel, Math.max(0, r.qty - n));
    }
    const vOff = velocity(p.sku, "ngoai_san");
    const reserve = Math.min(stock, Math.max(Math.ceil((stock * s.reserve_pct) / 100), Math.ceil(vOff * OFF_PLATFORM_DAYS)));
    const skuLocked = lockedSku.has(p.sku);
    const free = list.filter((c) => !skuLocked && !lockedCh.has(c));
    const fixed = list.filter((c) => !free.includes(c)).reduce((t, c) => t + (cur.get(c) ?? 0), 0);
    const pool = Math.max(0, stock - reserve - fixed);

    // Tối thiểu mỗi sàn (nếu đủ hàng), phần còn lại chia theo tốc độ bán → số ngày đủ bán bằng nhau giữa các sàn.
    const target = new Map<AllocChannel, number>();
    if (free.length) {
      const base = Math.min(s.min_per_channel, Math.floor(pool / free.length));
      const rest = apportion(
        pool - base * free.length,
        free.map((c) => velocity(p.sku, c)),
      );
      free.forEach((c, i) => target.set(c, base + rest[i]));
    }
    for (const c of list) if (!target.has(c)) target.set(c, cur.get(c) ?? 0);

    const before = new Map<AllocChannel, number>();
    const after = new Map<AllocChannel, number>();
    for (const c of free) {
      if (cur.get(c) != null) before.set(c, cur.get(c)!);
      after.set(c, target.get(c)!);
    }
    const moves = toMoves(before, after);
    const diff = free.reduce((t, c) => t + Math.abs(target.get(c)! - (cur.get(c) ?? 0)), 0);
    const firstTime = free.some((c) => cur.get(c) == null);
    const threshold = Math.max(2, Math.ceil(stock * 0.08));
    const starving = free.some((c) => velocity(p.sku, c) > 0 && (cur.get(c) ?? 0) === 0 && target.get(c)! > 0);
    const overListed = diff > 0 && stock - reserve - fixed < free.reduce((t, c) => t + (cur.get(c) ?? 0), 0);
    const short = free.some((c) => velocity(p.sku, c) > 0 && (cur.get(c) ?? 0) / velocity(p.sku, c) < SHORT_COVER_DAYS);
    // Không có món nào phải chuyển (vd kho quá ít, mọi hạn mức đều 0) → không bắt người bán sửa gì.
    const change = !skuLocked && free.length > 0 && moves.length > 0 && (firstTime || starving || overListed || (short && diff / 2 >= threshold));

    const channels: ChannelPlan[] = list.map((c) => {
      const v = velocity(p.sku, c);
      const cb = cur.get(c) ?? null;
      const t = target.get(c)!;
      return { channel: c, name: CHANNELS[c].name, velocity: v, sold_since: soldMap.get(c) ?? 0, current: cb, target: t, locked: !free.includes(c), cover_before: cb != null && v > 0 ? Math.floor(cb / v) : null, cover_after: v > 0 ? Math.floor(t / v) : null };
    });

    let reason: string;
    if (skuLocked) reason = "Bạn đã khóa sản phẩm này – trợ lý không chia lại.";
    else if (!free.length) reason = "Mọi sàn của sản phẩm này đang bị khóa.";
    else if (firstTime) reason = `Chia lần đầu theo tốc độ bán 28 ngày qua, giữ ${reserve} món trong kho dự phòng${vOff > 0 ? " (có bán ngoài sàn qua QR MoMo)" : ""}.`;
    else if (!change) reason = short ? "Các sàn đang đủ hàng tương đương nhau – chưa cần chia lại." : `Sàn nào cũng còn đủ bán trên ${SHORT_COVER_DAYS} ngày – chưa cần chia lại.`;
    else {
      const main = moves.filter((m) => m.from && m.to).sort((a, b) => b.qty - a.qty)[0];
      if (main) {
        const to = channels.find((x) => x.channel === main.to)!;
        const from = channels.find((x) => x.channel === main.from)!;
        reason = `${to.name} bán ${num(to.velocity)} món/ngày nhưng chỉ còn ${to.current ?? 0} món (${coverText(to.current ?? 0, to.velocity)}); ${from.name} bán ${num(from.velocity)} món/ngày còn ${from.current ?? 0} món (${coverText(from.current ?? 0, from.velocity)}).`;
      } else if (moves.some((m) => m.from === null)) reason = `Kho có thêm hàng: chia ${moves.filter((m) => m.from === null).reduce((t, m) => t + m.qty, 0)} món ra các sàn theo tốc độ bán.`;
      else reason = `Kho còn ${stock} món, ít hơn tổng đang mở bán trên các sàn – thu bớt về để không bán quá số hàng có.`;
    }
    const moved = moves.reduce((t, m) => t + m.qty, 0);
    items.push({ sku: p.sku, name: p.name, stock, reserve, off_platform_velocity: vOff, locked: skuLocked, channels, moves: change ? moves : [], moved_units: change ? moved : 0, change, reason });
  }
  items.sort((a, b) => Number(b.change) - Number(a.change) || b.moved_units - a.moved_units);
  const changed = items.filter((i) => i.change);
  return {
    channels: ALLOC_CHANNELS.filter((c) => shopChannels.has(c)).map((c) => ({ channel: c, name: CHANNELS[c].name, locked: lockedCh.has(c) })),
    settings: s,
    method: `Mỗi sàn một hạn mức. Giữ lại ${s.reserve_pct}% tồn kho (hoặc đủ ${OFF_PLATFORM_DAYS} ngày bán ngoài sàn nếu nhiều hơn), mỗi sàn tối thiểu ${s.min_per_channel} món, phần còn lại chia theo tốc độ bán để số ngày đủ bán trên các sàn bằng nhau. Chỉ chia lại khi có sàn còn đủ bán dưới ${SHORT_COVER_DAYS} ngày và lệch từ 8% tồn kho trở lên, hoặc có sàn đang bán mà hết hạn mức.`,
    items,
    summary: { skus: items.length, changed: changed.length, moved_units: changed.reduce((t, i) => t + i.moved_units, 0) },
  };
}
export type AllocPlan = ReturnType<typeof planAllocation>;

/** Lượt chuyển → câu ngắn: "TikTok Shop → Shopee: 15". */
export const moveText = (m: Move) => `${name(m.from)} → ${name(m.to)}: ${m.qty}`;
