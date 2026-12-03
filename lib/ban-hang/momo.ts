import { createHmac, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { and, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/lib/db";
import { ban_hang_momo_payments, ban_hang_orders, ban_hang_products } from "@/lib/db/schema";
import { env } from "@/lib/env";
import { BhError } from "./auth";

// Thu tiền đơn bán ngoài sàn (Facebook, Zalo, tại chỗ) qua cổng thanh toán MoMo – ví MoMo, kiểu "captureWallet".
// Người bán chọn món → TuTin tạo yêu cầu thanh toán trên MoMo → khách quét QR / mở link trả tiền → MoMo báo kết quả (IPN)
// → TuTin ghi đơn vào kênh "QR MoMo", trừ tồn kho, rồi trợ lý chia lại tồn kho giữa các sàn nếu cần.
// - Chữ ký: HMAC-SHA256 trên chuỗi "khóa=giá trị" của các trường, xếp tên trường theo a→z (tài liệu MoMo).
// - Không tin một mình thông báo: chữ ký sai, hoặc người bán bấm "kiểm tra" → hỏi lại MoMo (API query) rồi mới ghi.
// - Số tiền do code tính từ giá sản phẩm của shop; đơn chỉ được ghi khi MoMo xác nhận đúng số tiền đó.
// - Mặc định là môi trường thử nghiệm của MoMo (test-payment.momo.vn): tiền không thật. Chạy thật cần hợp đồng đối tác
//   với MoMo và khóa production.

export const MOMO_MIN_VND = 1_000;
export const MOMO_MAX_VND = 50_000_000;
/** MoMo đang chờ khách xác nhận / đang xử lý → chưa kết luận. */
const PENDING_CODES = new Set([1000, 7000, 7002, 9000]);

export type MomoConfig = { partnerCode: string; accessKey: string; secretKey: string; apiUrl: string; env: "sandbox" | "production" };

export function momoConfig(): MomoConfig | null {
  const e = env();
  if (!e.MOMO_PARTNER_CODE || !e.MOMO_ACCESS_KEY || !e.MOMO_SECRET_KEY) return null;
  const apiUrl = e.MOMO_API_URL.replace(/\/+$/, "");
  return { partnerCode: e.MOMO_PARTNER_CODE, accessKey: e.MOMO_ACCESS_KEY, secretKey: e.MOMO_SECRET_KEY, apiUrl, env: /test-payment\.momo\.vn/.test(apiUrl) ? "sandbox" : "production" };
}

export const CREATE_FIELDS = ["accessKey", "amount", "extraData", "ipnUrl", "orderId", "orderInfo", "partnerCode", "redirectUrl", "requestId", "requestType"] as const;
export const RESULT_FIELDS = ["accessKey", "amount", "extraData", "message", "orderId", "orderInfo", "orderType", "partnerCode", "payType", "requestId", "responseTime", "resultCode", "transId"] as const;
export const QUERY_FIELDS = ["accessKey", "orderId", "partnerCode", "requestId"] as const;

export const rawSignature = (fields: readonly string[], data: Record<string, unknown>) => fields.map((k) => `${k}=${data[k] ?? ""}`).join("&");
export const hmac = (raw: string, secret: string) => createHmac("sha256", secret).update(raw).digest("hex");

export function verifySignature(fields: readonly string[], data: Record<string, unknown>, cfg: MomoConfig): boolean {
  const got = String(data.signature ?? "");
  if (!/^[0-9a-f]{64}$/i.test(got)) return false;
  const want = hmac(rawSignature(fields, { ...data, accessKey: cfg.accessKey }), cfg.secretKey);
  return timingSafeEqual(Buffer.from(got.toLowerCase()), Buffer.from(want));
}

// ---------------------------------------------------------------- trang khách được đưa về (redirectUrl)
export type RedirectOutcome = { state: "thanh_cong" | "that_bai" | "dang_xu_ly" | "chua_xac_nhan"; title: string; message: string; orderId: string };

/**
 * Nội dung trang /ban-hang/momo-xong. Tham số trên địa chỉ trang ai cũng gõ được, nên chỉ báo thành công / số tiền khi chữ ký
 * MoMo đúng; không kiểm được (sai chữ ký, máy chủ chưa cấu hình MoMo) thì nói trung tính. Trang này không ghi đơn.
 */
export function redirectOutcome(q: Record<string, string | string[] | undefined>, cfg: MomoConfig | null): RedirectOutcome {
  const data: Record<string, string> = {};
  for (const [k, v] of Object.entries(q)) data[k] = (Array.isArray(v) ? v[0] : v) ?? "";
  const orderId = (data.orderId ?? "").replace(/[^\w.-]/g, "").slice(0, 40);
  if (!cfg || !verifySignature(RESULT_FIELDS, data, cfg)) {
    return { state: "chua_xac_nhan", title: "Chưa xác nhận được kết quả", message: "Trang này chưa xác nhận được giao dịch. Shop sẽ báo cho bạn khi nhận được tiền; bạn cũng có thể xem lại lịch sử giao dịch trong ví.", orderId };
  }
  const code = Number(data.resultCode);
  const amount = Number(data.amount);
  if (code === 0) {
    const money = Number.isFinite(amount) && amount > 0 ? `${amount.toLocaleString("vi-VN")}đ` : "khoản thanh toán";
    return { state: "thanh_cong", title: "Thanh toán thành công", message: `Cảm ơn bạn! Shop đã nhận ${money} qua MoMo.`, orderId };
  }
  if (PENDING_CODES.has(code)) return { state: "dang_xu_ly", title: "Giao dịch đang xử lý", message: "Giao dịch chưa có kết quả cuối. Shop sẽ báo cho bạn khi nhận được tiền.", orderId };
  return { state: "that_bai", title: "Thanh toán chưa thành công", message: "Giao dịch đã bị hủy hoặc chưa hoàn tất. Bạn có thể mở lại link thanh toán shop gửi để thử lại.", orderId };
}

type Fetch = typeof fetch;
async function post(cfg: MomoConfig, path: string, body: Record<string, unknown>, fetchImpl: Fetch = fetch) {
  let res: Response;
  try {
    res = await fetchImpl(`${cfg.apiUrl}${path}`, { method: "POST", headers: { "Content-Type": "application/json; charset=UTF-8" }, body: JSON.stringify(body), signal: AbortSignal.timeout(20_000) });
  } catch {
    throw new BhError(502, "momo_khong_ket_noi", "Không kết nối được MoMo, bạn thử lại sau ít phút nhé.");
  }
  const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (!data) throw new BhError(502, "momo_loi", `MoMo trả lời không đọc được (HTTP ${res.status}).`);
  return data;
}

// ---------------------------------------------------------------- tạo yêu cầu thanh toán
export const CreatePaymentInput = z.object({
  items: z
    .array(
      z.object({
        sku: z.string().trim().min(1).max(120),
        quantity: z.number().int().min(1).max(999),
        /** Giá bán cho khách này (bỏ trống = giá bán của sản phẩm trong TuTin). */
        unit_price_vnd: z.number().int().min(0).max(MOMO_MAX_VND).optional(),
      }),
    )
    .min(1, "Chọn ít nhất một sản phẩm")
    .max(20),
  note: z.string().trim().max(120).optional(),
});
export type CreatePaymentRequest = z.infer<typeof CreatePaymentInput>;

/** orderId của MoMo: chữ và số, duy nhất. Tiền tố TT để người bán nhận ra đơn tạo từ TuTin. */
const newOrderId = () => `TT${Date.now().toString(36).toUpperCase()}${randomBytes(3).toString("hex").toUpperCase()}`;

export async function createPayment(
  db: Db,
  account: { id: string; shop_name: string },
  input: CreatePaymentRequest,
  opts: { cfg: MomoConfig; appUrl: string; fetchImpl?: Fetch },
) {
  const skus = [...new Set(input.items.map((i) => i.sku))];
  const prods = await db
    .select()
    .from(ban_hang_products)
    .where(and(eq(ban_hang_products.account_id, account.id), inArray(ban_hang_products.sku, skus)));
  const bySku = new Map(prods.map((p) => [p.sku, p]));
  const merged = new Map<string, { sku: string; name: string; quantity: number; unit_price_vnd: number }>();
  for (const it of input.items) {
    const p = bySku.get(it.sku);
    if (!p) throw new BhError(404, "khong_thay_san_pham", `Không tìm thấy sản phẩm ${it.sku} trong shop.`);
    const price = it.unit_price_vnd ?? p.price_vnd;
    if (price == null || price <= 0) throw new BhError(400, "thieu_gia", `${p.name} chưa có giá bán – nhập giá cho món này.`);
    const e = merged.get(it.sku);
    if (e && e.unit_price_vnd !== price) throw new BhError(400, "trung_san_pham", `${p.name} bị chọn 2 lần với 2 giá khác nhau.`);
    merged.set(it.sku, { sku: it.sku, name: p.name, quantity: (e?.quantity ?? 0) + it.quantity, unit_price_vnd: price });
  }
  const items = [...merged.values()];
  for (const it of items) {
    const stock = bySku.get(it.sku)!.stock;
    if (stock != null && stock < it.quantity) throw new BhError(409, "khong_du_hang", `${it.name} trong kho chỉ còn ${Math.max(0, stock)} món.`);
  }
  const amount = items.reduce((t, i) => t + i.unit_price_vnd * i.quantity, 0);
  if (amount < MOMO_MIN_VND || amount > MOMO_MAX_VND) throw new BhError(400, "so_tien_khong_hop_le", `Số tiền một lần thanh toán MoMo phải từ ${MOMO_MIN_VND.toLocaleString("vi-VN")}đ đến ${MOMO_MAX_VND.toLocaleString("vi-VN")}đ.`);

  const { cfg } = opts;
  const orderId = newOrderId();
  const requestId = randomUUID();
  const what = items.map((i) => `${i.quantity} ${i.name}`).join(", ");
  const orderInfo = `${account.shop_name}: ${what}`.slice(0, 200);
  const base = opts.appUrl.replace(/\/+$/, "");
  const body: Record<string, unknown> = {
    partnerCode: cfg.partnerCode,
    requestId,
    amount,
    orderId,
    orderInfo,
    redirectUrl: `${base}/ban-hang/momo-xong`,
    ipnUrl: `${base}/api/ban-hang/momo/ipn`,
    requestType: "captureWallet",
    extraData: "",
    lang: "vi",
  };
  body.signature = hmac(rawSignature(CREATE_FIELDS, { ...body, accessKey: cfg.accessKey }), cfg.secretKey);
  const r = await post(cfg, "/v2/gateway/api/create", body, opts.fetchImpl);
  if (Number(r.resultCode) !== 0 || typeof r.payUrl !== "string")
    throw new BhError(502, "momo_tu_choi", `MoMo chưa tạo được thanh toán: ${String(r.message ?? "không rõ lý do")} (mã ${String(r.resultCode ?? "?")}).`);
  const row = {
    id: randomUUID(),
    account_id: account.id,
    order_id: orderId,
    request_id: requestId,
    amount_vnd: amount,
    items,
    note: input.note || null,
    pay_url: r.payUrl,
    qr_data: typeof r.qrCodeUrl === "string" ? r.qrCodeUrl : null,
    deeplink: typeof r.deeplink === "string" ? r.deeplink : null,
    status: "cho_thanh_toan",
    env: cfg.env,
    created_at: new Date(),
  };
  await db.insert(ban_hang_momo_payments).values(row);
  return { ...row, result_code: null, message: null, trans_id: null, pay_type: null, paid_at: null };
}

export type MomoPayment = typeof ban_hang_momo_payments.$inferSelect;

// ---------------------------------------------------------------- kết quả thanh toán
type Outcome = { resultCode: number; amount: number; transId: string | null; payType: string | null; message: string | null };

/**
 * Ghi kết quả MoMo đã xác nhận. Thành công (đúng số tiền) → đơn vào kênh QR MoMo + trừ tồn kho, chỉ một lần
 * (cập nhật có điều kiện). Trả `recorded = true` nếu lần này vừa ghi đơn.
 */
export async function applyOutcome(db: Db, p: MomoPayment, o: Outcome, now = new Date()): Promise<{ payment: MomoPayment; recorded: boolean }> {
  if (PENDING_CODES.has(o.resultCode)) return { payment: p, recorded: false };
  if (o.resultCode !== 0 || o.amount !== p.amount_vnd) {
    const message = o.resultCode === 0 ? `Số tiền MoMo báo (${o.amount}) khác số tiền đơn (${p.amount_vnd}) – không ghi đơn.` : o.message;
    const [u] = await db
      .update(ban_hang_momo_payments)
      .set({ status: "that_bai", result_code: o.resultCode, message })
      .where(and(eq(ban_hang_momo_payments.id, p.id), eq(ban_hang_momo_payments.status, "cho_thanh_toan")))
      .returning();
    return { payment: u ?? p, recorded: false };
  }
  return db.transaction(async (tx) => {
    const [u] = await tx
      .update(ban_hang_momo_payments)
      .set({ status: "da_thanh_toan", result_code: 0, message: o.message, trans_id: o.transId, pay_type: o.payType, paid_at: now })
      .where(and(eq(ban_hang_momo_payments.id, p.id), ne(ban_hang_momo_payments.status, "da_thanh_toan")))
      .returning();
    if (!u) return { payment: p, recorded: false };
    await tx
      .insert(ban_hang_orders)
      .values(
        p.items.map((i) => ({
          id: randomUUID(),
          account_id: p.account_id,
          channel: "momo",
          order_code: p.order_id,
          placed_at: now,
          status: "hoan_thanh",
          sku: i.sku,
          product_name: i.name,
          quantity: i.quantity,
          gross_vnd: i.unit_price_vnd * i.quantity,
          // Phí cổng thanh toán MoMo theo hợp đồng của từng shop: để trống → tính theo biểu phí người bán khai cho QR MoMo.
          commission_vnd: null,
          payment_fee_vnd: null,
          service_fee_vnd: null,
          shipping_fee_vnd: null,
          import_id: null,
        })),
      )
      .onConflictDoNothing();
    for (const i of p.items)
      await tx
        .update(ban_hang_products)
        .set({ stock: sql`greatest(0, coalesce(${ban_hang_products.stock}, 0) - ${i.quantity})`, updated_at: now })
        .where(and(eq(ban_hang_products.account_id, p.account_id), eq(ban_hang_products.sku, i.sku)));
    return { payment: u, recorded: true };
  });
}

const outcomeOf = (d: Record<string, unknown>): Outcome => ({
  resultCode: Number(d.resultCode),
  amount: Number(d.amount),
  transId: d.transId != null ? String(d.transId) : null,
  payType: d.payType != null ? String(d.payType) : null,
  message: d.message != null ? String(d.message).slice(0, 300) : null,
});

/** Hỏi MoMo trạng thái giao dịch (không phụ thuộc thông báo IPN – dùng được cả khi chạy trên máy cá nhân). */
export async function queryPayment(cfg: MomoConfig, p: Pick<MomoPayment, "order_id">, fetchImpl?: Fetch) {
  const body: Record<string, unknown> = { partnerCode: cfg.partnerCode, requestId: randomUUID(), orderId: p.order_id, lang: "vi" };
  body.signature = hmac(rawSignature(QUERY_FIELDS, { ...body, accessKey: cfg.accessKey }), cfg.secretKey);
  const r = await post(cfg, "/v2/gateway/api/query", body, fetchImpl);
  if (r.orderId != null && String(r.orderId) !== p.order_id) throw new BhError(502, "momo_loi", "MoMo trả về sai mã đơn.");
  return outcomeOf(r);
}

/**
 * Thông báo kết quả từ MoMo (IPN). Chữ ký đúng → dùng luôn; sai / thiếu → không tin, hỏi lại MoMo.
 * Trả null nếu không có thanh toán nào khớp orderId (bỏ qua).
 */
export async function handleIpn(db: Db, data: Record<string, unknown>, cfg: MomoConfig, fetchImpl?: Fetch) {
  const orderId = String(data.orderId ?? "");
  if (!/^[0-9A-Za-z_.-]{4,64}$/.test(orderId) || String(data.partnerCode ?? "") !== cfg.partnerCode) return null;
  const [p] = await db.select().from(ban_hang_momo_payments).where(eq(ban_hang_momo_payments.order_id, orderId)).limit(1);
  if (!p) return null;
  const trusted = verifySignature(RESULT_FIELDS, data, cfg);
  const o = trusted ? outcomeOf(data) : await queryPayment(cfg, p, fetchImpl);
  return { ...(await applyOutcome(db, p, o)), verified_by: trusted ? "chu_ky" : "hoi_lai_momo" };
}

/** Người bán bấm "kiểm tra" / màn hình tự hỏi: thanh toán còn chờ thì hỏi MoMo. */
export async function syncPayment(db: Db, accountId: string, id: string, cfg: MomoConfig | null, fetchImpl?: Fetch) {
  const [p] = await db
    .select()
    .from(ban_hang_momo_payments)
    .where(and(eq(ban_hang_momo_payments.account_id, accountId), eq(ban_hang_momo_payments.id, id)))
    .limit(1);
  if (!p) throw new BhError(404, "khong_thay", "Không tìm thấy yêu cầu thanh toán này.");
  if (p.status !== "cho_thanh_toan" || !cfg) return { payment: p, recorded: false };
  return applyOutcome(db, p, await queryPayment(cfg, p, fetchImpl));
}

export async function listPayments(db: Db, accountId: string, limit = 20) {
  return db.select().from(ban_hang_momo_payments).where(eq(ban_hang_momo_payments.account_id, accountId)).orderBy(desc(ban_hang_momo_payments.created_at)).limit(limit);
}

export const STATUS_LABEL: Record<string, string> = { cho_thanh_toan: "Chờ khách trả", da_thanh_toan: "Đã nhận tiền", that_bai: "Không thành công" };
