// Tools for the Deals (best seller from a product / screenshot) and Returns agents.
import { z } from 'zod';
import { Order, ReturnRequest } from '../models/index.js';
import { rankOffers } from '../services/offers.js';
import { describeOrder, previewReturn, serializeReturn, createReturn, REASON_CODES, REASONS, RETURN_WINDOW_DAYS } from '../services/returns.js';
import { isId } from '../services/catalog.js';
import { norm, isReturnIntent } from '../utils/text.js';
import { S, str, int, ToolError, needLogin, addCard } from './tool-utils.js';

const ref = z.string().min(1).max(64);

async function resolveReturnTarget(a, ctx) {
  let orderRef = a.order_id; let itemRef = a.item_id || a.item_name_hint;
  if (!orderRef) {
    const hint = norm(a.item_name_hint || '');
    const orders = await Order.find({ userId: ctx.userId, status: { $in: ['PAID', 'COMPLETED'] } }).sort({ placedAt: -1 }).limit(10);
    const hits = [];
    for (const o of orders) {
      const d = await describeOrder(o);
      for (const it of d.items) if ((a.item_id && it.itemId === a.item_id) || (hint && (norm(it.name).includes(hint) || hint.includes(norm(it.name))))) hits.push({ order: d, item: it });
    }
    const usable = hits.filter((h) => h.item.returnable);
    const pick = usable.length ? usable : hits;
    if (pick.length === 0) throw new ToolError('ITEM_NOT_FOUND', 'Không tìm thấy sản phẩm đó trong các đơn gần đây. Hãy dùng list_my_orders để xem đơn của người dùng.');
    if (pick.length > 1) return { status: 'AMBIGUOUS', note: 'Có nhiều sản phẩm khớp; hãy hỏi người dùng chọn sản phẩm nào.', candidates: pick.slice(0, 5).map((h) => ({ order_code: h.order.code, order_id: h.order.orderId, item_id: h.item.itemId, name: h.item.name, seller: h.item.seller, returnable: h.item.returnable })) };
    orderRef = pick[0].order.orderId; itemRef = pick[0].item.itemId;
  }
  return { orderRef, itemRef };
}

