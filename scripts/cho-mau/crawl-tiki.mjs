// Lấy dữ liệu sản phẩm thật từ Tiki cho Chợ Mẫu (sàn mô phỏng): tên, giá, ảnh, phân loại, thông số.
// Chạy: node scripts/cho-mau/crawl-tiki.mjs  → ghi data/cho-mau/products.json
//       ONLY=dong-ho,the-thao node scripts/cho-mau/crawl-tiki.mjs  → chỉ lấy lại các danh mục này, giữ phần còn lại
// - Dùng đúng endpoint công khai mà trang tiki.vn gọi (không đăng nhập, không thuộc vùng robots.txt cấm), gọi chậm (~2 lượt/giây).
// - Ảnh KHÔNG tải về: chỉ lưu đường dẫn trên CDN của Tiki (salt.tikicdn.com cho phép nhúng, cache dài hạn).
// - Không lưu tên người bán thật: Chợ Mẫu gán shop hư cấu khi hiển thị.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const OUT = join(ROOT, "data/cho-mau/products.json");
const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const PER_CATEGORY = Number(process.env.PER_CATEGORY ?? 30);
const DELAY = Number(process.env.DELAY_MS ?? 1500);
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(",")) : undefined;

/** Danh mục của Chợ Mẫu → các danh mục con trên Tiki. */
const CATEGORIES = [
  { key: "thoi-trang", name: "Thời trang", tiki: [917, 933, 941, 918, 10382] },
  { key: "giay-dep", name: "Giày dép", tiki: [27572, 27604, 4550] },
  { key: "dien-thoai", name: "Điện thoại", tiki: [1789] },
  { key: "am-thanh", name: "Tai nghe, loa", tiki: [8215] },
  { key: "phu-kien-so", name: "Phụ kiện số", tiki: [8214, 28670] },
  { key: "laptop", name: "Laptop", tiki: [8095] },
  { key: "nha-bep", name: "Nhà bếp", tiki: [1884, 1951] },
  { key: "gia-dung", name: "Gia dụng", tiki: [1946] },
  { key: "lam-dep", name: "Làm đẹp", tiki: [1582, 1591] },
  { key: "balo-tui", name: "Balo, vali", tiki: [27608, 6526] },
  { key: "dong-ho", name: "Đồng hồ", tiki: [1778, 977] },
  { key: "the-thao", name: "Thể thao", tiki: [67647, 67703] },
  { key: "gym", name: "Gym, yoga", tiki: [69498, 24306] },
  { key: "da-ngoai", name: "Dã ngoại", tiki: [67485] },
  { key: "me-be", name: "Mẹ và bé", tiki: [11601, 2640] },
  { key: "do-choi", name: "Đồ chơi", tiki: [5250] },
  { key: "van-phong-pham", name: "Văn phòng phẩm", tiki: [1862, 2365, 1899, 5674] },
  { key: "noi-that", name: "Nội thất, phòng ngủ", tiki: [2150, 8313] },
  { key: "trang-tri", name: "Đèn, trang trí", tiki: [2015, 1973] },
  { key: "nha-tam", name: "Nhà tắm, vệ sinh", tiki: [1966, 15078] },
  { key: "cham-soc-ca-nhan", name: "Chăm sóc cá nhân", tiki: [1594, 1625, 1592] },
  { key: "suc-khoe", name: "Sức khỏe", tiki: [2307, 71066] },
  { key: "thu-cung", name: "Thú cưng", tiki: [5451] },
  { key: "an-vat", name: "Đồ ăn vặt, quà", tiki: [4421, 24024, 11347] },
  { key: "phu-kien-thoi-trang", name: "Phụ kiện thời trang", tiki: [27498] },
  { key: "tui-xach", name: "Túi xách", tiki: [976, 27616] },
  { key: "phu-kien-xe", name: "Phụ kiện xe", tiki: [24832] },
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Tiki trả trang HTML (kiểm tra bot) khi gọi dồn → coi là "đang bị giới hạn": nghỉ lâu rồi thử lại, quá 3 lần thì dừng hẳn. */
let blocked = 0;
async function getJson(url, tries = 3) {
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" } });
      if (res.ok && (res.headers.get("content-type") ?? "").includes("json")) {
        blocked = 0;
        return await res.json();
      }
      console.warn(`  Tiki đang giới hạn (${res.status}), nghỉ ${60 * (i + 1)} giây`);
    } catch (e) {
      console.warn(`  lỗi ${e.message} ${url}`);
    }
    await sleep(60_000 * (i + 1));
  }
  if (++blocked >= 3) throw new Error("Tiki vẫn giới hạn sau nhiều lần nghỉ – dừng, giữ nguyên dữ liệu cũ");
  return undefined;
}

