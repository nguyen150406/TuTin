import { bigint, doublePrecision, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { ban_hang_accounts } from "./schema";

// Bảng cho phần "kho xuất nhập" và "nguồn hàng" của Kênh người bán (schema.ts re-export file này).
// Tồn kho của sản phẩm (ban_hang_products.stock) là số hiện tại; mỗi phiếu nhập/xuất ghi lại vì sao nó đổi (thẻ kho).

/** Nhà cung cấp / xưởng / lò mà shop lấy hàng. */
export const ban_hang_suppliers = pgTable(
  "ban_hang_suppliers",
  {
    id: uuid("id").primaryKey(),
    account_id: uuid("account_id")
      .notNull()
      .references(() => ban_hang_accounts.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** Nơi lấy hàng (vd "Bát Tràng, Gia Lâm, Hà Nội"). */
    region: text("region"),
    contact: text("contact"),
    note: text("note"),
    created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("ban_hang_suppliers_name_idx").on(t.account_id, t.name)],
);

/** Báo giá của một nhà cung cấp cho một SKU. Nhiều dòng theo thời gian = lịch sử giá; dòng mới nhất là giá hiện hành. */
export const ban_hang_supplier_quotes = pgTable(
  "ban_hang_supplier_quotes",
  {
    id: uuid("id").primaryKey(),
    account_id: uuid("account_id")
      .notNull()
      .references(() => ban_hang_accounts.id, { onDelete: "cascade" }),
    supplier_id: uuid("supplier_id")
      .notNull()
      .references(() => ban_hang_suppliers.id, { onDelete: "cascade" }),
    sku: text("sku").notNull(),
    unit_cost_vnd: bigint("unit_cost_vnd", { mode: "number" }).notNull(),
    /** Phí vận chuyển về kho chia trên mỗi món. */
    ship_per_unit_vnd: bigint("ship_per_unit_vnd", { mode: "number" }).notNull().default(0),
    /** Số lượng tối thiểu mỗi lần đặt. */
    moq: integer("moq").notNull().default(1),
    /** Số ngày từ lúc đặt đến khi hàng về kho (nhà cung cấp hứa). */
    lead_days: integer("lead_days").notNull(),
    /** Tỉ lệ hàng lỗi / vỡ nhà cung cấp chấp nhận (%), dùng khi chưa có lịch sử nhập thực tế. */
    defect_pct: doublePrecision("defect_pct").notNull().default(0),
    note: text("note"),
    quoted_at: timestamp("quoted_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("ban_hang_supplier_quotes_sku_idx").on(t.account_id, t.sku, t.quoted_at)],
);

/**
 * Phiếu kho. kind: nhap (mua hàng / nhận trả) | xuat (hàng hỏng, trả nhà cung cấp, mẫu tặng, bán lẻ ngoài sàn…) | kiem_ke (chỉnh theo đếm thực tế).
 * status: cho_hang (đã đặt, chưa về – chưa cộng tồn) | da_nhan (đã nhập kho) | da_xuat | da_kiem | da_huy (hoàn tác).
 */
export const ban_hang_stock_docs = pgTable(
  "ban_hang_stock_docs",
  {
    id: uuid("id").primaryKey(),
    account_id: uuid("account_id")
      .notNull()
      .references(() => ban_hang_accounts.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    kind: text("kind").notNull(),
    status: text("status").notNull(),
    supplier_id: uuid("supplier_id").references(() => ban_hang_suppliers.id, { onDelete: "set null" }),
    reason: text("reason"),
    note: text("note"),
    total_vnd: bigint("total_vnd", { mode: "number" }).notNull().default(0),
    /** Tồn kho + giá vốn từng SKU trước/sau khi phiếu vào sổ – để hoàn tác đúng. */
    applied: jsonb("applied").$type<StockApplied[]>(),
    /** nguoi_ban | tro_ly | mau (dữ liệu shop mẫu) */
    source: text("source").notNull().default("nguoi_ban"),
    ordered_at: timestamp("ordered_at", { withTimezone: true }),
    /** Ngày dự kiến hàng về (phiếu đặt hàng). */
    expected_at: timestamp("expected_at", { withTimezone: true }),
    /** Ngày hàng thực sự vào / ra kho. */
    posted_at: timestamp("posted_at", { withTimezone: true }),
    created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("ban_hang_stock_docs_code_idx").on(t.account_id, t.code), index("ban_hang_stock_docs_time_idx").on(t.account_id, t.created_at)],
);

/** Dòng của phiếu kho. qty có dấu: + vào kho, − ra kho (số thực sự đổi tồn; hàng vỡ khi nhận không cộng). */
export const ban_hang_stock_moves = pgTable(
  "ban_hang_stock_moves",
  {
    id: uuid("id").primaryKey(),
    account_id: uuid("account_id")
      .notNull()
      .references(() => ban_hang_accounts.id, { onDelete: "cascade" }),
    doc_id: uuid("doc_id")
      .notNull()
      .references(() => ban_hang_stock_docs.id, { onDelete: "cascade" }),
    sku: text("sku").notNull(),
    /** Phiếu nhập: số đã đặt. */
    qty_ordered: integer("qty_ordered").notNull().default(0),
    /** Phiếu nhập: số vỡ / lỗi khi nhận (không vào kho). */
    qty_defect: integer("qty_defect").notNull().default(0),
    qty: integer("qty").notNull(),
    unit_cost_vnd: bigint("unit_cost_vnd", { mode: "number" }),
  },
  (t) => [index("ban_hang_stock_moves_sku_idx").on(t.account_id, t.sku), index("ban_hang_stock_moves_doc_idx").on(t.doc_id)],
);

export type StockApplied = { sku: string; stock_before: number; stock_after: number; cost_before: number | null; cost_after: number | null };