export const EXTRA_TOOLS = {
  find_best_offers: {
    description: 'Với MỘT sản phẩm, xếp hạng tất cả shop đang bán theo giá + phí ship và độ tin cậy (chỉ số rủi ro tính bằng mã) để tìm shop RẺ NHẤT và UY TÍN NHẤT. Dùng sau khi đã xác định đúng sản phẩm (ví dụ từ ảnh chụp màn hình).',
    parameters: S({ product_id: str('ID hoặc SKU sản phẩm trong danh mục TrustMart'), screenshot_price_vnd: int('Giá hiển thị trong ảnh chụp màn hình của người dùng, theo VND (tùy chọn, để so sánh)') }, ['product_id']),
    schema: z.object({ product_id: ref, screenshot_price_vnd: z.number().int().min(0).max(1e10).optional() }),
    async run(a, ctx) {
      const r = await rankOffers(a.product_id, { screenshotPriceVnd: a.screenshot_price_vnd });
      if (r.error === 'PRODUCT_NOT_FOUND') throw new ToolError('NOT_FOUND', 'Không tìm thấy sản phẩm trong danh mục.');
      if (r.error === 'NO_OFFERS') return { product: r.product, offers: [], note: 'Hiện không có shop nào đang bán còn hàng cho sản phẩm này.' };
      addCard(ctx, { type: 'best_offer', ...r });
      const o = (x) => ({ listing_id: x.listingId, listing_code: x.code, seller: x.seller.name, seller_code: x.seller.code, seller_verification: x.seller.verificationStatus, price_vnd: x.priceVnd, shipping_fee_vnd: x.shippingFeeVnd, total_vnd: x.totalVnd,
        sold: x.soldCount, rating: x.avgRating, review_count: x.reviewCount, risk_band: x.risk.band, risk_index_0_100: x.risk.score, top_risk_signals: x.risk.topSignals, evidence_ids: x.risk.evidenceRefs, flags: x.flags });
      return { product: { id: r.product.id, sku: r.product.sku, name: r.product.name }, offers: r.offers.map(o), recommended_listing_id: r.recommendedListingId, cheapest_listing_id: r.cheapestListingId, most_trusted_listing_id: r.mostTrustedListingId,
        selection_rule: r.rule, notes: r.notes, screenshot_comparison: r.screenshotComparison, note: 'Chỉ số rủi ro là chỉ báo kinh nghiệm, không phải xác suất. Kết quả đã được máy chủ xếp hạng; hãy giải thích, đừng tự xếp lại.' };
    },
  },

  list_my_orders: {
    description: 'Liệt kê các đơn hàng gần đây của người dùng (tối đa 8) kèm từng sản phẩm, mã sản phẩm trong đơn (item_id) và việc có thể trả hàng ngay hay không (và lý do nếu không).',
    parameters: S({ limit: int('Số đơn tối đa (1-8)') }), schema: z.object({ limit: z.number().int().min(1).max(8).optional() }),
    async run(a, ctx) {
      needLogin(ctx);
      const orders = await Order.find({ userId: ctx.userId, status: { $in: ['PAID', 'COMPLETED', 'REFUNDED', 'PENDING_PAYMENT'] } }).sort({ placedAt: -1 }).limit(a.limit || 5);
      if (!orders.length) return { orders: [], note: 'Người dùng chưa có đơn hàng nào.' };
      const out = [];
      for (const o of orders) { const d = await describeOrder(o); out.push({ order_id: d.orderId, order_code: d.code, status: d.status, placed_at: d.placedAt?.toISOString?.().slice(0, 10), days_left_to_return: d.daysLeft, items: d.items.map((i) => ({ item_id: i.itemId, name: i.name, seller: i.seller, quantity: i.quantity, unit_price_vnd: i.unitPriceVnd, returnable: i.returnable, not_returnable_reason: i.blocker?.message })) }); }
      return { return_window_days: RETURN_WINDOW_DAYS, orders: out };
    },
  },

  prepare_return_request: {
    description: 'Kiểm tra điều kiện trả hàng/hoàn tiền và soạn sẵn yêu cầu cho người dùng xác nhận. KHÔNG tự gửi yêu cầu: người dùng phải bấm nút xác nhận trên giao diện. Có thể truyền order_id + item_id, hoặc chỉ item_name_hint để hệ thống tự tìm trong các đơn gần đây.',
    parameters: S({
      order_id: str('ID hoặc mã đơn (TM-...), tùy chọn nếu có item_name_hint'), item_id: str('item_id của sản phẩm trong đơn (từ list_my_orders)'), item_name_hint: str('Từ khóa tên sản phẩm người dùng nhắc tới, ví dụ "áo sơ mi"'),
      quantity: int('Số lượng muốn trả (mặc định 1)'),
      reason_code: str('Lý do: WRONG_ITEM (giao sai màu/size/mẫu), DEFECTIVE (lỗi/hỏng), DAMAGED (móp/vỡ), MISSING_ITEM (thiếu hàng/phụ kiện), NOT_AS_DESCRIBED (không đúng mô tả), SUSPECTED_FAKE (nghi hàng giả), CHANGED_MIND (đổi ý)', { enum: REASON_CODES }),
      reason_detail: str('Mô tả ngắn lý do bằng lời của người dùng (tối đa 300 ký tự)'),
    }, ['reason_code']),
    schema: z.object({ order_id: ref.optional(), item_id: ref.optional(), item_name_hint: z.string().max(120).optional(), quantity: z.number().int().min(1).max(50).optional(), reason_code: z.enum(REASON_CODES), reason_detail: z.string().max(300).optional() }),
    async run(a, ctx) {
      needLogin(ctx);
      const target = await resolveReturnTarget(a, ctx);
      if (target.status) return target;
      const { orderRef, itemRef } = target;
      const p = await previewReturn(ctx.userId, { orderRef, itemRef, quantity: a.quantity || 1, reasonCode: a.reason_code, reasonDetail: a.reason_detail || '' });
      if (!p.ok) return { status: 'NOT_ELIGIBLE', issues: p.issues, policy: `Đổi trả trong ${RETURN_WINDOW_DAYS} ngày kể từ ngày đặt.`, order_items: p.order?.items?.map?.((i) => ({ item_id: i.itemId, name: i.name })) };
      addCard(ctx, { type: 'return_confirm', orderId: p.order.id, orderCode: p.order.code, itemId: p.item.itemId, itemName: p.item.name, seller: p.item.seller, unitPriceVnd: p.item.unitPriceVnd, quantity: p.quantity,
        reasonCode: p.reason.code, reasonLabel: p.reason.label, reasonDetail: p.reasonDetail, refund: p.refund, process: p.process, daysLeft: p.order.daysLeft, policy: p.policy, confirmToken: p.confirmToken });
      return { status: 'AWAITING_USER_CONFIRMATION', order_code: p.order.code, item: p.item.name, seller: p.item.seller, quantity: p.quantity, reason: p.reason.label, refund_total_vnd: p.refund.totalVnd, refund_items_vnd: p.refund.itemsVnd, refund_shipping_vnd: p.refund.shippingRefundVnd,
        refund_method: p.refund.method, auto_approved: p.process.autoApproved, return_shipping_paid_by: p.process.returnShippingBy, process_note: p.process.note, days_left_in_window: p.order.daysLeft,
        note: 'Yêu cầu CHƯA được gửi. Đã hiển thị thẻ xác nhận; người dùng phải bấm "Gửi yêu cầu trả hàng". Tiền hoàn do máy chủ tính. Hoàn tiền là mô phỏng.' };
    },
  },

  submit_return_request: {
    description: 'GỬI NGAY yêu cầu trả hàng/hoàn tiền cho người dùng (dùng khi chính người dùng vừa yêu cầu rõ ràng muốn trả một món). Máy chủ tự kiểm tra điều kiện, tính tiền hoàn và chỉ gửi khi tin nhắn của người dùng thể hiện ý định trả hàng; nếu không chắc chắn sẽ chuyển thành bước chờ người dùng xác nhận. Nếu chưa chắc đúng sản phẩm hoặc có nhiều sản phẩm khớp thì KHÔNG gọi công cụ này.',
    parameters: S({
      order_id: str('ID hoặc mã đơn, tùy chọn nếu có item_name_hint'), item_id: str('item_id trong đơn (từ list_my_orders)'), item_name_hint: str('Từ khóa tên sản phẩm người dùng nhắc tới'), quantity: int('Số lượng trả (mặc định 1)'),
      reason_code: str('Mã lý do trả hàng', { enum: REASON_CODES }), reason_detail: str('Mô tả ngắn lý do bằng lời người dùng (tối đa 300 ký tự)'),
    }, ['reason_code']),
    schema: z.object({ order_id: ref.optional(), item_id: ref.optional(), item_name_hint: z.string().max(120).optional(), quantity: z.number().int().min(1).max(50).optional(), reason_code: z.enum(REASON_CODES), reason_detail: z.string().max(300).optional() }),
    async run(a, ctx) {
      needLogin(ctx);
      const target = await resolveReturnTarget(a, ctx);
      if (target.status) return target;
      const p = await previewReturn(ctx.userId, { orderRef: target.orderRef, itemRef: target.itemRef, quantity: a.quantity || 1, reasonCode: a.reason_code, reasonDetail: a.reason_detail || '' });
      if (!p.ok) return { status: 'NOT_ELIGIBLE', issues: p.issues, policy: `Đổi trả trong ${RETURN_WINDOW_DAYS} ngày kể từ ngày đặt.` };
      const guardOk = isReturnIntent(ctx.userMessage) && !ctx.returnSubmitted; // checked on the user's own words, not on what the model claims
      if (!guardOk) {
        addCard(ctx, { type: 'return_confirm', orderId: p.order.id, orderCode: p.order.code, itemId: p.item.itemId, itemName: p.item.name, seller: p.item.seller, unitPriceVnd: p.item.unitPriceVnd, quantity: p.quantity, reasonCode: p.reason.code, reasonLabel: p.reason.label, reasonDetail: p.reasonDetail, refund: p.refund, process: p.process, daysLeft: p.order.daysLeft, policy: p.policy, confirmToken: p.confirmToken });
        return { status: 'AWAITING_USER_CONFIRMATION', refund_total_vnd: p.refund.totalVnd, note: 'Chưa gửi yêu cầu: cần người dùng bấm xác nhận trên giao diện.' };
      }
      ctx.returnSubmitted = true;
      const { request, replayed } = await createReturn(ctx.userId, { confirm: true, confirmToken: p.confirmToken, idempotencyKey: `ai-${ctx.requestId}-${p.item.itemId}`, orderId: p.order.id, itemId: p.item.itemId, quantity: p.quantity, reasonCode: a.reason_code, reasonDetail: a.reason_detail || '', via: 'AI_ASSISTANT' });
      const s = serializeReturn(request);
      addCard(ctx, { type: 'return_status', ...s, justSubmitted: true });
      return { status: 'SUBMITTED', replayed, return_id: s.id, code: s.code, item: s.name, seller: s.seller, quantity: s.quantity, reason: s.reasonLabel, refund_amount_vnd: s.refundAmountVnd, refund_shipping_vnd: s.shippingRefundVnd,
        request_status: s.status, request_status_label: s.statusLabel, auto_approved: s.status === 'APPROVED', pickup_code: s.pickupCode, return_shipping_paid_by: s.returnShippingBy, order_code: p.order.code,
        note: 'Yêu cầu đã được tạo (đã ghi nhật ký). Hoàn tiền là mô phỏng. Người dùng có thể hủy yêu cầu trước khi gửi hàng.' };
    },
  },

  get_return_status: {
    description: 'Xem trạng thái yêu cầu trả hàng/hoàn tiền của người dùng (yêu cầu mới nhất nếu không chỉ định).',
    parameters: S({ return_id: str('ID hoặc mã yêu cầu (RT-...), tùy chọn') }), schema: z.object({ return_id: ref.optional() }),
    async run(a, ctx) {
      needLogin(ctx);
      const q = a.return_id ? (isId(a.return_id) ? { _id: a.return_id } : { code: a.return_id }) : {};
      const r = await ReturnRequest.findOne({ ...q, userId: ctx.userId }).sort({ createdAt: -1 });
      if (!r) throw new ToolError('NOT_FOUND', 'Không có yêu cầu trả hàng nào.');
      const s = serializeReturn(r);
      addCard(ctx, { type: 'return_status', ...s });
      return { return_id: s.id, code: s.code, item: s.name, status: s.status, status_label: s.statusLabel, refund_amount_vnd: s.refundAmountVnd, reason: s.reasonLabel, timeline: s.timeline.map((t) => ({ status: t.status, note: t.note, at: t.at })) };
    },
  },
};
void REASONS;