/** "https://salt.tikicdn.com/cache/280x280/ts/product/a/b.jpg" → "ts/product/a/b.jpg" */
function imgPath(url) {
  const m = typeof url === "string" && url.match(/^https:\/\/salt\.tikicdn\.com\/(?:cache\/[^/]+\/)?(ts\/[^?#]+\.(?:jpe?g|png|webp))$/i);
  return m ? m[1] : undefined;
}

const decode = (s) =>
  s
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)));

/** Mô tả HTML → đoạn văn ngắn, bỏ link / số điện thoại / lời mời mua của người bán. */
function aboutText(html) {
  if (typeof html !== "string") return undefined;
  const text = decode(
    html
      .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
      .replace(/<(br|\/p|\/li|\/h\d)\s*\/?>/gi, "\n")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/https?:\/\/\S+|www\.\S+/gi, "")
    .replace(/(\+?84|0)[\d .-]{8,12}\d/g, "")
    .replace(/[ \t]+/g, " ")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 2 && !/tiki|giá sản phẩm trên|phí vận chuyển|thuế|hotline|zalo|liên hệ|shop|store|cửa hàng|inbox|nhắn tin|cam kết|hoàn tiền|đổi trả|bảo hành|freeship|voucher/i.test(l))
    .join("\n")
    .replace(/\n{2,}/g, "\n")
    .trim();
  if (text.length < 40) return undefined;
  if (text.length <= 900) return text;
  const cut = text.slice(0, 900);
  return `${cut.slice(0, Math.max(cut.lastIndexOf("\n"), cut.lastIndexOf(". ") + 1, 600)).trim()}…`;
}

// Bỏ thông số về người bán / đơn vị chịu trách nhiệm (tên, địa chỉ thật) và thủ tục của Tiki.
const SKIP_SPEC = /bảo hành|vat|sku|hướng dẫn|xuất xứ thương hiệu|hạn sử dụng|ngày sản xuất|bảo quản|có được|thời gian|hình thức|chính sách|chịu trách nhiệm|địa chỉ|tên đơn vị|nhà (sản xuất|nhập khẩu|phân phối)|seller|giao hàng|dịch vụ|điện thoại liên hệ|hotline/i;
/** Chỉ phân loại kiểu màu / mẫu mới gắn ảnh (size gắn ảnh thì đổi ảnh vô nghĩa). */
const IMG_OPTION = /màu|color|mẫu|kiểu|loại/i;
const BAD_NAME = /\bbra\b|hai dây|ren ngọc|bikini|combo \d+|bộ \d+ |thanh lý|quà tặng kèm|\bset\b.*\bquà|tặng kèm|\bsex|nội y|đồ lót|quần lót|áo lót|phần mềm|thẻ cào|voucher|e-voucher|(^|\s)thuốc(?!\s*(diệt|xịt|chống muỗi|đuổi))|kháng sinh/i;

/** Vài review thật (bỏ tên người viết) + phân bố sao. */
async function reviews(id) {
  const r = await getJson(`https://tiki.vn/api/v2/reviews?product_id=${id}&limit=6&page=1&sort=score%7Cdesc,id%7Cdesc,stars%7Call&include=comments`);
  if (!r) return undefined;
  const list = (r.data ?? [])
    .map((x) => ({
      s: Number(x.rating) || 0,
      t: decode(String(x.content ?? "").replace(/<[^>]+>/g, " ")).replace(/(\+?84|0)[\d .-]{8,12}\d/g, "").replace(/\s+/g, " ").trim().slice(0, 320),
      d: typeof x.created_at === "number" ? new Date(x.created_at * 1000).toISOString().slice(0, 7) : undefined,
      m: Boolean(x.created_by?.purchased),
    }))
    .filter((x) => x.s > 0 && x.t.length >= 8)
    .slice(0, 5);
  const stars = r.stars ? [5, 4, 3, 2, 1].map((n) => Number(r.stars[n]?.count ?? 0)) : undefined;
  return { list, stars };
}

