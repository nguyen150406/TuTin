import { quote, VOUCHERS, type PaymentMethod, type ShippingMethod } from "@/lib/cho-mau/pricing";
import { productById, type Product } from "@/lib/cho-mau/products";
import { accessoryOf, fold, hasPhrase, keywords, qualityOf } from "@/lib/cho-mau/search";
import type { OrderView } from "@/lib/cho-mau/service";
import { budgetState, spendingOf, vnMonth } from "@/lib/personal/budget";
import { autoOptions, fashionCatsFor, findProducts, mini, qtyOf, type Who } from "./catalog";
import { templateRest } from "./templates";
import { parseMoney, vndShort } from "./parse";
import type { AssistantRequest, Block, CheckoutLine, Memory } from "./types";

// Trợ lý làm trọn việc theo lệnh: "mua giúp tôi…", "thêm món 2 vào giỏ", "thanh toán giỏ hàng", "mua lại đơn…",
// "mở trang ngân sách". Việc đảo ngược được (thêm giỏ, yêu thích, mở trang) TuTin tự làm luôn; việc tốn tiền
// (đặt hàng) TuTin soạn sẵn phiếu đầy đủ – địa chỉ, cách giao, mã giảm tốt nhất – người dùng chỉ bấm xác nhận.

type Out = { blocks: Block[]; memory?: Memory; route: string };
type Line = { product_id: string; options: Record<string, string>; quantity: number };

const v = (n: number) => `${Math.round(n).toLocaleString("de-DE")}đ`;

export const ACT = {
  nav: /^(mo|xem|vao|den|toi|chuyen|di) (sang |qua |toi |den )?(trang )?(gio hang|gio|don mua|don hang|ngan sach|ho so|yeu thich|trang chu|thanh toan|danh sach yeu thich)\b/,
  checkoutCart: /thanh toan (gio|het|tat ca|luon|ngay|cho toi|giup)|dat (het|ca|toan bo) gio|chot (gio|het gio)|mua (het|ca|toan bo) gio|dat hang (gio|tat ca|het)|^thanh toan\W*$|dat (hang )?cac mon trong gio/,
  orderProposed: /(dat|mua|chot|lay) (luon |het |ca |tat ca )*(gio nay|cac mon nay|nhung mon nay|het|tat ca|ca gio|ca bo|combo nay|bo nay)\b/,
  addProposed: /them (het|tat ca|ca) (vao|vo) gio|(bo|cho) (het|tat ca) (vao|vo) gio/,
  reorder: /mua lai|dat lai|mua them (cai|lan|mot cai) nua|dat them (cai|lan) nua/,
  addCart: /\b(them|bo|cho|nem)\b.{0,60}\b(vao|vo) gio\b|\badd to cart\b/,
  fav: /yeu thich|luu (lai )?(mon|cai) (nay|do)|tha tim|wishlist|danh dau (mon|cai)/,
  buy: /^(mua|dat|order|lay|chot)\b|\b(roi|xong|va|sau do) (dat|mua|chot) (luon|ngay|lien|don|hang|giup|di|nhe)\b|\b(mua|dat) (giup|ho|gium|cho) (toi|minh|em|tui)\b|(mua|dat|chot|lay) (luon|ngay|lien)\b|chot don|dat hang (mon|cai) nay|mua (mon|cai) (nay|do|thu)/,
};

const NAV: [RegExp, string, string][] = [
  [/gio hang|\bgio\b/, "/gio-hang", "giỏ hàng"],
  [/don mua|don hang/, "/don", "đơn mua"],
  [/ngan sach/, "/ngan-sach", "ngân sách"],
  [/ho so/, "/ho-so", "hồ sơ"],
  [/yeu thich/, "/yeu-thich", "danh sách yêu thích"],
  [/thanh toan/, "/thanh-toan", "thanh toán"],
  [/trang chu/, "/", "trang chủ"],
];

/** Lệnh mở trang ngắn ("mở trang ngân sách", "xem giỏ hàng"), không phải câu hỏi kèm theo. */
export function navCommand(t: string): Out | undefined {
  return ACT.nav.test(t) && t.replace(ACT.nav, "").trim().split(/\s+/).filter(Boolean).length <= 2 ? navigate(t) : undefined;
}

