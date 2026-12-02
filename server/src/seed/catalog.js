import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
// Fictional-brand product catalog generator. All products are SYNTHETIC (is_synthetic=true):
// brands/models are invented so nothing here can be mistaken for a verified real product or spec.

const k = (n) => Math.round(n / 1000) * 1000;
const k10 = (n) => Math.round(n / 10000) * 10000;

export const CATEGORIES = [
  { slug: 'phones-tablets', name: 'Điện thoại & máy tính bảng', icon: 'smartphone', description: 'Điện thoại thông minh và máy tính bảng', color: '#2f6f8f' },
  { slug: 'audio', name: 'Âm thanh & phụ kiện', icon: 'headphones', description: 'Tai nghe, loa Bluetooth, sạc dự phòng', color: '#7a4fa3' },
  { slug: 'home-appliances', name: 'Gia dụng điện', icon: 'plug', description: 'Máy lọc không khí, nồi chiên, robot hút bụi', color: '#2f8f6f' },
  { slug: 'home-kitchen', name: 'Nhà bếp & đời sống', icon: 'cooking-pot', description: 'Dụng cụ nhà bếp, chăn ga, đồ gia đình', color: '#b8742c' },
  { slug: 'beauty', name: 'Làm đẹp & chăm sóc cá nhân', icon: 'sparkles', description: 'Chăm sóc da, tóc và răng miệng', color: '#c2577a' },
  { slug: 'fashion', name: 'Thời trang & phong cách', icon: 'shirt', description: 'Balo, giày, đồng hồ, ví', color: '#3d5a80' },
  { slug: 'pets', name: 'Thú cưng', icon: 'paw-print', description: 'Thức ăn, cát vệ sinh, phụ kiện thú cưng', color: '#8a6d3b' },
  { slug: 'computing', name: 'Phụ kiện máy tính', icon: 'keyboard', description: 'Bàn phím, chuột, webcam, hub', color: '#4a5568' },
];

const BRANDS = {
  'phones-tablets': ['Nova', 'Kyra', 'Lumio', 'Orbix', 'Zento', 'Pelio'],
  audio: ['Kimo', 'Vento', 'Sonaro', 'Beatly', 'Auralis', 'Tunee', 'Echora'],
  'home-appliances': ['Airly', 'Hestia', 'Clevo', 'Brisa', 'Domo', 'Fenix'],
  'home-kitchen': ['Casabel', 'Tamo', 'Olivia Home', 'Kuchi', 'Verdo', 'Lumea'],
  beauty: ['Dewy', 'Aurelle', 'Mirae', 'Pureskin', 'Bloomi', 'Sunara'],
  fashion: ['Urbano', 'Tessa', 'Marlo', 'Kinto', 'Havana Co.', 'Rivet'],
  pets: ['Pawly', 'Meowvo', 'Whiskr', 'Doggo', 'Purrfect', 'Tailo'],
  computing: ['Keyra', 'Logix', 'Tapio', 'Nexel', 'Ergon', 'Pixelo', 'Hubbi'],
};

const pickN = (r, arr, n) => r.shuffle(arr).slice(0, n);

