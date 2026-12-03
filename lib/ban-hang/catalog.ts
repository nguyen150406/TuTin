import { and, eq, sql } from "drizzle-orm";
import type { Db } from "@/lib/db";
import { ban_hang_listings, ban_hang_products } from "@/lib/db/schema";
import { inventoryForecast, loadShopData, productPerformance } from "./analytics";
import { BhError } from "./auth";

// Danh mục sản phẩm cho trang "Sản phẩm": MỌI sản phẩm của shop (kể cả chưa bán được), kèm ảnh, tồn kho, bán 30 ngày.
// Ảnh không gửi kèm danh sách (data URL nặng) mà qua /api/ban-hang/san-pham/anh?sku=…&v=… (trình duyệt tự cache theo v).

/** Ảnh sản phẩm: ảnh người bán tải lên (data URL) hoặc link https lấy từ file sản phẩm của sàn. */
export const IMAGE_DATA_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
export const IMAGE_MAX_CHARS = 400_000;
export const isHttpsImage = (s: string) => /^https:\/\/[^\s"'<>]{4,1000}$/.test(s);
/** Ảnh có sẵn của shop mẫu (public/ban-hang/demo/...). */
export const isDemoImage = (s: string) => /^\/ban-hang\/demo\/[a-z0-9/_-]{1,120}\.(jpg|png|webp)$/.test(s);

type ImgSrc = { has: boolean; updated_at: Date };
const imageUrl = (sku: string, src: ImgSrc | null) => (src ? `/api/ban-hang/san-pham/anh?sku=${encodeURIComponent(sku)}&v=${new Date(src.updated_at).getTime()}` : null);

/** Nguồn ảnh theo SKU: ảnh riêng của sản phẩm và ảnh của bản niêm yết (dùng khi chưa có ảnh riêng). */
async function imageSources(db: Db, accountId: string) {
  const [imgRows, listingRows] = await Promise.all([
    db
      .select({ sku: ban_hang_products.sku, has: sql<boolean>`${ban_hang_products.image_url} is not null`, updated_at: ban_hang_products.updated_at })
      .from(ban_hang_products)
      .where(eq(ban_hang_products.account_id, accountId)),
    db
      .select({ sku: ban_hang_listings.sku, has: sql<boolean>`${ban_hang_listings.image} is not null`, updated_at: ban_hang_listings.updated_at })
      .from(ban_hang_listings)
      .where(eq(ban_hang_listings.account_id, accountId)),
  ]);
  const own = new Map(imgRows.map((r) => [r.sku, r]));
  const listed = new Map(listingRows.map((r) => [r.sku, r]));
  const pick = (sku: string): ImgSrc | null => {
    const o = own.get(sku);
    const l = listed.get(sku);
    return o?.has ? o : l?.has ? l : null;
  };
  return { own, listed, pick };
}

/** sku → link ảnh nhỏ (chỉ những SKU có ảnh), để các bảng tổng quan / tồn kho hiện ảnh kèm tên. */
export async function productImageUrls(db: Db, accountId: string): Promise<Record<string, string>> {
  const { own, listed, pick } = await imageSources(db, accountId);
  const out: Record<string, string> = {};
  for (const sku of new Set([...own.keys(), ...listed.keys()])) {
    const url = imageUrl(sku, pick(sku));
    if (url) out[sku] = url;
  }
  return out;
}

export async function productCatalog(db: Db, accountId: string, opts: { days?: number; now?: Date } = {}) {
  const days = opts.days ?? 30;
  const [data, { own, listed, pick }] = await Promise.all([loadShopData(db, accountId, { days: Math.max(61, days + 1), now: opts.now }), imageSources(db, accountId)]);
  const perf = new Map(productPerformance(data, { days, limit: 100_000 }).items.map((p) => [p.sku, p]));
  const inv = new Map(inventoryForecast(data).items.map((i) => [i.sku, i]));
  const items = data.products.map((p) => {
    const s = perf.get(p.sku);
    const i = inv.get(p.sku);
    const o = own.get(p.sku);
    const l = listed.get(p.sku);
    const src = pick(p.sku);
    return {
      sku: p.sku,
      name: p.name,
      category: p.category,
      price_vnd: p.price_vnd,
      cost_vnd: p.cost_vnd,
      stock: p.stock,
      image: imageUrl(p.sku, src),
      /** Ảnh riêng của sản phẩm (xóa được); false = chưa có hoặc chỉ mượn ảnh từ bản niêm yết. */
      own_image: Boolean(o?.has),
      has_listing: Boolean(l),
      units: s?.units ?? 0,
      revenue_vnd: s?.revenue_vnd ?? 0,
      profit_vnd: s ? s.profit_vnd : null,
      margin_pct: s ? s.margin_pct : null,
      return_rate_pct: s?.return_rate_pct ?? null,
      growth_pct: s?.growth_pct ?? null,
      channels: s?.by_channel.map((b) => ({ channel: b.channel, name: b.name, units: b.units })) ?? [],
      status: i?.status ?? "khong_ban",
      status_label: i?.status_label ?? "Không bán được",
      velocity_per_day: i?.velocity_per_day ?? 0,
      days_of_cover: i?.days_of_cover ?? null,
      reorder_qty: i?.reorder_qty ?? 0,
    };
  });
  items.sort((a, b) => b.revenue_vnd - a.revenue_vnd || a.name.localeCompare(b.name, "vi"));
  return { days, items, categories: [...new Set(items.map((x) => x.category).filter((c): c is string => Boolean(c)))].sort((a, b) => a.localeCompare(b, "vi")) };
}

/** Ảnh để trả cho trình duyệt: ảnh riêng của sản phẩm, không có thì ảnh của bản niêm yết cùng SKU. */
export async function productImage(db: Db, accountId: string, sku: string): Promise<string | null> {
  const [p] = await db
    .select({ img: ban_hang_products.image_url })
    .from(ban_hang_products)
    .where(and(eq(ban_hang_products.account_id, accountId), eq(ban_hang_products.sku, sku)))
    .limit(1);
  if (p?.img) return p.img;
  const [l] = await db
    .select({ img: ban_hang_listings.image })
    .from(ban_hang_listings)
    .where(and(eq(ban_hang_listings.account_id, accountId), eq(ban_hang_listings.sku, sku)))
    .limit(1);
  return l?.img ?? null;
}

/** Đặt (data URL / link https) hoặc xóa (null) ảnh riêng của một sản phẩm. */
export async function setProductImage(db: Db, accountId: string, sku: string, image: string | null) {
  if (image != null && !(image.length <= IMAGE_MAX_CHARS && IMAGE_DATA_RE.test(image)) && !isHttpsImage(image)) throw new BhError(400, "anh_sai", "Ảnh không hợp lệ (cần JPG, PNG hoặc WebP dưới 300KB).");
  const r = await db
    .update(ban_hang_products)
    .set({ image_url: image, updated_at: new Date() })
    .where(and(eq(ban_hang_products.account_id, accountId), eq(ban_hang_products.sku, sku)))
    .returning({ sku: ban_hang_products.sku });
  if (!r.length) throw new BhError(404, "khong_thay", "Không tìm thấy sản phẩm này.");
}