export function navigate(t: string): Out | undefined {
  for (const [re, href, label] of NAV)
    if (re.test(t)) return { route: "hanh_dong:mo_trang", blocks: [{ type: "do", action: { kind: "go", href }, done: `Đã mở ${label}.` }] };
  return undefined;
}

const NUM_WORDS: Record<string, number> = { mot: 1, dau: 1, "dau tien": 1, hai: 2, ba: 3, bon: 4, tu: 4, nam: 5, sau: 6 };

/** Câu tìm món trong lệnh mua: bỏ người nhận, lời lệnh, số tiền (chữ đã bỏ dấu). */
function buyQuery(t: string): string {
  return t
    // "mua 2 cái size XL", "lấy màu đen": phân loại, không phải tên món.
    .replace(/\b(size\s*|sz\s*|co\s+|so\s+)(\d{2}(?:[.,]5)?|[1-6]?x{0,4}l|[1-6]?x{1,4}s|s|m|l)\b/g, " ")
    // "tầm 300k", "trả tiền khi nhận", "rồi thanh toán luôn": giá, cách trả tiền – không phải tên món ("tầm" ≠ "tắm" khi đứng trước số).
    .replace(/\b(tam|khoang|duoi|tren|toi da|gia|khong qua)\s*(?=\d)/g, " ")
    .replace(/\b(tra tien|tra truoc|tra sau|ship cod|roi|xong|giup minh|cho minh)\b/g, " ")
    .replace(/\b((tot|re|xin|ngon|ben|mem) )?hon\b/g, " ")
    // "dùng mã giảm giá tốt nhất", "lưu vào yêu thích", "tìm … rồi đặt luôn": lời lệnh, không phải tên món.
    .replace(/\b((dung|ap|chon|lay|xai|kem) )?(ma giam( gia)?|ma khuyen mai|voucher|coupon|ma)( (tot|loi|re) nhat)?\b|\bfree ?ship\b|\bmien phi (giao|ship)( hang)?\b/g, " ")
    .replace(/^(tim kiem|tim|kiem)\b|\b(luu( lai)?|yeu thich|danh sach|tha tim)\b/g, " ")
    .replace(/\bmau\s+(den|trang|do|xanh( duong| la| navy| reu| ngoc| da troi)?|vang|hong|tim|xam|ghi|nau|be|cam|bac|kem|gold|vang dong)\b/g, " ")
    .replace(/\b(cho|tang|bieu)\s+(me|ma|bo|ba|ong|vo|chong|con|be|ban gai|ban trai|ban|nguoi yeu|em gai|em trai|em|anh trai|anh|chi gai|chi|sep|dong nghiep)(\s+(trai|gai))?(\s+\d{1,2}\s*tuoi)?\b/g, " ")
    .replace(/\b(mua|dat|order|lay|chot|giup|ho|gium|cho|toi|minh|em|tui|luon|ngay|lien|don|hang|them|vao|vo|gio|bo|nhe|nha|voi|a|di|mot|cai|chiec|doi|bo|mon|nay|giao|hoa toc|nhanh|gap|cod|tien mat|khi nhan|thanh toan|size|sz|co|so|mau|tot nhat|re nhat|ban chay nhat|ban chay|danh gia cao nhat|danh gia cao|nhieu nguoi mua nhat|loai)\b/g, " ")
    // Bỏ giá ("300k", "1,5 triệu", "500000") và số lượng đứng đầu ("2 áo thun"); giữ số đời máy ("airpods 4", "iphone 15").
    .replace(/\d+(?:[.,]\d+)*\s*(k|ngan|nghin|tr|trieu|cu|d|dong)\b|\b\d{4,}(?:[.,]\d+)*\b/g, " ")
    .replace(/^\s*\d{1,2}\s+/, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Món người dùng đang nói tới: "món 2", "cái rẻ nhất", "món này" (đang xem), hoặc tìm theo câu. */
export function resolveProduct(req: AssistantRequest, t: string, who: Who): { p?: Product; how: "shown" | "context" | "search" | "none"; query?: string } {
  const shown = (req.memory?.shown ?? []).map((id) => productById(id)).filter(Boolean) as Product[];
  const idx = t.match(/\b(?:mon|cai|so|san pham|lua chon)\s*(?:thu\s*)?(\d|mot|hai|ba|bon|tu|nam|sau|dau tien|dau)\b/);
  if (idx && shown.length) {
    const n = /\d/.test(idx[1]) ? Number(idx[1]) : NUM_WORDS[idx[1]];
    if (n && shown[n - 1]) return { p: shown[n - 1], how: "shown" };
  }
  // "mua cái rẻ hơn / tốt hơn" sau khi so sánh: chọn trong các món vừa xem, không tìm chữ "tốt hơn".
  if (shown.length && /(cai|mon|loai) (re|mem) (nhat|hon)/.test(t)) return { p: shown.reduce((a, b) => (a.price < b.price ? a : b)), how: "shown" };
  if (shown.length && /(cai|mon|loai) (tot|xin|ngon|ben|chat luong|danh gia cao)( nhat| hon)?(\W|$)/.test(t)) return { p: shown.reduce((a, b) => (qualityOf(b) > qualityOf(a) ? b : a)), how: "shown" };
  if (shown.length && /(cai|mon) ban chay nhat/.test(t)) return { p: shown.reduce((a, b) => (b.sold > a.sold ? b : a)), how: "shown" };
  if (shown.length && /(cai|mon) dau( tien)?\b|\bcai do\b|\bmon do\b/.test(t)) return { p: shown[0], how: "shown" };
  const ctx = req.context.product_id ? productById(req.context.product_id) : undefined;
  // "mua áo mưa": "mưa" bỏ dấu trùng lời lệnh "mua" – giữ lại trước khi lọc lời lệnh.
  const rain = /(?<![\p{L}])mưa(?![\p{L}])/iu;
  let query = rain.test(req.message.normalize("NFC")) ? buyQuery(fold(req.message.normalize("NFC").replace(new RegExp(rain, "giu"), " zrainz "))).replace(/zrainz/g, "mưa") : buyQuery(t);
  // "mua balo đi học chống gù": cả câu chỉ khớp lơ mơ ("balo học sinh") thì bỏ phần hoàn cảnh ("đi học") rồi tìm lại.
  const alt = buyQuery(fold(templateRest(req.message, true).join(" ")));
  const top = (q: string) => Math.max(0, ...findProducts({ query: q }, 5).map((h) => h.rel));
  if (alt && alt !== query && keywords(alt).length && top(query) < 8 && top(alt) >= 8) query = alt;
  if (ctx && (/(mon|cai|san pham) nay|\bno\b/.test(t) || keywords(query).length === 0)) return { p: ctx, how: "context" };
  if (keywords(query).length) {
    const m = parseMoney(t);
    const max = m ? (m.max ?? m.approx) : undefined;
    const sort = /re nhat/.test(t) ? "gia_thap" : /ban chay/.test(t) ? "ban_chay" : /(tot|xin|ngon|ben) nhat|danh gia cao/.test(t) ? "danh_gia" : "phu_hop";
    // Bỏ món chỉ là phụ kiện của thứ cần tìm ("túi đựng bình giữ nhiệt" khi cần bình giữ nhiệt).
    // Khớp yếu (rel < 8: "sữa" chỉ có trong "hạt điều nấu sữa") thì không mua bừa – để phần tìm hàng báo "chưa bán".
    // "áo thun nam cỡ M": trong các món khớp, ưu tiên món shop có đúng cỡ đó.
    const sz = t.match(/\b(?:size\s*|sz\s*|co\s+|so\s+)(\d{2}(?:[.,]5)?|[1-6]?x{0,4}l|[1-6]?x{1,4}s|s|m|l)\b/)?.[1];
    const hasSz = (p: Product) => !sz || p.options.some((o) => /size|cỡ|kích|số/iu.test(o.name) && o.values.some((x) => fold(x.label).split(/[^a-z0-9]+/).includes(sz)));
    const real = (xs: { p: Product; rel: number }[]) => {
      const ok = xs.filter((x) => x.rel >= 8 && !accessoryOf(fold(x.p.name), fold(query)));
      return ok.find((x) => hasSz(x.p)) ?? ok[0];
    };
    const cats = fashionCatsFor(query);
    const hit = (cats && real(findProducts({ query, max, min: m?.min, who, sort, cats }, sz ? 12 : 6))) || real(findProducts({ query, max, min: m?.min, who, sort }, sz ? 12 : 6)) || real(findProducts({ query, max, min: m?.min, sort, who: who.age ? { age: who.age } : undefined }, 6));
    if (hit) return { p: hit.p, how: "search" };
    return { how: "none", query };
  }
  if (ctx) return { p: ctx, how: "context" };
  return { how: "none" };
}

function prefsOf(t: string): { shipping: ShippingMethod; payment: PaymentMethod; voucher?: string } {
  const shipping: ShippingMethod = /hoa toc|giao nhanh|\bgap\b|trong ngay|cang nhanh|express/.test(t) ? "hoa_toc" : "tieu_chuan";
  const payment: PaymentMethod = /\bcod\b|khi nhan|tien mat|nhan hang (moi|roi) tra/.test(t) ? "cod" : "vi_mo_phong";
  const code = VOUCHERS.find((x) => hasPhrase(t, x.code.toLowerCase()))?.code;
  return { shipping, payment, voucher: code };
}

/** Mã giảm có lợi nhất cho các dòng này (nếu có). */
export function bestVoucher(lines: { price: number; quantity: number }[], method: ShippingMethod): string | undefined {
  const ql = lines.map((l) => ({ unit_price: l.price, quantity: l.quantity }));
  const base = quote(ql, method).total;
  const best = VOUCHERS.map((x) => ({ code: x.code, q: quote(ql, method, x.code) }))
    .filter((x) => !x.q.voucher_error && x.q.total < base)
    .sort((a, b) => a.q.total - b.q.total)[0];
  return best?.code;
}

function toCheckoutLines(lines: Line[]): CheckoutLine[] {
  return lines.flatMap((l) => {
    const p = productById(l.product_id);
    if (!p) return [];
    return [{ product: mini(p), options: l.options, quantity: l.quantity, option_values: Object.fromEntries(p.options.map((o) => [o.name, o.values.map((x) => x.label)])) }];
  });
}

async function checkoutBlock(req: AssistantRequest, t: string, lines: Line[], title: string, opts: { fromCart?: boolean; orders: () => Promise<OrderView[]>; now: Date }): Promise<Block | undefined> {
  const cl = toCheckoutLines(lines);
  if (!cl.length) return undefined;
  const pr = prefsOf(t);
  const voucher = pr.voucher ?? bestVoucher(cl.map((l) => ({ price: l.product.price, quantity: l.quantity })), pr.shipping);
  const total = quote(
    cl.map((l) => ({ unit_price: l.product.price, quantity: l.quantity })),
    pr.shipping,
    voucher,
  ).total;
  let budget_note: string | undefined;
  if (req.budget?.monthly) {
    const orders = await opts.orders().catch(() => []);
    const st = budgetState(req.budget, spendingOf(orders, vnMonth(opts.now)), opts.now, { total, byCat: {} });
    budget_note = st.level === "over" ? `⚠ Đơn này làm bạn vượt ngân sách tháng ${v(-(st.remaining ?? 0))}.` : `Sau đơn này, ngân sách tháng còn ${v(st.remaining ?? 0)} (đã dùng ${st.pct}%).`;
  }
  return { type: "checkout", title, lines: cl, shipping_method: pr.shipping, payment_method: pr.payment, voucher, from_cart: opts.fromCart, budget_note };
}

const linesOfCart = (req: AssistantRequest): Line[] => req.cart.filter((l) => l.selected !== false).map((l) => ({ product_id: l.product_id, options: l.options, quantity: l.quantity }));

export async function act(req: AssistantRequest, t: string, who: Who, deps: { orders: () => Promise<OrderView[]>; now: Date; skipBuy?: boolean }): Promise<Out | undefined> {
  // Mở trang
  // "mở giỏ hàng" → mở trang; "xem giỏ hàng dùng mã nào lợi nhất" là câu hỏi, để luật giỏ trả lời.
  const nav = navCommand(t);
  if (nav) return nav;

  // Thanh toán cả giỏ
  // "đặt hàng giúp mình" (không nói món nào): vừa soạn giỏ thì đặt giỏ đó, không thì thanh toán giỏ hàng.
  const bareOrder = /^(dat hang|dat don|chot don|dat luon|len don|dat)( giup| ho| gium| cho)?( minh| toi| em| tui)?( luon)?( nhe| nha| di| voi)?\W*$/.test(t);
  if (bareOrder && req.memory?.lines?.length) {
    const b = await checkoutBlock(req, t, req.memory.lines, `Đặt ${req.memory.lines.length} món TuTin vừa soạn`, deps);
    if (b) return { route: "hanh_dong:dat_gio_soan", blocks: [{ type: "text", text: "Phiếu đặt hàng cho các món vừa soạn đây. Món nào chưa chọn size thì chọn ngay trong phiếu." }, b] };
  }
  // "mua tai nghe rẻ nhất rồi thanh toán luôn": có tên món → mua ngay món đó, không phải thanh toán giỏ.
  if (bareOrder || (ACT.checkoutCart.test(t) && !(/^(mua|dat|lay|chot)\b/.test(t) && keywords(buyQuery(t)).length))) {
    const lines = linesOfCart(req);
    if (!lines.length) return { route: "hanh_dong:thanh_toan_gio", blocks: [{ type: "text", text: "Giỏ đang trống hoặc chưa chọn món nào. Bạn muốn mua gì, mình tìm và soạn phiếu đặt hàng luôn?" }] };
    const b = await checkoutBlock(req, t, lines, `Thanh toán ${lines.length} món trong giỏ`, { fromCart: true, ...deps });
    return b ? { route: "hanh_dong:thanh_toan_gio", blocks: [{ type: "text", text: "Mình đã soạn sẵn phiếu đặt hàng cho các món đang chọn trong giỏ, kèm mã giảm có lợi nhất. Bạn xem lại rồi bấm đặt nhé." }, b] } : undefined;
  }

  // Đặt / thêm giỏ các món vừa đề xuất (giỏ TuTin soạn)
  const proposed = req.memory?.lines ?? [];
  if (proposed.length && ACT.orderProposed.test(t)) {
    const b = await checkoutBlock(req, t, proposed, `Đặt ${proposed.length} món TuTin vừa soạn`, deps);
    if (b) return { route: "hanh_dong:dat_gio_soan", blocks: [{ type: "text", text: "Phiếu đặt hàng cho các món vừa soạn đây. Món nào chưa chọn size thì chọn ngay trong phiếu." }, b] };
  }
  if (proposed.length && ACT.addProposed.test(t)) {
    return { route: "hanh_dong:them_gio", blocks: [{ type: "do", action: { kind: "add_to_cart", lines: proposed }, done: `Đã thêm ${proposed.length} món vào giỏ.` }, { type: "suggest", items: ["Thanh toán giỏ hàng", "Giỏ này dùng mã nào lợi nhất?"] }] };
  }

  // Mua lại đơn cũ
  if (ACT.reorder.test(t)) {
    const orders = await deps.orders().catch(() => []);
    const code = t.match(/\bcm\s?(\d{5,6})\b/)?.[1];
    const o = (code ? orders.find((x) => x.id === `cm${code}`) : undefined) ?? (req.context.order_id ? orders.find((x) => x.id === req.context.order_id) : undefined) ?? orders.find((x) => x.status === "da_giao");
    if (!o) return { route: "hanh_dong:mua_lai", blocks: [{ type: "text", text: "Mình chưa thấy đơn nào để mua lại." }] };
    if (!productById(o.product_id)) return { route: "hanh_dong:mua_lai", blocks: [{ type: "text", text: `Món trong đơn ${o.code} đã ngừng bán trên Chợ Mẫu.` }] };
    // "mua lại đơn này size XL": đổi đúng phân loại size người dùng nói, phần còn lại giữ như đơn cũ.
    const options: Record<string, string> = Object.fromEntries(o.variant);
    const sz = t.match(/\b(?:size\s*|sz\s*|co\s+|so\s+)(\d{2}(?:[.,]5)?|[1-6]?x{0,4}l|[1-6]?x{1,4}s|s|m|l)\b/)?.[1];
    const nz = (x: string) => fold(x).replace(/\b(x{2,5})(l|s)\b/g, (_m, xs: string, e: string) => `${xs.length}x${e}`);
    const prod = productById(o.product_id)!;
    const sizeOpt = sz ? prod.options.find((op) => /size|cỡ|kích/iu.test(op.name)) : undefined;
    const sizeVal = sizeOpt?.values.find((x) => nz(x.label) === nz(sz!));
    if (sizeOpt && sizeVal) options[sizeOpt.name] = sizeVal.label;
    const b = await checkoutBlock(req, t, [{ product_id: o.product_id, options, quantity: qtyOf(t) ?? o.quantity }], `Mua lại đơn ${o.code}`, deps);
    const changed = sizeOpt && sizeVal ? `, đổi sang size ${sizeVal.label}` : sizeOpt && sz ? ` (món này không có size ${sz.toUpperCase()}, mình giữ size cũ – đổi trong phiếu nếu cần)` : "";
    return b ? { route: "hanh_dong:mua_lai", blocks: [{ type: "text", text: `Mua lại đúng món như đơn ${o.code}${changed || " và giữ phân loại cũ"}. Giá hiện tại có thể khác lần trước.` }, b] } : undefined;
  }

  const wantsAdd = ACT.addCart.test(t);
  const wantsFav = ACT.fav.test(t) && !wantsAdd;
  // "mua mùa này có gì hot", "mua gì cho mẹ": câu hỏi, không phải lệnh mua.
  const asking = /\b(co gi|gi hot|nao hot|mua gi|nen mua (gi|cai nao|loai nao))\b/.test(t);
  const wantsBuy = !wantsAdd && !wantsFav && !deps.skipBuy && !asking && ACT.buy.test(t);
  if (!wantsAdd && !wantsFav && !wantsBuy) return undefined;

  const { p, how, query } = resolveProduct(req, t, who);
  if (!p) {
    if (wantsBuy) return undefined; // để phần tìm hàng / soạn giỏ xử lý
    // Lấy lại chữ có dấu từ câu gốc để hiện cho người dùng.
    const shown = query ? req.message.split(/\s+/).filter((w) => keywords(query).some((k) => k.split(" ").includes(fold(w).replace(/[^a-z0-9]/g, "")))).join(" ") || query : undefined;
    if (shown) return { route: "hanh_dong", blocks: [{ type: "text", text: `Chợ Mẫu chưa bán “${shown}” nên mình chưa thêm được. Bạn thử tên khác, hoặc để mình tìm món gần giống?` }, { type: "suggest", items: [`Tìm ${shown}`] }] };
    return { route: "hanh_dong", blocks: [{ type: "text", text: "Bạn muốn thêm món nào? Mở trang sản phẩm rồi nhắn mình, hoặc nói tên món (vd “thêm tai nghe Baseus vào giỏ”)." }] };
  }
  if (wantsFav) return { route: "hanh_dong:yeu_thich", memory: { shown: [p.id] }, blocks: [{ type: "do", action: { kind: "favorite", product_id: p.id }, done: `Đã lưu “${p.name.slice(0, 50)}${p.name.length > 50 ? "…" : ""}” vào Yêu thích.` }] };

  // "mua món 2" sau khi tìm "giày nữ size 37": size đã nói ở lượt trước vẫn được dùng.
  const a = autoOptions(p, who, how === "shown" && req.memory?.ctx ? `${t} ${fold(req.memory.ctx)}` : t);
  const quantity = qtyOf(t) ?? 1;
  const line: Line = { product_id: p.id, options: a.options, quantity };
  const why = /re nhat/.test(t) ? "rẻ nhất trong các món khớp yêu cầu" : /ban chay/.test(t) ? "bán chạy nhất trong các món khớp yêu cầu" : /(tot|xin|ngon|ben) nhat|danh gia cao/.test(t) ? "được đánh giá tốt nhất trong các món khớp yêu cầu" : "khớp nhất với yêu cầu";
  const found = how === "search" ? `Mình chọn “${p.name.slice(0, 70)}${p.name.length > 70 ? "…" : ""}” (${v(p.price)}${p.rating ? `, ${p.rating.toLocaleString("vi-VN")}★` : ""}${p.sold ? `, đã bán ${p.sold.toLocaleString("vi-VN")}` : ""}) – ${why}. ` : "";
  const notes = (a.notes.length ? `Đã chọn ${a.notes.join(", ")}. ` : "") + (a.warn ? `${a.warn} ` : "");

  if (wantsAdd) {
    if (a.missing.length) {
      const opt = p.options.find((o) => o.name === a.missing[0])!;
      return {
        route: "hanh_dong:them_gio",
        memory: { shown: [p.id] },
        blocks: [{ type: "text", text: `${found}Bạn lấy ${opt.name.toLowerCase().replace(/^(chọn|lựa chọn)\s+/u, "")} nào?` }, { type: "suggest", items: opt.values.slice(0, 8).map((x) => `Thêm món này vào giỏ ${opt.name}: ${x.label}`) }],
      };
    }
    // "thêm … vào giỏ rồi thanh toán": thêm xong soạn luôn phiếu cho cả giỏ (gồm món vừa thêm).
    if (/\b(roi|xong|va|sau do|xong roi) (thanh toan|dat (hang|don|luon)|chot( don)?|tinh tien)\b/.test(t)) {
      const all = [...linesOfCart(req).filter((l) => !(l.product_id === line.product_id && JSON.stringify(l.options) === JSON.stringify(line.options))), line];
      const cb = await checkoutBlock(req, t, all, `Thanh toán ${all.length} món trong giỏ`, { fromCart: true, ...deps });
      if (cb)
        return {
          route: "hanh_dong:them_gio_thanh_toan",
          memory: { shown: [p.id], lines: [line] },
          blocks: [{ type: "do", action: { kind: "add_to_cart", lines: [line] }, done: `${found}${notes}Đã thêm vào giỏ. Phiếu thanh toán ${all.length > 1 ? `cả ${all.length} món trong giỏ` : "món này"} ở dưới – bạn xem lại rồi bấm đặt.` }, cb],
        };
    }
    return { route: "hanh_dong:them_gio", memory: { shown: [p.id], lines: [line] }, blocks: [{ type: "do", action: { kind: "add_to_cart", lines: [line] }, done: `${found}${notes}Đã thêm ${how === "search" ? "" : `“${p.name.slice(0, 50)}${p.name.length > 50 ? "…" : ""}”${Object.keys(a.options).length && !notes ? ` (${Object.values(a.options).join(", ")})` : ""} `}vào giỏ${quantity > 1 ? ` ${quantity} ${req.message.normalize("NFC").match(/\d+\s*(hộp|gói|đôi|bộ|chai|lọ|cuộn|túi|thùng|chiếc|cặp)(?![\p{L}])/iu)?.[1].toLowerCase() ?? "cái"}` : ""}.` }, { type: "suggest", items: ["Thanh toán giỏ hàng", "Mở giỏ hàng"] }] };
  }

  // Mua ngay → phiếu đặt hàng soạn sẵn
  const b = await checkoutBlock(req, t, [line], "Phiếu đặt hàng TuTin soạn sẵn", deps);
  if (!b) return undefined;
  const pr = prefsOf(t);
  return {
    route: "hanh_dong:mua_ngay",
    memory: { shown: [p.id], lines: [line] },
    blocks: [{ type: "text", text: `${found}${notes}Mình đã soạn sẵn phiếu đặt hàng${quantity > 1 ? ` ${quantity} ${req.message.normalize("NFC").match(/\d+\s*(hộp|gói|đôi|bộ|chai|lọ|cuộn|túi|thùng|chiếc|cặp)(?![\p{L}])/iu)?.[1].toLowerCase() ?? "cái"}` : ""}${a.missing.length ? ` – bạn chọn thêm ${a.missing.map((x) => x.toLowerCase().replace(/^(chọn|lựa chọn)\s+/u, "")).join(", ")} trong phiếu` : ""}${pr.shipping === "hoa_toc" || pr.payment === "cod" ? ` (${[pr.shipping === "hoa_toc" ? "giao hỏa tốc" : "", pr.payment === "cod" ? "trả tiền khi nhận hàng" : ""].filter(Boolean).join(", ")} như bạn dặn)` : ""}. Kiểm tra địa chỉ rồi bấm đặt là xong.${b.type === "checkout" && b.budget_note?.startsWith("⚠") ? ` Lưu ý: ${b.budget_note.slice(2)}` : ""}` }, b],
  };
}

export { vndShort };