// Each type: label, count, lines, price range [min,max], rounding, spec generator(r, ctx) -> {specs, headline}
const TYPES = {
  'phones-tablets': [
    { label: 'Điện thoại thông minh', code: 'P', count: 24, lines: ['Neo', 'Air', 'Pro', 'Lite', 'Max'], price: [2.5e6, 24e6], round: k10,
      spec: (r, q) => ({ screen_inch: r.pick([6.1, 6.4, 6.5, 6.7, 6.8]), ram_gb: r.pick([4, 6, 8, 12]), storage_gb: r.pick([64, 128, 256, 512]), battery_mah: r.int(4000, 5600), camera_mp: r.pick([12, 48, 50, 64, 108]), os: r.pick(['Android', 'Android', 'Android', 'iOS-like (mô phỏng)']), nfc: r.chance(0.7) }) },
    { label: 'Máy tính bảng', code: 'T', count: 8, lines: ['Tab', 'Slate', 'Pad'], price: [3e6, 16e6], round: k10,
      spec: (r) => ({ screen_inch: r.pick([8.7, 10.1, 10.9, 11, 12.4]), ram_gb: r.pick([4, 6, 8]), storage_gb: r.pick([64, 128, 256]), battery_mah: r.int(6000, 10000), stylus_support: r.chance(0.5), os: 'Android' }) },
  ],
  audio: [
    { label: 'Tai nghe Bluetooth True Wireless', code: 'B', count: 14, lines: ['Buds', 'Pods', 'Air', 'Beat'], price: [250e3, 3e6], round: k,
      spec: (r) => ({ battery_hours: r.int(14, 42), bluetooth_version: r.pick(['5.0', '5.2', '5.3', '5.4']), compatibility: r.pick([['iOS', 'Android'], ['iOS', 'Android'], ['iOS', 'Android'], ['Android']]), anc: r.chance(0.45), water_resistance: r.pick(['IPX4', 'IPX4', 'IPX5', 'IPX7']), driver_mm: r.pick([6, 10, 11, 13]) }) },
    { label: 'Tai nghe chụp tai Bluetooth', code: 'H', count: 8, lines: ['Studio', 'Over', 'Wave'], price: [350e3, 4e6], round: k,
      spec: (r) => ({ battery_hours: r.int(30, 80), bluetooth_version: r.pick(['5.0', '5.2', '5.3']), compatibility: r.pick([['iOS', 'Android'], ['iOS', 'Android'], ['Android']]), anc: r.chance(0.55), driver_mm: r.pick([40, 40, 50]), foldable: r.chance(0.7) }) },
    { label: 'Loa Bluetooth', code: 'S', count: 8, lines: ['Boom', 'Go', 'Mini', 'Bar'], price: [200e3, 3.5e6], round: k,
      spec: (r) => ({ battery_hours: r.int(8, 30), power_w: r.pick([5, 10, 20, 30, 40]), bluetooth_version: r.pick(['5.0', '5.3']), water_resistance: r.pick(['IPX5', 'IPX6', 'IPX7']) }) },
    { label: 'Tai nghe có dây', code: 'W', count: 5, lines: ['Wire', 'Line', 'Tune'], price: [80e3, 800e3], round: k,
      spec: (r) => ({ connector: r.pick(['3.5mm', 'USB-C', 'Lightning-like (mô phỏng)']), cable_m: r.pick([1.0, 1.2, 1.5]), mic: r.chance(0.9), driver_mm: r.pick([9, 10, 12]) }) },
    { label: 'Sạc dự phòng', code: 'C', count: 5, lines: ['Charge', 'Power', 'Volt'], price: [180e3, 1.4e6], round: k,
      spec: (r) => ({ capacity_mah: r.pick([10000, 10000, 20000, 20000, 30000]), output_w: r.pick([18, 22.5, 30, 45, 65]), ports: r.int(2, 4), fast_charge: r.chance(0.85) }) },
  ],
  'home-appliances': [
    { label: 'Máy lọc không khí', code: 'A', count: 10, lines: ['Pure', 'Clean', 'Breeze', 'Aero'], price: [1.2e6, 9e6], round: k10,
      spec: (r) => { const room = r.pick([15, 20, 25, 25, 30, 35, 45, 60]); return { room_area_m2: room, cadr_m3h: Math.round(room * 12 + r.int(-20, 40)), filter: r.pick(['HEPA H13', 'HEPA H12', 'HEPA + than hoạt tính']), noise_db: r.int(22, 52), power_w: r.int(20, 65) }; } },
    { label: 'Robot hút bụi lau nhà', code: 'R', count: 6, lines: ['Roby', 'Sweep', 'Glide'], price: [2.5e6, 14e6], round: k10,
      spec: (r) => ({ suction_pa: r.pick([2500, 3000, 4000, 5000, 6000]), battery_min: r.int(90, 200), mapping: r.pick(['Lidar', 'Camera', 'Gyro']), mop: r.chance(0.8) }) },
    { label: 'Nồi chiên không dầu', code: 'F', count: 8, lines: ['Fry', 'Crisp', 'Air'], price: [700e3, 4.5e6], round: k10,
      spec: (r) => ({ capacity_l: r.pick([3.5, 4.5, 5, 6.5, 8]), power_w: r.pick([1350, 1500, 1700, 1800]), digital_panel: r.chance(0.7) }) },
    { label: 'Nồi cơm điện', code: 'N', count: 6, lines: ['Rice', 'Cook', 'Gold'], price: [500e3, 3.5e6], round: k10,
      spec: (r) => ({ capacity_l: r.pick([1.0, 1.2, 1.5, 1.8]), power_w: r.pick([500, 650, 700, 900]), inner_pot: r.pick(['Chống dính', 'Lòng niêu', 'Hợp kim nhôm']) }) },
    { label: 'Quạt đứng', code: 'Q', count: 6, lines: ['Wind', 'Cool', 'Spin'], price: [300e3, 2.5e6], round: k10,
      spec: (r) => ({ speeds: r.int(3, 9), power_w: r.pick([40, 45, 55, 60]), remote: r.chance(0.6), height_adjustable: r.chance(0.9) }) },
  ],
  'home-kitchen': [
    { label: 'Chảo chống dính', code: 'K', count: 8, lines: ['Chef', 'Daily', 'Stone'], price: [120e3, 1.2e6], round: k,
      spec: (r) => ({ diameter_cm: r.pick([20, 24, 26, 28, 30]), material: r.pick(['Nhôm đúc', 'Thép carbon', 'Đá hoa cương']), induction: r.chance(0.7) }) },
    { label: 'Bộ dao nhà bếp', code: 'D', count: 5, lines: ['Edge', 'Slice', 'Blade'], price: [200e3, 1.8e6], round: k,
      spec: (r) => ({ pieces: r.pick([3, 5, 6, 8]), blade_material: r.pick(['Inox 304', 'Thép Nhật (mô phỏng)', 'Thép không gỉ']), block_included: r.chance(0.6) }) },
    { label: 'Hộp bảo quản thực phẩm', code: 'X', count: 6, lines: ['Keep', 'Fresh', 'Seal'], price: [90e3, 700e3], round: k,
      spec: (r) => ({ pieces: r.pick([3, 5, 10, 12]), material: r.pick(['Thủy tinh', 'Nhựa PP', 'Nhựa Tritan']), microwave_safe: r.chance(0.8) }) },
    { label: 'Bình giữ nhiệt', code: 'V', count: 6, lines: ['Therm', 'Hold', 'Flask'], price: [120e3, 900e3], round: k,
      spec: (r) => ({ capacity_ml: r.pick([350, 500, 750, 1000, 1500]), hot_hours: r.pick([6, 12, 18, 24]), material: 'Inox 304' }) },
    { label: 'Bộ chăn ga gối', code: 'G', count: 5, lines: ['Soft', 'Cozy', 'Night'], price: [300e3, 2.8e6], round: k10,
      spec: (r) => ({ size: r.pick(['1m6', '1m8', '2m2']), material: r.pick(['Cotton', 'Tencel (mô phỏng)', 'Microfiber']), pieces: r.pick([4, 5]) }) },
  ],
  beauty: [
    { label: 'Kem chống nắng', code: 'U', count: 8, lines: ['Sun', 'Shield', 'Veil'], price: [120e3, 650e3], round: k,
      spec: (r) => ({ spf: r.pick(['SPF30', 'SPF50', 'SPF50+']), pa: r.pick(['PA+++', 'PA++++']), volume_ml: r.pick([30, 50, 60, 80]), skin_type: r.pick(['Mọi loại da', 'Da dầu', 'Da khô', 'Da nhạy cảm']) }) },
    { label: 'Serum dưỡng da', code: 'E', count: 8, lines: ['Glow', 'Dew', 'Bright'], price: [150e3, 1.6e6], round: k,
      spec: (r) => ({ active: r.pick(['Vitamin C', 'Niacinamide', 'Hyaluronic acid', 'Retinol thấp']), volume_ml: r.pick([15, 30, 50]), skin_type: r.pick(['Mọi loại da', 'Da dầu', 'Da khô']) }) },
    { label: 'Máy sấy tóc', code: 'Y', count: 6, lines: ['Dry', 'Flow', 'Silk'], price: [250e3, 3.5e6], round: k10,
      spec: (r) => ({ power_w: r.pick([1200, 1600, 1800, 2000]), ionic: r.chance(0.7), speeds: r.int(2, 4), foldable: r.chance(0.5) }) },
    { label: 'Bàn chải đánh răng điện', code: 'O', count: 8, lines: ['Brush', 'Smile', 'Sonic'], price: [200e3, 2.2e6], round: k,
      spec: (r) => ({ modes: r.int(2, 5), battery_days: r.int(14, 60), heads_included: r.int(1, 3), water_resistance: 'IPX7' }) },
  ],
  fashion: [
    { label: 'Balo laptop', code: 'L', count: 8, lines: ['Carry', 'Trek', 'Metro'], price: [250e3, 1.8e6], round: k,
      spec: (r) => ({ capacity_l: r.pick([18, 22, 25, 30]), laptop_inch: r.pick([14, 15.6, 16]), water_resistant: r.chance(0.8), usb_port: r.chance(0.4) }) },
    { label: 'Giày sneaker', code: 'Z', count: 8, lines: ['Step', 'Run', 'Street'], price: [350e3, 2.5e6], round: k,
      spec: (r) => ({ upper: r.pick(['Vải lưới', 'Da tổng hợp', 'Da bò (mô phỏng)']), sole: r.pick(['Cao su', 'EVA', 'Phylon']), sizes: '36-44', gender: r.pick(['Nam', 'Nữ', 'Unisex']) }) },
    { label: 'Đồng hồ thời trang', code: 'M', count: 8, lines: ['Time', 'Classic', 'Sport'], price: [300e3, 4e6], round: k10,
      spec: (r) => ({ movement: r.pick(['Quartz', 'Quartz', 'Automatic (mô phỏng)']), case_mm: r.pick([34, 38, 40, 42]), water_resistance_m: r.pick([30, 50, 100]), strap: r.pick(['Da', 'Thép', 'Silicone']) }) },
    { label: 'Ví da', code: 'J', count: 8, lines: ['Fold', 'Slim', 'Card'], price: [150e3, 1.5e6], round: k,
      spec: (r) => ({ material: r.pick(['Da bò (mô phỏng)', 'Da PU', 'Da thật (mô phỏng)']), card_slots: r.int(4, 12), rfid_block: r.chance(0.5) }) },
  ],
  pets: [
    { label: 'Hạt dinh dưỡng cho chó', code: 'DF', count: 7, lines: ['Puppy', 'Adult', 'Care'], price: [120e3, 1.1e6], round: k,
      spec: (r) => ({ weight_kg: r.pick([1, 1.5, 3, 5, 10]), protein_pct: r.int(22, 34), life_stage: r.pick(['Chó con', 'Chó trưởng thành', 'Mọi lứa tuổi']) }) },
    { label: 'Cát vệ sinh cho mèo', code: 'CL', count: 7, lines: ['Clump', 'Fresh', 'Tofu'], price: [60e3, 420e3], round: k,
      spec: (r) => ({ volume_l: r.pick([5, 8, 10, 15]), type: r.pick(['Bentonite', 'Đậu phụ', 'Than hoạt tính']), scent: r.pick(['Không mùi', 'Chanh', 'Trà xanh']) }) },
    { label: 'Giường thú cưng', code: 'PB', count: 7, lines: ['Nest', 'Cuddle', 'Rest'], price: [120e3, 1.2e6], round: k,
      spec: (r) => ({ size: r.pick(['S', 'M', 'L']), material: r.pick(['Cotton', 'Nhung', 'Lông cừu giả']), washable: r.chance(0.9) }) },
    { label: 'Cây cào móng cho mèo', code: 'CT', count: 7, lines: ['Climb', 'Scratch', 'Tower'], price: [150e3, 2e6], round: k,
      spec: (r) => ({ height_cm: r.pick([50, 80, 110, 140]), levels: r.int(1, 5), sisal: r.chance(0.8) }) },
  ],
  computing: [
    { label: 'Bàn phím cơ', code: 'KB', count: 10, lines: ['Type', 'Click', 'Mech'], price: [300e3, 2.8e6], round: k,
      spec: (r) => ({ layout: r.pick(['TKL', '75%', 'Full-size', '65%']), switch: r.pick(['Red', 'Brown', 'Blue', 'Silent']), connection: r.pick(['Bluetooth + 2.4G + USB-C', 'USB-C', 'Bluetooth + USB-C']), hotswap: r.chance(0.6), backlight: r.pick(['RGB', 'Trắng', 'Không']) }) },
    { label: 'Chuột không dây', code: 'MS', count: 10, lines: ['Glide', 'Click', 'Swift'], price: [100e3, 1.6e6], round: k,
      spec: (r) => ({ dpi_max: r.pick([1600, 3200, 8000, 16000]), connection: r.pick(['2.4G', 'Bluetooth + 2.4G']), battery_days: r.int(30, 300), silent_click: r.chance(0.4), weight_g: r.int(60, 105) }) },
    { label: 'Giá đỡ laptop', code: 'LS', count: 6, lines: ['Lift', 'Stand', 'Rise'], price: [120e3, 900e3], round: k,
      spec: (r) => ({ material: r.pick(['Nhôm', 'Hợp kim', 'Gỗ']), foldable: r.chance(0.7), max_laptop_inch: r.pick([15.6, 16, 17]) }) },
    { label: 'Hub USB-C', code: 'HB', count: 7, lines: ['Hub', 'Dock', 'Link'], price: [180e3, 1.8e6], round: k,
      spec: (r) => ({ ports: r.int(4, 11), hdmi: r.pick(['4K30', '4K60', 'Không']), pd_w: r.pick([60, 85, 100]), card_reader: r.chance(0.6) }) },
    { label: 'Webcam', code: 'WC', count: 7, lines: ['View', 'Cam', 'Meet'], price: [250e3, 2.2e6], round: k,
      spec: (r) => ({ resolution: r.pick(['1080p', '1080p', '2K', '4K']), fps: r.pick([30, 30, 60]), mic: r.chance(0.9), autofocus: r.chance(0.6) }) },
  ],
};

