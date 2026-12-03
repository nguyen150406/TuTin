import { bigint, boolean, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { ban_hang_accounts } from "./schema";

// Bảng cho phần "chia tồn kho giữa các sàn" và "thu tiền qua MoMo" của Kênh người bán (schema.ts re-export file này).

/**
 * Hạn mức tồn của một SKU trên một sàn: số hàng đang mở bán trên sàn đó tại thời điểm `set_at`.
 * Số còn lại trên sàn = qty − số đã bán trên sàn đó kể từ `set_at` (tính từ đơn đã nhập), nên không cần đọc lại sàn.
 */
export const ban_hang_stock_alloc = pgTable(
  "ban_hang_stock_alloc",
  {
    account_id: uuid("account_id")
      .notNull()
      .references(() => ban_hang_accounts.id, { onDelete: "cascade" }),
    sku: text("sku").notNull(),
    channel: text("channel").notNull(),
    qty: integer("qty").notNull(),
    set_at: timestamp("set_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.account_id, t.sku, t.channel] })],
);

/** Cài đặt trợ lý chia tồn kho của shop. */
export const ban_hang_alloc_settings = pgTable("ban_hang_alloc_settings", {
  account_id: uuid("account_id")
    .primaryKey()
    .references(() => ban_hang_accounts.id, { onDelete: "cascade" }),
  /** Tự chia lại khi có đơn mới / nhập file / theo lịch. Tắt = chỉ đề xuất. */
  auto: boolean("auto").notNull().default(true),
  /** % tồn kho giữ lại trong kho (bán ngoài sàn qua QR MoMo, hàng lỗi, sai lệch số liệu). */
  reserve_pct: integer("reserve_pct").notNull().default(10),
  /** Số tối thiểu để trên mỗi sàn đang bán (giữ sản phẩm không bị ẩn). */
  min_per_channel: integer("min_per_channel").notNull().default(2),
  locked_skus: jsonb("locked_skus").$type<string[]>().notNull().default([]),
  locked_channels: jsonb("locked_channels").$type<string[]>().notNull().default([]),
  updated_at: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Một lần trợ lý chia lại tồn kho: trước / sau từng SKU, lý do, có thể hoàn tác. */
export const ban_hang_alloc_runs = pgTable(
  "ban_hang_alloc_runs",
  {
    id: uuid("id").primaryKey(),
    account_id: uuid("account_id")
      .notNull()
      .references(() => ban_hang_accounts.id, { onDelete: "cascade" }),
    /** tu_dong (sau đơn mới / nhập file) | lich (chạy định kỳ) | tay (người bán bấm) | tro_ly (lệnh cho Trợ lý AI) */
    trigger: text("trigger").notNull(),
    changes: jsonb("changes").$type<AllocChange[]>().notNull(),
    moved_units: integer("moved_units").notNull().default(0),
    created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    undone_at: timestamp("undone_at", { withTimezone: true }),
  },
  (t) => [index("ban_hang_alloc_runs_account_idx").on(t.account_id, t.created_at)],
);

export type AllocChange = {
  sku: string;
  name: string;
  /** Số còn lại trên từng sàn lúc chia (trước) và số mới đặt (sau). */
  before: Record<string, number>;
  after: Record<string, number>;
  moves: { from: string | null; to: string | null; qty: number }[];
  reason: string;
};

/**
 * Yêu cầu thanh toán MoMo người bán tạo cho một đơn bán ngoài sàn (Facebook, Zalo, tại chỗ).
 * Khi MoMo báo đã trả (IPN, hoặc hỏi lại trạng thái) → ghi đơn vào kênh "momo", trừ tồn kho.
 */
export const ban_hang_momo_payments = pgTable(
  "ban_hang_momo_payments",
  {
    id: uuid("id").primaryKey(),
    account_id: uuid("account_id")
      .notNull()
      .references(() => ban_hang_accounts.id, { onDelete: "cascade" }),
    /** orderId gửi MoMo (duy nhất toàn hệ thống), cũng là mã đơn trong kênh QR MoMo. */
    order_id: text("order_id").notNull().unique(),
    request_id: text("request_id").notNull(),
    amount_vnd: bigint("amount_vnd", { mode: "number" }).notNull(),
    items: jsonb("items").$type<{ sku: string; name: string; quantity: number; unit_price_vnd: number }[]>().notNull(),
    note: text("note"),
    pay_url: text("pay_url"),
    qr_data: text("qr_data"),
    deeplink: text("deeplink"),
    /** cho_thanh_toan | da_thanh_toan | that_bai */
    status: text("status").notNull().default("cho_thanh_toan"),
    result_code: integer("result_code"),
    message: text("message"),
    trans_id: text("trans_id"),
    pay_type: text("pay_type"),
    /** sandbox | production (theo cấu hình lúc tạo). */
    env: text("env").notNull(),
    created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    paid_at: timestamp("paid_at", { withTimezone: true }),
  },
  (t) => [index("ban_hang_momo_payments_account_idx").on(t.account_id, t.created_at)],
);
