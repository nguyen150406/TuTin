import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/lib/db";
import { ban_hang_channel_fees, ban_hang_listings, ban_hang_products } from "@/lib/db/schema";
import { BhError } from "./auth";
import { CHANNEL_KEYS } from "./channels";
import { checkListing, LISTING_CHANNELS } from "./listing-rules";

// Ghi dữ liệu shop dùng chung cho các API và cho agent (Trợ lý AI giao việc): niêm yết, sản phẩm, biểu phí.
// Mọi hàm đều lọc theo account_id của shop đang đăng nhập.

const Version = z.object({ title: z.string().trim().min(5).max(200), description: z.string().max(6000), hashtags: z.array(z.string().max(60)).max(10).default([]) });
export const SaveListingInput = z.object({
  sku: z.string().trim().min(1, "Cần mã SKU").max(60),
  price_vnd: z.number().int().min(0).max(10_000_000_000).nullable(),
  cost_vnd: z.number().int().min(0).max(10_000_000_000).nullable().optional(),
  stock: z.number().int().min(0).max(10_000_000).nullable(),
  image: z.string().max(400_000).nullable().optional(),
  draft: z
    .object({
      product_type: z.string().max(200).default(""),
      brand: z.string().max(100).default(""),
      category: z.string().max(120).default(""),
      description: z.string().max(6000).default(""),
      // partialRecord: chỉ cần các sàn người bán chọn (z.record với khóa enum ở Zod 4 bắt buộc đủ mọi sàn).
      channels: z.partialRecord(z.enum(LISTING_CHANNELS), Version),
    })
    .passthrough(),
});
export type SaveListing = z.infer<typeof SaveListingInput>;

/** Lưu niêm yết (ghi đè theo SKU) và tạo/cập nhật sản phẩm cùng SKU. */
export async function saveListing(db: Db, accountId: string, b: SaveListing) {
  if (b.image && !/^data:image\/(jpeg|png|webp);base64,/.test(b.image)) throw new BhError(400, "anh_sai", "Ảnh không hợp lệ.");
  const versions = Object.values(b.draft.channels);
  if (!versions.length) throw new BhError(400, "thieu_san", "Chưa có phiên bản cho sàn nào.");
  const blocked = versions.find((v) => checkListing(v).blocking);
  if (blocked) throw new BhError(422, "noi_dung_vi_pham", `Nội dung có từ ngữ vi phạm nghiêm trọng (“${blocked.title.slice(0, 40)}…”), cần sửa trước khi lưu.`);
  const title = versions[0].title;
  const now = new Date();
  await db
    .insert(ban_hang_listings)
    .values({ id: randomUUID(), account_id: accountId, sku: b.sku, title, price_vnd: b.price_vnd, stock: b.stock, draft: b.draft, image: b.image ?? null, created_at: now, updated_at: now })
    .onConflictDoUpdate({ target: [ban_hang_listings.account_id, ban_hang_listings.sku], set: { title, price_vnd: b.price_vnd, stock: b.stock, draft: b.draft, image: sql`coalesce(excluded.image, ${ban_hang_listings.image})`, updated_at: now } });
  const name = (b.draft.product_type || title).slice(0, 300);
  await db
    .insert(ban_hang_products)
    .values({ id: randomUUID(), account_id: accountId, sku: b.sku, name, category: b.draft.category || null, price_vnd: b.price_vnd, cost_vnd: b.cost_vnd ?? null, stock: b.stock })
    .onConflictDoUpdate({
      target: [ban_hang_products.account_id, ban_hang_products.sku],
      set: { name, price_vnd: sql`coalesce(excluded.price_vnd, ${ban_hang_products.price_vnd})`, cost_vnd: sql`coalesce(excluded.cost_vnd, ${ban_hang_products.cost_vnd})`, stock: sql`coalesce(excluded.stock, ${ban_hang_products.stock})`, updated_at: now },
    });
  const [row] = await db.select({ id: ban_hang_listings.id }).from(ban_hang_listings).where(and(eq(ban_hang_listings.account_id, accountId), eq(ban_hang_listings.sku, b.sku)));
  return { id: row?.id ?? null, sku: b.sku, title };
}

export type ProductRow = { sku: string; name: string; category: string | null; cost_vnd: number | null; price_vnd: number | null; stock: number | null };

/** Thêm hoặc ghi đè một sản phẩm theo SKU. */
export async function upsertProduct(db: Db, accountId: string, p: ProductRow) {
  const set = { name: p.name, category: p.category ?? null, cost_vnd: p.cost_vnd, price_vnd: p.price_vnd, stock: p.stock, updated_at: sql`now()` };
  await db
    .insert(ban_hang_products)
    .values({ id: randomUUID(), account_id: accountId, sku: p.sku, ...set, updated_at: new Date() })
    .onConflictDoUpdate({ target: [ban_hang_products.account_id, ban_hang_products.sku], set });
}

const pct = z.number().min(0).max(60).nullable();
/** Biểu phí người bán khai cho một sàn – phần trăm dạng 0–60 (vd 12,5 nghĩa là 12,5%). */
export const FeeInput = z.object({
  channel: z.enum(CHANNEL_KEYS),
  commission_pct: pct,
  payment_pct: pct,
  payment_fixed_vnd: z.number().int().min(0).max(1_000_000).nullable(),
  service_pct: pct,
  service_cap_vnd: z.number().int().min(0).max(10_000_000).nullable(),
  seller_pays_shipping: z.boolean().default(false),
});
export type FeeForm = z.infer<typeof FeeInput>;

const toFrac = (x: number | null) => (x == null ? null : x / 100);
const toPct = (x: number | null | undefined) => (x == null ? null : Math.round(x * 100_000) / 1000);

export async function saveFees(db: Db, accountId: string, b: FeeForm) {
  const v = {
    commission_pct: toFrac(b.commission_pct),
    payment_pct: toFrac(b.payment_pct),
    payment_fixed_vnd: b.payment_fixed_vnd,
    service_pct: toFrac(b.service_pct),
    service_cap_vnd: b.service_cap_vnd,
    seller_pays_shipping: b.seller_pays_shipping,
    updated_at: new Date(),
  };
  await db.insert(ban_hang_channel_fees).values({ account_id: accountId, channel: b.channel, ...v }).onConflictDoUpdate({ target: [ban_hang_channel_fees.account_id, ban_hang_channel_fees.channel], set: v });
}

/** Biểu phí đang lưu của một sàn, đổi về dạng phần trăm như FeeInput (chưa khai → mọi trường null). */
export async function loadFeeForm(db: Db, accountId: string, channel: FeeForm["channel"]): Promise<FeeForm> {
  const [r] = await db.select().from(ban_hang_channel_fees).where(and(eq(ban_hang_channel_fees.account_id, accountId), eq(ban_hang_channel_fees.channel, channel)));
  return {
    channel,
    commission_pct: toPct(r?.commission_pct),
    payment_pct: toPct(r?.payment_pct),
    payment_fixed_vnd: r?.payment_fixed_vnd ?? null,
    service_pct: toPct(r?.service_pct),
    service_cap_vnd: r?.service_cap_vnd ?? null,
    seller_pays_shipping: r?.seller_pays_shipping ?? false,
  };
}
