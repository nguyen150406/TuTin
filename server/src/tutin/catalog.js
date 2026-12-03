// Đưa hàng của Chợ Mẫu (781 món thật lấy từ dữ liệu công khai Tiki, kèm trong engine TuTin) vào MongoDB của TrustMart,
// để trợ lý TuTin tìm / soạn giỏ trên đúng những món người mua thấy và đặt được ở TrustMart.
// - Mã ổn định: Product.sku = Listing.code = "CM-<id>"; shop hư cấu Seller.code = "CM-SHOP-<slug>". Chạy lại nhiều lần không nhân bản.
// - Người bán thật KHÔNG xuất hiện: mỗi món gán một shop hư cấu (shopFor của TuTin). Ảnh dùng thẳng CDN Tiki, ghi nguồn.
// - Tồn kho chỉ đặt lúc tạo ($setOnInsert) để đơn đã đặt không bị "hồi" kho mỗi lần khởi động.
import { Category, Listing, Product, Review, Seller } from '../models/index.js';
import { norm } from '../utils/text.js';
import { viKeywords } from '../seed/glossary.js';
import { CATEGORIES as CM_CATS, PRODUCTS, PRODUCTS_FETCHED_AT, imgUrl, shopFor, slugify } from './engine.mjs';

export const CM_PREFIX = 'CM-';
export const cmCode = (id) => `${CM_PREFIX}${id}`;
/** "CM-279379520" -> "279379520"; anything else -> undefined. */
export const cmIdOf = (code) => (typeof code === 'string' && /^CM-\d{1,12}$/.test(code) ? code.slice(3) : undefined);

/** Danh mục Chợ Mẫu -> danh mục TrustMart (gộp vào 8 danh mục sẵn có, thêm 7 danh mục mới cho phần còn lại). */
export const CAT_MAP = {
  'dien-thoai': 'phones-tablets', 'am-thanh': 'audio', 'phu-kien-so': 'computing', laptop: 'computing',
  'nha-bep': 'home-kitchen', 'gia-dung': 'home-appliances', 'lam-dep': 'beauty', 'cham-soc-ca-nhan': 'beauty',
  'thoi-trang': 'fashion', 'giay-dep': 'fashion', 'phu-kien-thoi-trang': 'fashion', 'tui-xach': 'fashion', 'balo-tui': 'fashion', 'dong-ho': 'fashion',
  'thu-cung': 'pets',
  'the-thao': 'sports-outdoor', gym: 'sports-outdoor', 'da-ngoai': 'sports-outdoor',
  'me-be': 'mom-baby', 'do-choi': 'mom-baby',
  'noi-that': 'home-living', 'trang-tri': 'home-living', 'nha-tam': 'home-living',
  'van-phong-pham': 'stationery', 'suc-khoe': 'health', 'an-vat': 'snacks-gifts', 'phu-kien-xe': 'auto-moto',
};
export const NEW_CATEGORIES = [
  { slug: 'sports-outdoor', name: 'Thể thao & dã ngoại', icon: 'dumbbell', description: 'Đồ tập, gym, yoga, cắm trại', order: 9 },
  { slug: 'mom-baby', name: 'Mẹ, bé & đồ chơi', icon: 'baby', description: 'Đồ cho bé, đồ chơi', order: 10 },
  { slug: 'home-living', name: 'Nội thất & trang trí', icon: 'lamp', description: 'Phòng ngủ, đèn, nhà tắm', order: 11 },
  { slug: 'stationery', name: 'Văn phòng phẩm', icon: 'pencil', description: 'Bút, vở, dụng cụ học tập', order: 12 },
  { slug: 'health', name: 'Sức khỏe', icon: 'heart-pulse', description: 'Thiết bị và đồ chăm sóc sức khỏe', order: 13 },
  { slug: 'snacks-gifts', name: 'Đồ ăn vặt & quà', icon: 'gift', description: 'Bánh kẹo, đồ ăn vặt, quà tặng', order: 14 },
  { slug: 'auto-moto', name: 'Phụ kiện xe', icon: 'bike', description: 'Phụ kiện xe máy, ô tô, xe đạp', order: 15 },
];

