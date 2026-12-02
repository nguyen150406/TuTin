import { createHmac, randomInt, randomUUID } from "node:crypto";
import { and, count, desc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/lib/db";
import { cho_mau_orders, cho_mau_returns } from "@/lib/db/schema";
import { listSampleOrders, orderFromRow, REASONS, RESOLUTIONS, type Order, type OrderRow, type Reason, type Resolution } from "./catalog";
import { productById } from "./products";

// "API của sàn" Chợ Mẫu (mô phỏng): đọc đơn, tạo / hủy yêu cầu trả hàng, xem trạng thái.
// Đây là hợp đồng mà một sàn thật cần mở để TuTin làm thay người mua; logic xác định, không giao cho LLM.
// Người mua = khóa thiết bị (localStorage), server chỉ lưu HMAC.

export const BuyerKey = z.string().regex(/^[a-f0-9]{32,64}$/i);
export const MAX_RETURNS_PER_BUYER = 30;
export const MAX_ORDERS_PER_BUYER = 50;
/** Sàn mô phỏng: shop "phản hồi" sau các mốc này kể từ lúc gửi. */
export const REVIEW_AFTER_MS = 60_000;
export const ACCEPT_AFTER_MS = 180_000;
/** Shop đồng ý rồi: người mua có ngần này ngày để gửi hàng trả. */
export const SHIP_BACK_DAYS = 3;

export type ReturnRow = {
  id: string;
  code: string;
  buyer_hash: string;
  order_id: string;
  reason: Reason;
  resolution: Resolution;
  description: string;
  evidence: string[];
  check_id: string | null;
  created_at: Date;
  cancelled_at: Date | null;
};

export interface ChoMauStore {
  /** Đơn tự đặt; false = trùng mã (gọi lại với mã khác). */
  createOrder(o: OrderRow): Promise<boolean>;
  ordersByBuyer(buyerHash: string): Promise<OrderRow[]>;
  create(r: ReturnRow): Promise<void>;
  byBuyer(buyerHash: string): Promise<ReturnRow[]>;
  cancel(id: string, at: Date): Promise<void>;
  countByBuyer(buyerHash: string): Promise<number>;
}

export class ChoMauError extends Error {
  constructor(
    message: string,
    readonly code: "khong_thay" | "qua_han" | "da_co_yeu_cau" | "qua_nhieu" | "khong_hop_le",
    readonly status: number,
  ) {
    super(message);
  }
}

export const buyerHash = (key: string, secret: string) => createHmac("sha256", secret).update(`cho-mau:${key.toLowerCase()}`).digest("hex");

export type StatusStep = { code: "da_gui" | "dang_xem" | "dong_y"; label: string; at: string };
export type ReturnView = {
  id: string;
  code: string;
  order_id: string;
  reason: Reason;
  reason_label: string;
  resolution: Resolution;
  resolution_label: string;
  description: string;
  evidence: string[];
  by_tutin: boolean;
  created_at: string;
  status: "da_gui" | "dang_xem" | "dong_y" | "da_huy";
  status_label: string;
  steps: StatusStep[];
};

const fmtDm = (d: Date) => new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit" }).format(d);

/** Dòng thời gian của yêu cầu, tính theo thời gian đã trôi (sàn mô phỏng tự "phản hồi"). */
export function viewReturn(r: ReturnRow, now: Date): ReturnView {
  const t0 = r.created_at.getTime();
  const all: StatusStep[] = [
    { code: "da_gui", label: "Đã gửi yêu cầu trả hàng", at: new Date(t0).toISOString() },
    { code: "dang_xem", label: "Shop đang xem xét", at: new Date(t0 + REVIEW_AFTER_MS).toISOString() },
    {
      code: "dong_y",
      label: `${r.resolution === "doi_hang" ? "Shop đồng ý đổi hàng" : "Shop đồng ý trả hàng, hoàn tiền"} – gửi hàng trả trước ${fmtDm(new Date(t0 + ACCEPT_AFTER_MS + SHIP_BACK_DAYS * 86_400_000))}`,
      at: new Date(t0 + ACCEPT_AFTER_MS).toISOString(),
    },
  ];
  const steps = r.cancelled_at ? all.filter((s) => Date.parse(s.at) <= r.cancelled_at!.getTime()) : all.filter((s) => Date.parse(s.at) <= now.getTime());
  const last = steps.at(-1)!;
  return {
    id: r.id,
    code: r.code,
    order_id: r.order_id,
    reason: r.reason,
    reason_label: REASONS[r.reason],
    resolution: r.resolution,
    resolution_label: RESOLUTIONS[r.resolution],
    description: r.description,
    evidence: r.evidence,
    by_tutin: Boolean(r.check_id),
    created_at: r.created_at.toISOString(),
    status: r.cancelled_at ? "da_huy" : last.code,
    status_label: r.cancelled_at ? "Đã hủy yêu cầu" : last.label,
    steps,
  };
}

export type OrderView = Order & { return?: ReturnView };

const active = (r: ReturnRow) => !r.cancelled_at;

export type ChoMauDeps = { store: ChoMauStore; secret: string; now?: () => Date };

/** Đơn của người mua (tự đặt, mới nhất trước, rồi đơn mẫu) kèm yêu cầu trả hàng gần nhất (nếu có). */
export async function listOrderViews(buyerKey: string, d: ChoMauDeps): Promise<OrderView[]> {
  const now = (d.now ?? (() => new Date()))();
  const hash = buyerHash(buyerKey, d.secret);
  const [own, rows] = await Promise.all([d.store.ordersByBuyer(hash), d.store.byBuyer(hash)]);
  return [...own.map((o) => orderFromRow(o, now)), ...listSampleOrders(now)].map((o) => {
    const r = rows.find((x) => x.order_id === o.id && active(x)) ?? rows.find((x) => x.order_id === o.id);
    return { ...o, return: r ? viewReturn(r, now) : undefined };
  });
}

export async function getOrderView(buyerKey: string, orderId: string, d: ChoMauDeps): Promise<OrderView | undefined> {
  return (await listOrderViews(buyerKey, d)).find((o) => o.id === orderId);
}

export const CreateOrder = z.object({
  buyer_key: BuyerKey,
  product_id: z.string().regex(/^\d{1,12}$/),
  /** Phân loại đã chọn: { "Màu sắc": "Đen", "Size": "L" }. */
  options: z.record(z.string().max(60), z.string().max(80)).default({}),
});
export type CreateOrder = z.infer<typeof CreateOrder>;

/** Đặt hàng (mô phỏng): không thanh toán, sàn "giao ngay" để người dùng thử đổi trả. */
export async function createOrder(input: CreateOrder, d: ChoMauDeps): Promise<Order> {
  const now = (d.now ?? (() => new Date()))();
  const p = productById(input.product_id);
  if (!p) throw new ChoMauError("Không tìm thấy sản phẩm", "khong_thay", 404);
  const variant: [string, string][] = [];
  for (const opt of p.options) {
    const v = input.options[opt.name];
    if (!v) throw new ChoMauError(`Bạn chưa chọn ${opt.name.toLowerCase()}`, "khong_hop_le", 400);
    if (!opt.values.some((x) => x.label === v)) throw new ChoMauError(`${opt.name} "${v}" không có trong sản phẩm này`, "khong_hop_le", 400);
    variant.push([opt.name, v]);
  }
  const hash = buyerHash(input.buyer_key, d.secret);
  if ((await d.store.ordersByBuyer(hash)).length >= MAX_ORDERS_PER_BUYER) throw new ChoMauError("Máy này đã đặt quá nhiều đơn thử", "qua_nhieu", 429);
  for (let i = 0; i < 5; i++) {
    const row: OrderRow = { id: randomUUID(), code: `CM${randomInt(100_000, 1_000_000)}`, buyer_hash: hash, product_id: p.id, variant, price_vnd: p.price, created_at: now };
    if (await d.store.createOrder(row)) return orderFromRow(row, now);
  }
  throw new Error("cho_mau: không tạo được mã đơn");
}

export const CreateReturn = z.object({
  buyer_key: BuyerKey,
  order_id: z.string().min(1).max(20),
  reason: z.enum(Object.keys(REASONS) as [Reason, ...Reason[]]),
  resolution: z.enum(Object.keys(RESOLUTIONS) as [Resolution, ...Resolution[]]),
  description: z.string().trim().min(10).max(1500),
  evidence: z.array(z.string().trim().min(1).max(120)).max(8).default([]),
  check_id: z.uuid().optional(),
});
export type CreateReturn = z.infer<typeof CreateReturn>;

export async function createReturn(input: CreateReturn, d: ChoMauDeps): Promise<ReturnView> {
  const now = (d.now ?? (() => new Date()))();
  const hash = buyerHash(input.buyer_key, d.secret);
  const order = await getOrderView(input.buyer_key, input.order_id, d);
  if (!order) throw new ChoMauError("Không tìm thấy đơn hàng", "khong_thay", 404);
  if (!order.returnable) throw new ChoMauError("Đơn này đã quá hạn gửi yêu cầu trả hàng", "qua_han", 409);
  if (order.return && order.return.status !== "da_huy") throw new ChoMauError(`Đơn này đã có yêu cầu ${order.return.code}`, "da_co_yeu_cau", 409);
  if ((await d.store.countByBuyer(hash)) >= MAX_RETURNS_PER_BUYER) throw new ChoMauError("Máy này đã gửi quá nhiều yêu cầu thử", "qua_nhieu", 429);
  const row: ReturnRow = {
    id: randomUUID(),
    code: `TH-${randomInt(100_000, 1_000_000)}`,
    buyer_hash: hash,
    order_id: order.id,
    reason: input.reason,
    resolution: input.resolution,
    description: input.description,
    evidence: input.evidence,
    check_id: input.check_id ?? null,
    created_at: now,
    cancelled_at: null,
  };
  await d.store.create(row);
  return viewReturn(row, now);
}

export async function cancelReturn(buyerKey: string, returnId: string, d: ChoMauDeps): Promise<ReturnView> {
  const now = (d.now ?? (() => new Date()))();
  const rows = await d.store.byBuyer(buyerHash(buyerKey, d.secret));
  const r = rows.find((x) => x.id === returnId);
  if (!r) throw new ChoMauError("Không tìm thấy yêu cầu", "khong_thay", 404);
  if (r.cancelled_at) return viewReturn(r, now);
  if (viewReturn(r, now).status === "dong_y") throw new ChoMauError("Shop đã đồng ý, không hủy được nữa", "khong_hop_le", 409);
  await d.store.cancel(r.id, now);
  return viewReturn({ ...r, cancelled_at: now }, now);
}

export function memoryChoMauStore(): ChoMauStore {
  const rows: ReturnRow[] = [];
  const orders: OrderRow[] = [];
  return {
    async createOrder(o) {
      if (orders.some((x) => x.code === o.code)) return false;
      orders.push({ ...o });
      return true;
    },
    async ordersByBuyer(h) {
      return orders.filter((o) => o.buyer_hash === h).sort((a, b) => b.created_at.getTime() - a.created_at.getTime()).map((o) => ({ ...o }));
    },
    async create(r) {
      rows.push({ ...r });
    },
    async byBuyer(h) {
      return rows.filter((r) => r.buyer_hash === h).sort((a, b) => b.created_at.getTime() - a.created_at.getTime()).map((r) => ({ ...r }));
    },
    async cancel(id, at) {
      const r = rows.find((x) => x.id === id);
      if (r) r.cancelled_at = at;
    },
    async countByBuyer(h) {
      return rows.filter((r) => r.buyer_hash === h).length;
    },
  };
}

export function dbChoMauStore(db: Db): ChoMauStore {
  return {
    async createOrder(o) {
      const r = await db.insert(cho_mau_orders).values(o).onConflictDoNothing({ target: cho_mau_orders.code }).returning({ id: cho_mau_orders.id });
      return r.length > 0;
    },
    async ordersByBuyer(h) {
      return db.select().from(cho_mau_orders).where(eq(cho_mau_orders.buyer_hash, h)).orderBy(desc(cho_mau_orders.created_at)).limit(MAX_ORDERS_PER_BUYER);
    },
    async create(r) {
      await db.insert(cho_mau_returns).values(r);
    },
    async byBuyer(h) {
      const rows = await db.select().from(cho_mau_returns).where(eq(cho_mau_returns.buyer_hash, h)).orderBy(desc(cho_mau_returns.created_at)).limit(100);
      return rows.map((r) => ({ ...r, reason: r.reason as Reason, resolution: r.resolution as Resolution }));
    },
    async cancel(id, at) {
      await db.update(cho_mau_returns).set({ cancelled_at: at }).where(and(eq(cho_mau_returns.id, id), isNull(cho_mau_returns.cancelled_at)));
    },
    async countByBuyer(h) {
      const [r] = await db.select({ n: count() }).from(cho_mau_returns).where(eq(cho_mau_returns.buyer_hash, h));
      return Number(r?.n ?? 0);
    },
  };
}
