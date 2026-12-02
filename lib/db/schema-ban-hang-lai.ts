import { bigint, boolean, doublePrecision, index, integer, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { ban_hang_accounts } from "./schema";

// Bảng cho "lãi thật" của Kênh người bán (schema.ts re-export file này để drizzle-kit sinh migration).

/**
 * Các mốc đổi phí của một sàn do người bán khai (vd "TikTok Shop từ 07/12/2026: hoa hồng 9%").
 * Mức phí gốc vẫn nằm trong ban_hang_channel_fees (coi như áp dụng từ trước mọi mốc); đơn đặt từ `effective_from`
 * trở đi tính theo mốc này khi file đơn không có cột phí.
 */
export const ban_hang_fee_versions = pgTable(
  "ban_hang_fee_versions",
  {
    account_id: uuid("account_id")
      .notNull()
      .references(() => ban_hang_accounts.id, { onDelete: "cascade" }),
    channel: text("channel").notNull(),
    /** 0h giờ VN của ngày bắt đầu áp dụng. */
    effective_from: timestamp("effective_from", { withTimezone: true }).notNull(),
    commission_pct: doublePrecision("commission_pct"),
    payment_pct: doublePrecision("payment_pct"),
    payment_fixed_vnd: integer("payment_fixed_vnd"),
    service_pct: doublePrecision("service_pct"),
    service_cap_vnd: integer("service_cap_vnd"),
    seller_pays_shipping: boolean("seller_pays_shipping").notNull().default(false),
    note: text("note"),
    created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.account_id, t.channel, t.effective_from] })],
);

/** Chi phí ngoài phí sàn người bán khai theo kỳ: quảng cáo (theo sàn hoặc chung), vận hành, khác. */
export const ban_hang_costs = pgTable(
  "ban_hang_costs",
  {
    id: uuid("id").primaryKey(),
    account_id: uuid("account_id")
      .notNull()
      .references(() => ban_hang_accounts.id, { onDelete: "cascade" }),
    /** Sàn gắn với khoản chi; null = chi phí chung của shop. */
    channel: text("channel"),
    /** quang_cao | van_hanh | khac */
    kind: text("kind").notNull(),
    period_from: timestamp("period_from", { withTimezone: true }).notNull(),
    period_to: timestamp("period_to", { withTimezone: true }).notNull(),
    amount_vnd: bigint("amount_vnd", { mode: "number" }).notNull(),
    note: text("note"),
    created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("ban_hang_costs_account_idx").on(t.account_id, t.period_to)],
);