const slug = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toUpperCase().replace(/[^A-Z0-9]+/g, '').slice(0, 5);

const REAL_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'data', 'real');
export const IMAGE_ROOT = path.resolve(REAL_DIR, '..', 'images');
const readJson = (f, fallback) => { try { return JSON.parse(fs.readFileSync(path.join(REAL_DIR, f), 'utf8')); } catch { return fallback; } };

// Categories that are still generated (fictional brands) because the public mock API has no such products.
const SYNTHETIC_CATS = ['audio', 'home-appliances', 'computing', 'pets'];
const IMAGE_KEY = {
  'Tai nghe Bluetooth True Wireless': 'earbuds', 'Tai nghe chụp tai Bluetooth': 'headphones', 'Loa Bluetooth': 'speaker', 'Tai nghe có dây': 'wired', 'Sạc dự phòng': 'powerbank',
  'Máy lọc không khí': 'purifier', 'Robot hút bụi lau nhà': 'robovac', 'Nồi chiên không dầu': 'airfryer', 'Nồi cơm điện': 'ricecooker', 'Quạt đứng': 'fan',
  'Bàn phím cơ': 'keyboard', 'Chuột không dây': 'mouse', 'Giá đỡ laptop': 'laptopstand', 'Hub USB-C': 'hub', Webcam: 'webcam',
  'Hạt dinh dưỡng cho chó': 'dogfood', 'Cát vệ sinh cho mèo': 'catlitter', 'Giường thú cưng': 'petbed', 'Cây cào móng cho mèo': 'cattree',
};
// public mock catalog category -> [TrustMart category, Vietnamese type label]
const DJ_MAP = {
  smartphones: ['phones-tablets', 'Điện thoại'], tablets: ['phones-tablets', 'Máy tính bảng'], 'mobile-accessories': ['audio', 'Phụ kiện điện thoại'], laptops: ['computing', 'Laptop'],
  beauty: ['beauty', 'Trang điểm'], fragrances: ['beauty', 'Nước hoa'], 'skin-care': ['beauty', 'Chăm sóc da'],
  furniture: ['home-kitchen', 'Nội thất'], 'home-decoration': ['home-kitchen', 'Trang trí nhà'], 'kitchen-accessories': ['home-kitchen', 'Dụng cụ nhà bếp'], groceries: ['home-kitchen', 'Thực phẩm'],
  'mens-shirts': ['fashion', 'Áo sơ mi nam'], 'mens-shoes': ['fashion', 'Giày nam'], 'mens-watches': ['fashion', 'Đồng hồ nam'], 'womens-bags': ['fashion', 'Túi nữ'], 'womens-dresses': ['fashion', 'Đầm nữ'],
  'womens-jewellery': ['fashion', 'Trang sức nữ'], 'womens-shoes': ['fashion', 'Giày nữ'], 'womens-watches': ['fashion', 'Đồng hồ nữ'], tops: ['fashion', 'Áo nữ'], sunglasses: ['fashion', 'Kính mát'],
  'sports-accessories': ['fashion', 'Phụ kiện thể thao'],
};
export const USD_TO_VND = 25000;
const imageUrl = (rel) => `/api/v1/assets/images/${rel}`;