async function detail(id, cat) {
  const x = await getJson(`https://tiki.vn/api/v2/products/${id}`);
  if (!x || !x.name || !(x.price > 0)) return undefined;
  const gallery = [...new Set((x.images ?? []).map((i) => imgPath(i.base_url)).filter(Boolean))].slice(0, 6);
  const img = imgPath(x.thumbnail_url) ?? gallery[0];
  if (!img || gallery.length === 0) return undefined;
  const optImg = new Map();
  for (const cp of x.configurable_products ?? []) {
    const p = imgPath(cp.thumbnail_url);
    if (cp.option1 && p && !optImg.has(cp.option1)) optImg.set(cp.option1, p);
  }
  const options = (x.configurable_options ?? [])
    .map((o, i) => ({
      name: String(o.name ?? "").trim().replace(/[:.]+$/, ""),
      values: (o.values ?? [])
        .map((v) => String(v.label ?? "").trim())
        .filter(Boolean)
        .slice(0, 12)
        .map((label) => (i === 0 && IMG_OPTION.test(o.name ?? "") && !/size|kích/i.test(o.name ?? "") && optImg.has(label) ? { label, img: optImg.get(label) } : { label })),
    }))
    .filter((o) => o.name && o.values.length > 0)
    .slice(0, 2);
  const specs = (x.specifications ?? [])
    .flatMap((g) => g.attributes ?? [])
    .map((a) => [String(a.name ?? "").trim(), decode(String(a.value ?? "").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim()])
    .filter(([k, v]) => k && v && v.length <= 80 && !SKIP_SPEC.test(k))
    .slice(0, 8);
  const list = x.list_price > x.price ? x.list_price : x.original_price > x.price ? x.original_price : undefined;
  return {
    id: String(x.id),
    name: decode(String(x.name)).replace(/\s+/g, " ").trim(),
    brand: x.brand?.name && x.brand.name !== "OEM" && x.brand.name !== "No Brand" ? decode(x.brand.name) : undefined,
    cat,
    price: x.price,
    list_price: list,
    rating: typeof x.rating_average === "number" && x.review_count > 0 ? Math.round(x.rating_average * 10) / 10 : undefined,
    reviews: x.review_count ?? 0,
    sold: x.all_time_quantity_sold ?? x.quantity_sold?.value ?? 0,
    img,
    gallery,
    options,
    specs,
    about: aboutText(x.description) ?? aboutText(x.short_description),
    tiki: typeof x.url_key === "string" ? x.url_key : undefined,
  };
}

// Giữ dữ liệu cũ; danh mục nào lấy được hàng mới thì mới thay. Bị Tiki giới hạn giữa chừng → ghi phần đã có rồi dừng.
let products = existsSync(OUT) ? JSON.parse(readFileSync(OUT, "utf8")).products : [];
const seen = new Set(products.filter((p) => ONLY && !ONLY.has(p.cat)).map((p) => p.id));
try {
  for (const c of CATEGORIES.filter((x) => !ONLY || ONLY.has(x.key))) {
    const want = PER_CATEGORY;
    const perSub = Math.ceil(want / c.tiki.length);
    const picked = [];
    for (const sub of c.tiki) {
      const d = await getJson(`https://tiki.vn/api/personalish/v1/blocks/listings?limit=40&category=${sub}&page=1&sort=top_seller`);
      await sleep(DELAY);
      const ids = (d?.data ?? [])
        .filter((x) => x.price > 0 && x.thumbnail_url && !BAD_NAME.test(x.name ?? "") && x.inventory_status !== "discontinued")
        .map((x) => String(x.id))
        .filter((id) => !seen.has(id));
      let n = 0;
      for (const id of ids) {
        if (n >= perSub || picked.length >= want) break;
        const p = await detail(id, c.key);
        await sleep(DELAY);
        if (!p || BAD_NAME.test(p.name)) continue;
        seen.add(id);
        picked.push(p);
        n++;
      }
    }
    console.log(`${c.name}: ${picked.length}${picked.length ? "" : " (giữ dữ liệu cũ)"}`);
    if (picked.length) products = [...products.filter((p) => p.cat !== c.key), ...picked];
    save();
  }
  // Review cho món chưa có (cả hàng lấy từ lần trước).
  if (!process.env.SKIP_REVIEWS) {
    let n = 0;
    for (const p of products) {
      if (p.rv) continue;
      const r = p.reviews > 0 ? await reviews(p.id) : { list: [] };
      await sleep(DELAY);
      if (!r) continue;
      p.rv = r.list;
      if (r.stars) p.stars = r.stars;
      if (++n % 40 === 0) {
        save();
        console.log(`  review: ${n}`);
      }
    }
  }
} catch (e) {
  console.warn(e.message);
  process.exitCode = 1;
}

function save() {
  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(
    OUT,
    `${JSON.stringify({
      source: "tiki.vn (endpoint công khai, ảnh dùng trực tiếp từ CDN Tiki)",
      fetched_at: new Date().toISOString(),
      categories: CATEGORIES.map(({ key, name }) => ({ key, name })),
      products: CATEGORIES.flatMap((c) => products.filter((p) => p.cat === c.key)),
    }, (_k, v) => (typeof v === "string" ? v.normalize("NFC") : v))}\n`, // Một số tên trên Tiki ở dạng NFD (dấu tách rời): chuẩn về NFC để luật giới tính / độ tuổi đọc đúng "nữ", "bé".
  );
}
save();
console.log(`Đã ghi ${products.length} sản phẩm → ${OUT}`);