const hash = (s) => [...String(s)].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) % 1_000_003, 7);
const SOURCE = `Chợ Mẫu – dữ liệu sản phẩm công khai từ Tiki (lấy ${String(PRODUCTS_FETCHED_AT || '').slice(0, 10)})`;
const catName = new Map(CM_CATS.map((c) => [c.key, c.name]));

function warrantyMonths(specs) {
  const row = specs.find(([k]) => /bảo hành/i.test(k) && !/hình thức|nơi/i.test(k));
  if (!row) return 0;
  const v = String(row[1]).toLowerCase();
  const n = Number((v.match(/(\d+)/) || [])[1]);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return /năm/.test(v) ? Math.min(120, n * 12) : /tháng/.test(v) ? Math.min(120, n) : 0;
}

/** Shop hư cấu: chỉ số uy tín sinh ổn định từ tên shop (dữ liệu mô phỏng). */
function sellerDoc(name, products) {
  const h = hash(name);
  const sold = products.reduce((s, p) => s + (p.sold || 0), 0);
  return {
    code: `CM-SHOP-${slugify(name)}`.slice(0, 60), displayName: name,
    description: 'Shop hư cấu trong Chợ Mẫu (sàn mô phỏng). Hàng là dữ liệu sản phẩm công khai từ Tiki; tên shop không phải người bán thật.',
    sellerType: h % 5 === 0 ? 'MALL' : 'SMALL_SHOP', verificationStatus: h % 4 === 3 ? 'PENDING' : 'VERIFIED',
    joinedAt: new Date(Date.UTC(2022 + (h % 3), h % 12, 1 + (h % 27))),
    completedOrderCount: Math.max(40, Math.round(sold * 0.9)),
    cancelRate: 0.005 + (h % 25) / 1000, refundRate: 0.004 + (h % 18) / 1000, complaintRate: 0.002 + (h % 12) / 1000, responseRate: 0.9 + (h % 9) / 100,
    isSynthetic: true,
  };
}

function productDoc(p) {
  const cat = CAT_MAP[p.cat] || 'home-living';
  const specs = Object.fromEntries((p.specs || []).slice(0, 24).map(([k, v]) => [String(k).slice(0, 60), String(v).slice(0, 200)]));
  const about = String(p.about || '').slice(0, 1500);
  return {
    sku: cmCode(p.id), name: p.name, brand: p.brand || undefined, model: '', categorySlug: cat, description: about,
    specifications: specs, unverifiedSpecs: Object.keys(specs),
    imageUrl: imgUrl(p.img, 400), imageCredit: 'Ảnh: Tiki (dữ liệu công khai)', imageSource: p.tiki ? `https://tiki.vn/${p.tiki}.html` : 'https://tiki.vn', imageLicense: 'Chỉ dùng minh họa trong bản demo',
    warrantyMonths: warrantyMonths(p.specs || []),
    optionGroups: (p.options || []).slice(0, 4).map((o) => ({ name: String(o.name).slice(0, 60), values: o.values.slice(0, 40).map((v) => String(v.label).slice(0, 80)) })),
    searchNorm: norm(`${p.name} ${viKeywords(p.name)} ${p.brand || ''} ${catName.get(p.cat) || ''} ${about.slice(0, 300)}`),
    isSynthetic: false, dataSource: SOURCE, sourceLicense: 'Dữ liệu công khai, chỉ dùng cho bản demo', lastVerifiedAt: PRODUCTS_FETCHED_AT ? new Date(PRODUCTS_FETCHED_AT) : undefined,
  };
}

const monthDate = (m) => (/^\d{4}-\d{2}$/.test(m || '') ? new Date(`${m}-15T00:00:00Z`) : undefined);

/**
 * Đồng bộ Chợ Mẫu vào MongoDB (idempotent). Trả số bản ghi đã ghi, hoặc null nếu đã đủ (bỏ qua cho nhanh).
 * force=true: ghi đè tên/giá/ảnh theo engine hiện tại (dùng sau khi build lại engine).
 */