function buildSynthetic(r, wm) {
  const out = [];
  let seq = 1;
  for (const cat of CATEGORIES.filter((c) => SYNTHETIC_CATS.includes(c.slug))) {
    const brands = BRANDS[cat.slug];
    const perType = new Map();
    for (const t of TYPES[cat.slug]) {
      const [lo, hi] = t.price;
      const photos = wm?.types?.[IMAGE_KEY[t.label]] || [];
      for (let i = 0; i < t.count; i++) {
        const brand = brands[(i * 2 + seq) % brands.length];
        const line = t.lines[i % t.lines.length];
        const model = `${t.code}${r.int(10, 99)}${r.pick(['', '', 'S', 'X'])}`;
        const q = Math.min(1, Math.max(0, r.float(0.05, 0.95)));
        const base = t.round(lo * Math.pow(hi / lo, q * 0.85 + r.float(0, 0.15)));
        const specs = t.spec(r, q);
        const name = `${t.label} ${brand} ${line} ${model}`;
        const sku = `TM-${slug(t.label)}-${String(seq).padStart(4, '0')}`;
        const specText = Object.entries(specs).map(([key, v]) => `${key}: ${Array.isArray(v) ? v.join('/') : v}`).join('; ');
        const ph = photos.length ? photos[(perType.get(t.label) || 0) % photos.length] : null;
        perType.set(t.label, (perType.get(t.label) || 0) + 1);
        out.push({
          sku, name, brand, model, category_slug: cat.slug, type_label: t.label,
          description: `${name} — sản phẩm mô phỏng (thương hiệu hư cấu) thuộc nhóm "${t.label}". Thông số mô phỏng: ${specText}.`,
          specifications: specs, quality: q, base_price: Math.max(base, t.round(lo)),
          warranty_months: r.pick([6, 12, 12, 18, 24]),
          image: ph ? { url: imageUrl(ph.file), credit: `Ảnh minh họa loại sản phẩm: ${ph.author} / Wikimedia Commons, ${ph.license}`, source: ph.page, license: ph.license } : null,
          data_source: 'TrustMart synthetic generator (fictional brand)', source_license: 'Internal synthetic data, not a real product',
        });
        seq++;
      }
    }
  }
  return out;
}

