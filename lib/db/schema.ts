import { doublePrecision, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";
import type { CheckEvidence } from "@/lib/agent/ledger";
import type { AnyResult } from "@/lib/schema/check";
import type { CheckEvent } from "@/lib/schema/events";

// Bảng Postgres (SAA-13, docs/02 mục 9). Đổi file này → `pnpm db:generate` để sinh migration trong drizzle/.

export const checks = pgTable(
  "checks",
  {
    id: uuid("id").primaryKey(),
    /** "tiki:279323604", "shopee:123.456:tên người dùng gõ"… – tra cache 24h. */
    cache_key: text("cache_key"),
    mode: text("mode").notNull().default("tham_dinh"),
    input: text("input").notNull(),
    /** Câu trả lời khi được hỏi tên sản phẩm. */
    answer: text("answer"),
    /** running | ask | done | error */
    status: text("status").notNull(),
    verdict: text("verdict"),
    result: jsonb("result").$type<AnyResult>(),
    /** Mọi sự kiện SSE đã phát – dựng lại màn tiến trình / kết quả khi client quay lại. */
    events: jsonb("events").$type<CheckEvent[]>().notNull().default([]),
    /** Nhật ký vòng model (RunOutcome.trace) để xem lại khi đánh giá. */
    trace: jsonb("trace").$type<string[]>(),
    /** Bằng chứng đã đọc cho TryOn (getCheckEvidence, docs/02 mục 14.3). Xóa sau 24 giờ. */
    evidence: jsonb("evidence").$type<CheckEvidence>(),
    duration_ms: integer("duration_ms"),
    rounds: integer("rounds"),
    tokens_in: integer("tokens_in"),
    tokens_out: integer("tokens_out"),
    created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updated_at: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    /** Hết hạn dùng làm cache (24h). Không xóa kết quả: link /r/[id] không được chết. */
    cache_until: timestamp("cache_until", { withTimezone: true }),
  },
  (t) => [index("checks_cache_idx").on(t.cache_key, t.cache_until)],
);

/** Dùng mỗi ngày (giờ Việt Nam) – hạn mức chi DAILY_SPEND_CAP_USD (SAA-46, docs/02 mục 11). */
export const usage_daily = pgTable("usage_daily", {
  /** "2026-12-01" theo giờ Việt Nam. */
  day: text("day").primaryKey(),
  /** Lượt chạy agent (gọi model). */
  checks: integer("checks").notNull().default(0),
  /** Lượt trả từ cache. */
  cached_checks: integer("cached_checks").notNull().default(0),
  tokens_in: integer("tokens_in").notNull().default(0),
  tokens_out: integer("tokens_out").notNull().default(0),
  searches: integer("searches").notNull().default(0),
  /** Chi phí ước tính theo bảng giá trong lib/limits/cost.ts. */
  cost_usd: doublePrecision("cost_usd").notNull().default(0),
  updated_at: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Đếm lượt theo khóa mỗi ngày: "ip:<băm>" (không lưu IP thật) hoặc "code:<mã giám khảo>". */
export const rate_limits = pgTable(
  "rate_limits",
  {
    key: text("key").notNull(),
    day: text("day").notNull(),
    count: integer("count").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.key, t.day] })],
);

/** Một nơi bán được canh giá: URL đọc lại được (Tiki API / trang nhà bán lẻ), không phải Shopee / TikTok. */
export type WatchTarget = { url: string; seller: string; price_vnd?: number };

/** Canh giá (SAA-34, docs/02 mục 10). Email xóa khi watch kết thúc (báo xong / hủy / hết hạn). */
export const watches = pgTable(
  "watches",
  {
    id: uuid("id").primaryKey(),
    check_id: uuid("check_id").notNull(),
    product_name: text("product_name").notNull(),
    /** null sau khi watch kết thúc – email chỉ dùng cho canh giá. */
    email: text("email"),
    target_vnd: integer("target_vnd").notNull(),
    targets: jsonb("targets").$type<WatchTarget[]>().notNull(),
    /** active | hit | cancelled | expired */
    status: text("status").notNull().default("active"),
    cancel_token: text("cancel_token").notNull().unique(),
    last_checked_at: timestamp("last_checked_at", { withTimezone: true }),
    notified_at: timestamp("notified_at", { withTimezone: true }),
    expires_at: timestamp("expires_at", { withTimezone: true }).notNull(),
    created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("watches_status_idx").on(t.status, t.last_checked_at), index("watches_email_idx").on(t.email, t.status)],
);

/**
 * Người thân nhận cảnh báo (Family Guardian – Architecture mục 4.5; Data Strategy mục 7.3, bảng family_links).
 * Không có tài khoản: chủ là một khóa thiết bị ngẫu nhiên (chỉ lưu HMAC). Người nhận phải tự bấm đồng ý (consent).
 * Email người nhận xóa về null khi liên kết bị thu hồi / từ chối.
 */
