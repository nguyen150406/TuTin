import { doublePrecision, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";
import type { CheckEvidence } from "@/lib/agent/ledger";
import type { AnyResult } from "@/lib/schema/check";
import type { CheckEvent } from "@/lib/schema/events";

// Bảng Postgres (SAA-13, docs/02 mục 9). Đổi file này → `pnpm db:generate` để sinh migration trong drizzle/.
// Bảng watches thêm khi làm SAA-34.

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

export type CheckRow = typeof checks.$inferSelect;
export type NewCheckRow = typeof checks.$inferInsert;