function buildReal(r) {
  const dj = readJson('dummyjson-products.json', { products: [] });
  return dj.products.map((p) => {
    const [cat, label] = DJ_MAP[p.category];
    const specs = { ...(p.brand ? { brand: p.brand } : {}), ...(p.tags?.length ? { tags: p.tags } : {}), warranty_info: p.warrantyInformation, return_policy_info: p.returnPolicy };
    const base = Math.max(10000, Math.round((p.price * USD_TO_VND) / 1000) * 1000);
    return {
      sku: `DJ-${String(p.id).padStart(3, '0')}`, name: p.title, brand: p.brand || '', model: '', category_slug: cat, type_label: label,
      description: `${p.title} — nhóm "${label}". Mô tả gốc (EN): ${p.description}`,
      specifications: specs, quality: Math.min(1, Math.max(0, (p.rating - 2) / 3)), base_price: base, warranty_months: 0,
      image: { url: imageUrl(p.image), credit: 'Ảnh sản phẩm từ DummyJSON (API dữ liệu mẫu công khai, dùng cho nguyên mẫu)', source: `https://dummyjson.com/products/${p.id}`, license: 'DummyJSON public mock data' },
      data_source: 'DummyJSON public mock API (https://dummyjson.com)', source_license: 'Free mock data for prototyping; prices converted USD→VND at 25,000; not real market data',
      _seq: p.id,
    };
  });
}

/** Deterministic product list: real sample products (with photos) + generated products for categories the sample API lacks. */
export function buildProducts(r) {
  const wm = readJson('wikimedia-images.json', null);
  return [...buildReal(r), ...buildSynthetic(r, wm)];
}

export { pickN };