export const family_links = pgTable(
  "family_links",
  {
    id: uuid("id").primaryKey(),
    owner_hash: text("owner_hash").notNull(),
    /** Tên người dùng muốn người thân thấy trong email ("Mẹ Lan"). */
    owner_label: text("owner_label").notNull(),
    /** Tên gọi người nhận ("Con gái"). */
    recipient_label: text("recipient_label").notNull(),
    recipient_email: text("recipient_email"),
    /** pending | active | revoked | declined */
    status: text("status").notNull().default("pending"),
    /** Phạm vi: chỉ nhận cảnh báo rủi ro (không xem lịch sử). */
    scope: text("scope").notNull().default("risk_alerts"),
    confirm_token: text("confirm_token").notNull().unique(),
    created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    confirmed_at: timestamp("confirmed_at", { withTimezone: true }),
    revoked_at: timestamp("revoked_at", { withTimezone: true }),
  },
  (t) => [index("family_links_owner_idx").on(t.owner_hash, t.status)],
);

/** Nhật ký cảnh báo đã gửi; idempotency_key = băm(link + lượt kiểm) → không gửi trùng. */
export const family_alerts = pgTable(
  "family_alerts",
  {
    id: uuid("id").primaryKey(),
    link_id: uuid("link_id").notNull(),
    check_id: uuid("check_id").notNull(),
    idempotency_key: text("idempotency_key").notNull().unique(),
    /** sending | sent | failed */
    status: text("status").notNull(),
    created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    sent_at: timestamp("sent_at", { withTimezone: true }),
  },
  (t) => [index("family_alerts_link_idx").on(t.link_id, t.created_at)],
);

export type CheckRow = typeof checks.$inferSelect;
export type NewCheckRow = typeof checks.$inferInsert;

/**
 * Yêu cầu trả hàng trên Chợ Mẫu – sàn MÔ PHỎNG (lib/cho-mau). Mỗi máy (khóa thiết bị, chỉ lưu HMAC) có bộ đơn mẫu riêng.
 * Trạng thái (đã gửi → shop xem → shop đồng ý) tính theo thời gian từ created_at, không cần cron.
 */
export const cho_mau_returns = pgTable(
  "cho_mau_returns",
  {
    id: uuid("id").primaryKey(),
    /** Mã hiển thị "TH-482913". */
    code: text("code").notNull().unique(),
    buyer_hash: text("buyer_hash").notNull(),
    order_id: text("order_id").notNull(),
    reason: text("reason").notNull(),
    resolution: text("resolution").notNull(),
    description: text("description").notNull(),
    evidence: jsonb("evidence").$type<string[]>().notNull().default([]),
    /** Lượt kiểm TuTin đã soạn yêu cầu (null = người dùng tự gửi). */
    check_id: uuid("check_id"),
    created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    cancelled_at: timestamp("cancelled_at", { withTimezone: true }),
  },
  (t) => [index("cho_mau_returns_buyer_idx").on(t.buyer_hash, t.order_id)],
);

/** Đơn người dùng tự đặt trên Chợ Mẫu (sàn mô phỏng, không thanh toán thật). Hàng lấy từ data/cho-mau/products.json. */
export const cho_mau_orders = pgTable(
  "cho_mau_orders",
  {
    id: uuid("id").primaryKey(),
    /** Mã hiển thị "CM482913"; mã đơn dùng trong URL / API là chữ thường "cm482913". */
    code: text("code").notNull().unique(),
    buyer_hash: text("buyer_hash").notNull(),
    product_id: text("product_id").notNull(),
    variant: jsonb("variant").$type<[string, string][]>().notNull().default([]),
    quantity: integer("quantity").notNull().default(1),
    /** Đơn giá lúc đặt. */
    price_vnd: integer("price_vnd").notNull(),
    shipping_vnd: integer("shipping_vnd").notNull().default(0),
    discount_vnd: integer("discount_vnd").notNull().default(0),
    shipping_method: text("shipping_method").notNull().default("tieu_chuan"),
    payment_method: text("payment_method").notNull().default("vi_mo_phong"),
    voucher: text("voucher"),
    /** Các đơn cùng một lần thanh toán. */
    checkout_id: text("checkout_id"),
    created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    cancelled_at: timestamp("cancelled_at", { withTimezone: true }),
    cancel_reason: text("cancel_reason"),
    received_at: timestamp("received_at", { withTimezone: true }),
  },
  (t) => [index("cho_mau_orders_buyer_idx").on(t.buyer_hash, t.created_at)],
);
