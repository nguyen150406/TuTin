import { CHANNELS, feesFor, type Channel, type FeeSchedule } from "./channels";

// Biểu phí CÓ NGÀY HIỆU LỰC. Sàn đổi phí giữa chừng (vd TikTok Shop đổi phí trả hàng từ 07/12/2026) thì đơn cũ vẫn
// phải tính theo phí cũ, đơn mới theo phí mới — nếu chỉ lưu một mức phí, lãi của cả kỳ sẽ sai.
// Người bán khai các mốc phí (theo trang phí / thông báo của sàn); code chọn bản đúng theo ngày đặt của từng đơn.

export type FeeVersion = FeeSchedule & { effective_from: Date };
export type FeeHistory = Partial<Record<Channel, FeeVersion[]>>;

const DAY = 86_400_000;

/** Gom các bản phí theo sàn, sắp tăng dần theo ngày áp dụng. */
export function toHistory(rows: (FeeSchedule & { channel: string; effective_from: Date | string })[]): FeeHistory {
  const h: FeeHistory = {};
  for (const r of rows) {
    if (!(r.channel in CHANNELS)) continue;
    const ch = r.channel as Channel;
    (h[ch] ??= []).push({ ...r, effective_from: new Date(r.effective_from) });
  }
  for (const v of Object.values(h)) v!.sort((a, b) => a.effective_from.getTime() - b.effective_from.getTime());
  return h;
}

/**
 * Biểu phí áp dụng cho đơn đặt lúc `at`: bản có ngày áp dụng ≤ `at` gần nhất.
 * Đơn đặt trước mọi mốc đã khai → dùng bản sớm nhất (người bán thường chỉ khai mức phí hiện tại một lần).
 */
export function scheduleAt(versions: FeeVersion[] | undefined, at: Date): FeeVersion | null {
  if (!versions?.length) return null;
  let pick = versions[0];
  for (const v of versions) if (v.effective_from.getTime() <= at.getTime()) pick = v;
  return pick;
}

/** Bản phí đang áp dụng hôm nay của mỗi sàn (để hiển thị / tương thích chỗ cũ chỉ dùng một mức phí). */
export function currentSchedules(h: FeeHistory, now: Date): Partial<Record<Channel, FeeSchedule>> {
  const out: Partial<Record<Channel, FeeSchedule>> = {};
  for (const [ch, v] of Object.entries(h) as [Channel, FeeVersion[]][]) {
    const s = scheduleAt(v, now);
    if (s) out[ch] = s;
  }
  return out;
}

type FeeLine = { channel: Channel; placed_at: Date; gross_vnd: number; commission_vnd: number | null; payment_fee_vnd: number | null; service_fee_vnd: number | null; shipping_fee_vnd: number | null };

/**
 * Phí của một dòng hàng (đã bỏ đơn hủy/trả ở chỗ gọi): lấy từ file nếu file có cột phí; không có thì ước tính theo
 * bản phí đúng ngày đặt hàng; không có lịch sử thì dùng `fallback` (một mức phí duy nhất).
 */
export function lineFeesAt(l: FeeLine, history: FeeHistory | undefined, fallback?: FeeSchedule | null) {
  const has = l.commission_vnd != null || l.payment_fee_vnd != null || l.service_fee_vnd != null;
  if (has) {
    const c = l.commission_vnd ?? 0;
    const p = l.payment_fee_vnd ?? 0;
    const s = l.service_fee_vnd ?? 0;
    const sh = l.shipping_fee_vnd ?? 0;
    return { total: c + p + s + sh, commission: c, payment: p, service: s, shipping: sh, estimated: false };
  }
  const sched = scheduleAt(history?.[l.channel], l.placed_at) ?? fallback ?? null;
  if (!sched) return { total: 0, commission: 0, payment: 0, service: 0, shipping: 0, estimated: true };
  const f = feesFor(sched, l.gross_vnd);
  return { total: f.total, commission: f.commission, payment: f.payment, service: f.service, shipping: 0, estimated: true };
}

/** % phí của một biểu phí trên một đơn có giá trị `gross` (phí cố định / trần phí làm % thay đổi theo giá trị đơn). */
export const feeRatePct = (s: FeeSchedule, gross: number) => (gross > 0 ? Math.round((feesFor(s, gross).total / gross) * 1000) / 10 : 0);

export type FeeChange = {
  channel: Channel;
  name: string;
  effective_from: Date;
  /** true = sắp áp dụng; false = vừa áp dụng trong `windowDays` ngày qua. */
  upcoming: boolean;
  days: number;
  before: FeeSchedule;
  after: FeeSchedule;
};

/** Các mốc đổi phí sắp tới hoặc vừa xảy ra trong ±`windowDays` ngày (bỏ mốc đầu tiên của mỗi sàn — đó là mức phí gốc). */
export function feeChanges(h: FeeHistory, now: Date, windowDays = 14): FeeChange[] {
  const out: FeeChange[] = [];
  for (const [ch, v] of Object.entries(h) as [Channel, FeeVersion[]][]) {
    for (let i = 1; i < v.length; i++) {
      const diff = v[i].effective_from.getTime() - now.getTime();
      if (Math.abs(diff) > windowDays * DAY) continue;
      out.push({ channel: ch, name: CHANNELS[ch].name, effective_from: v[i].effective_from, upcoming: diff > 0, days: Math.round(Math.abs(diff) / DAY), before: v[i - 1], after: v[i] });
    }
  }
  return out.sort((a, b) => a.effective_from.getTime() - b.effective_from.getTime());
}
