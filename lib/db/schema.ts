import { index, integer, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import type { AnyResult } from "@/lib/schema/check";
import type { CheckEvent } from "@/lib/schema/events";

// Bảng Postgres (SAA-13, docs/02 mục 9). Đổi file này → `pnpm db:generate` để sinh migration trong drizzle/.
// Các bảng watches / usage_daily / rate_limits thêm khi làm SAA-34 / SAA-46.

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

export type CheckRow = typeof checks.$inferSelect;
export type NewCheckRow = typeof checks.$inferInsert;