export async function syncChoMau({ force = false } = {}) {
  if (!force) {
    const have = await Listing.countDocuments({ code: { $regex: /^CM-\d/ } });
    if (have >= PRODUCTS.length) return null;
  }
  await Category.bulkWrite(NEW_CATEGORIES.map((c) => ({ updateOne: { filter: { slug: c.slug }, update: { $setOnInsert: c }, upsert: true } })));

  const byShop = new Map();
  for (const p of PRODUCTS) { const s = shopFor(p); if (!byShop.has(s)) byShop.set(s, []); byShop.get(s).push(p); }
  await Seller.bulkWrite([...byShop].map(([name, ps]) => {
    const { code, displayName, description, ...stats } = sellerDoc(name, ps); // stats only on insert: Trust & Safety may have changed them since
    return { updateOne: { filter: { code }, update: { $set: { displayName, description }, $setOnInsert: stats }, upsert: true } };
  }));
  const sellers = new Map((await Seller.find({ code: { $regex: /^CM-SHOP-/ } }, 'code').lean()).map((s) => [s.code, s._id]));

  await Product.bulkWrite(PRODUCTS.map((p) => ({ updateOne: { filter: { sku: cmCode(p.id) }, update: { $set: productDoc(p) }, upsert: true } })));
  const products = new Map((await Product.find({ sku: { $regex: /^CM-\d/ } }, 'sku').lean()).map((d) => [d.sku, d._id]));

  const listedAt = PRODUCTS_FETCHED_AT ? new Date(PRODUCTS_FETCHED_AT) : new Date();
  await Listing.bulkWrite(PRODUCTS.map((p) => {
    const sellerId = sellers.get(`CM-SHOP-${slugify(shopFor(p))}`.slice(0, 60));
    const price = Math.round(p.price);
    const set = {
      productId: products.get(cmCode(p.id)), sellerId, listingTitle: p.name, priceVnd: price,
      originalPriceVnd: p.list_price && p.list_price > price ? Math.round(p.list_price) : undefined,
      shippingFeeVnd: price >= 300_000 ? 0 : 16_500, soldCount: p.sold || 0, status: 'ACTIVE', isSynthetic: true, scenarioLabel: 'cho_mau',
      returnPolicy: 'Đổi trả trong 7 ngày kể từ ngày đặt (chính sách TrustMart, hoàn tiền mô phỏng).',
    };
    if (!set.originalPriceVnd) delete set.originalPriceVnd;
    return { updateOne: { filter: { code: cmCode(p.id) }, update: { $set: set, $setOnInsert: { listedAt, stockQuantity: 60 + (hash(p.id) % 140), leadTimeDays: 5 } }, upsert: true } };
  }));
  const listings = new Map((await Listing.find({ code: { $regex: /^CM-\d/ } }, 'code').lean()).map((l) => [l.code, l._id]));

  // Vài đánh giá thật đi kèm dữ liệu (đã bỏ tên người viết) – để trang sản phẩm có sao và lời nhận xét.
  const reviewOps = [];
  for (const p of PRODUCTS) {
    (p.rv || []).slice(0, 6).forEach((r, i) => {
      if (!(r.s >= 1 && r.s <= 5)) return;
      reviewOps.push({ updateOne: { filter: { code: `CM-RV-${p.id}-${i}` }, upsert: true, update: { $set: {
        productId: products.get(cmCode(p.id)), listingId: listings.get(cmCode(p.id)), sellerId: sellers.get(`CM-SHOP-${slugify(shopFor(p))}`.slice(0, 60)),
        authorAlias: 'Người mua (ẩn danh)', rating: r.s, text: String(r.t || '').slice(0, 1000), reviewDate: monthDate(r.d), verifiedPurchase: Boolean(r.m), isSynthetic: false, scenarioLabel: 'cho_mau',
      } } } });
    });
  }
  if (reviewOps.length) await Review.bulkWrite(reviewOps);
  return { categories: NEW_CATEGORIES.length, sellers: byShop.size, products: PRODUCTS.length, listings: PRODUCTS.length, reviews: reviewOps.length };
}

/** Map mã món Chợ Mẫu -> _id niêm yết TrustMart (để thẻ trong khung chat mở đúng trang /item/:id). */
export async function listingIdsFor(cmIds) {
  const ids = [...new Set(cmIds.filter((x) => /^\d{1,12}$/.test(String(x))))];
  if (!ids.length) return new Map();
  const rows = await Listing.find({ code: { $in: ids.map(cmCode) } }, 'code').lean();
  return new Map(rows.map((l) => [cmIdOf(l.code), String(l._id)]));
}
