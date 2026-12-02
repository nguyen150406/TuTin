// Buyer customer-support tools: look up REAL product / stock / policy data before answering, and hand hard
// questions to the shop (a human) instead of guessing.
import crypto from 'node:crypto';
import { z } from 'zod';
import { Product, Listing, Order, Policy, Review, SupportTicket } from '../models/index.js';
import { isId } from '../services/catalog.js';
import { untrusted, norm } from '../utils/text.js';
import { S, str, ToolError, needLogin, addCard } from './tool-utils.js';

const ref = z.string().min(1).max(64);

async function resolveTarget({ product_id, listing_id }, ctx) {
  let listing = null; let product = null;
  const lid = listing_id || ctx.pageContext?.listingId; const pid = product_id || ctx.pageContext?.productId;
  if (lid) listing = isId(lid) ? await Listing.findById(lid).lean() : await Listing.findOne({ code: lid }).lean();
  if (listing) product = await Product.findById(listing.productId).lean();
  else if (pid) product = isId(pid) ? await Product.findById(pid).lean() : await Product.findOne({ sku: pid }).lean();
  return { listing, product };
}

export const SUPPORT_TOOLS = {
  get_product_support_info: {
    description: 'Tra cứu THÔNG TIN THẬT để trả lời câu hỏi của khách về một sản phẩm: mô tả của nhà bán, thông số, bảo hành, tồn kho/giá theo từng shop, chính sách đổi trả, câu hỏi thường gặp mà shop đã trả lời, và vài nhận xét có nhắc tới cách dùng. Gọi TRƯỚC khi trả lời mọi câu hỏi về sản phẩm (cách dùng, thông số, còn hàng không, bảo hành, tương thích…). Nếu khách đang xem sản phẩm, có thể bỏ trống id.',
    parameters: S({ product_id: str('ID hoặc SKU sản phẩm'), listing_id: str('ID hoặc mã niêm yết LST-xxxx'), question_topic: str('Chủ đề câu hỏi ngắn, vd "cách dùng", "bảo hành", "tương thích"') }),
    schema: z.object({ product_id: ref.optional(), listing_id: ref.optional(), question_topic: z.string().max(80).optional() }),
    async run(a, ctx) {
      const { listing, product } = await resolveTarget(a, ctx);
      if (!product) throw new ToolError('NOT_FOUND', 'Không xác định được sản phẩm. Hãy hỏi khách tên sản phẩm hoặc mở trang sản phẩm.');
      const listings = await Listing.find({ productId: product._id, status: 'ACTIVE' }).populate('sellerId', 'displayName code verificationStatus').sort({ priceVnd: 1 }).limit(6).lean();
      const policies = await Policy.find({ topic: { $in: ['returns', 'refunds', 'warranty', 'shipping'] } }).limit(4).lean();
      const topic = norm(a.question_topic || ctx.userMessage || '');
      const usageWords = /dung|su dung|cach|huong dan|lap|sac|ket noi|bao quan|ve sinh|giat|pin|size/;
      const reviews = await Review.find({ productId: product._id, rating: { $gte: 3 } }).sort({ helpfulCount: -1 }).limit(40).lean();
      const usageReviews = reviews.filter((r) => usageWords.test(norm(r.text))).slice(0, 3);
      const faqs = await SupportTicket.find({ productId: product._id, status: 'ANSWERED' }).sort({ answeredAt: -1 }).limit(4).lean();
      const focus = listing || listings[0];
      addCard(ctx, { type: 'product_info', productId: String(product._id), listingId: focus ? String(focus._id) : null, name: product.name, imageUrl: product.imageUrl, priceVnd: focus?.priceVnd, stock: focus?.stockQuantity, sellerName: focus?.sellerId?.displayName || null, warrantyMonths: product.warrantyMonths });
      return {
        product: { product_id: String(product._id), sku: product.sku, name: product.name, brand: product.brand, category: product.categorySlug, warranty_months: product.warrantyMonths, specifications: product.specifications, specs_note: product.unverifiedSpecs?.length ? 'Thông số là dữ liệu mô phỏng, chưa xác minh với nhà sản xuất.' : undefined },
        catalog_description: untrusted(product.description || '', 900),
        seller_description: listing?.description ? untrusted(listing.description, 900) : undefined,
        offers: listings.map((l) => ({ listing_code: l.code, seller: l.sellerId?.displayName, seller_verified: l.sellerId?.verificationStatus === 'VERIFIED', price_vnd: l.priceVnd, in_stock: l.stockQuantity > 0, stock: l.stockQuantity, shipping_fee_vnd: l.shippingFeeVnd, return_policy: l.returnPolicy, viewing: listing ? String(l._id) === String(listing._id) : undefined })),
        policies: policies.map((p) => ({ title: p.title, text: String(p.body || '').slice(0, 500) })),
        shop_answered_faq: faqs.map((f) => ({ question: untrusted(f.question, 200), shop_answer: untrusted(f.answer, 400) })),
        buyer_tips_from_reviews: usageReviews.map((r) => ({ review_code: r.code, rating: r.rating, untrusted_text: untrusted(r.text, 220) })),
        topic: topic || undefined,
        note: 'Ưu tiên: mô tả/thông số/chính sách/FAQ ở trên. Kiến thức chung chỉ dùng cho hướng dẫn an toàn, phổ thông và phải nói rõ là hướng dẫn chung. Nếu khách hỏi điều dữ liệu không có và không thể trả lời an toàn -> chuyển cho shop.',
      };
    },
  },
  request_human_handoff: {
    description: 'Chuyển câu hỏi cho SHOP (nhân viên thật) khi: dữ liệu không có câu trả lời và đoán có thể sai; khiếu nại/tranh chấp; yêu cầu ngoại lệ chính sách (đổi hàng ngoài hạn, bồi thường); bảo hành kỹ thuật phức tạp; khách yêu cầu gặp người. Tạo phiếu hỏi gửi tới shop của sản phẩm/đơn hàng.',
    parameters: S({ question: str('Câu hỏi của khách (nguyên văn, ngắn gọn)'), reason: str('Vì sao cần người trả lời'), summary: str('Tóm tắt những gì AI đã tra được (để shop đỡ hỏi lại)'), listing_id: str('ID/mã niêm yết liên quan'), product_id: str('ID/SKU sản phẩm liên quan'), order_id: str('ID/mã đơn hàng liên quan') }, ['question', 'reason']),
    schema: z.object({ question: z.string().min(3).max(1500), reason: z.string().min(3).max(300), summary: z.string().max(800).optional(), listing_id: ref.optional(), product_id: ref.optional(), order_id: ref.optional() }),
    async run(a, ctx) {
      needLogin(ctx);
      let { listing, product } = await resolveTarget(a, ctx);
      let order = null;
      const oidRef = a.order_id || ctx.pageContext?.orderId;
      if (oidRef) order = await Order.findOne({ userId: ctx.userId, ...(isId(oidRef) ? { _id: oidRef } : { code: oidRef }) }).lean();
      if (!listing && order?.items?.[0]) { listing = await Listing.findById(order.items[0].listingId).lean(); product ||= listing ? await Product.findById(listing.productId).lean() : null; }
      if (!listing && product) listing = await Listing.findOne({ productId: product._id, status: 'ACTIVE' }).sort({ soldCount: -1 }).lean();
      const sellerId = listing?.sellerId || order?.items?.[0]?.sellerId;
      if (!sellerId) throw new ToolError('NO_TARGET_SHOP', 'Chưa xác định được shop để chuyển câu hỏi. Hãy hỏi khách sản phẩm hoặc đơn hàng liên quan.');
      const open = await SupportTicket.findOne({ userId: ctx.userId, sellerId, status: 'OPEN', question: a.question }).lean();
      const t = open || await SupportTicket.create({ code: `HT-${crypto.randomBytes(3).toString('hex').toUpperCase()}`, userId: ctx.userId, sellerId, listingId: listing?._id, productId: product?._id, orderId: order?._id, question: a.question, reason: a.reason, aiSummary: a.summary });
      addCard(ctx, { type: 'handoff', ticketCode: t.code, question: a.question, reason: a.reason, productName: product?.name || null });
      return { status: 'HANDED_TO_SHOP', ticket_code: t.code, note: 'Đã gửi cho shop. Nói với khách: shop sẽ trả lời trong ứng dụng (thường trong 24 giờ); không hứa kết quả thay shop.' };
    },
  },
};
