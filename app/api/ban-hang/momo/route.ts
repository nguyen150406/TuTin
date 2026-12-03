import { connection } from "next/server";
import { BhError } from "@/lib/ban-hang/auth";
import { bhError, limitPerIp, noStore, parseBody, requireAccount } from "@/lib/ban-hang/http";
import { CreatePaymentInput, createPayment, listPayments, MOMO_MAX_VND, MOMO_MIN_VND, momoConfig } from "@/lib/ban-hang/momo";
import { withQr } from "@/lib/ban-hang/momo-qr";
import { env } from "@/lib/env";

// GET  /api/ban-hang/momo → cấu hình (đã bật chưa, thử nghiệm hay thật) + các yêu cầu thanh toán gần đây.
// POST /api/ban-hang/momo {items: [{sku, quantity, unit_price_vnd?}], note?} → tạo yêu cầu thanh toán MoMo, trả link + QR.
export async function GET() {
  await connection();
  try {
    const { db, account } = await requireAccount();
    const cfg = momoConfig();
    const items = await listPayments(db, account.id);
    return Response.json({ configured: Boolean(cfg), env: cfg?.env ?? null, min_vnd: MOMO_MIN_VND, max_vnd: MOMO_MAX_VND, items: await Promise.all(items.map(withQr)) }, { headers: noStore });
  } catch (e) {
    return bhError(e, "momo_list");
  }
}

export async function POST(req: Request) {
  try {
    const { db, account } = await requireAccount();
    const cfg = momoConfig();
    if (!cfg) throw new BhError(503, "momo_chua_cau_hinh", "Máy chủ chưa cấu hình khóa MoMo (MOMO_PARTNER_CODE, MOMO_ACCESS_KEY, MOMO_SECRET_KEY).");
    const input = await parseBody(req, CreatePaymentInput);
    await limitPerIp(req, "momo-tao", 120);
    const appUrl = env().APP_URL ?? new URL(req.url).origin;
    const p = await createPayment(db, account, input, { cfg, appUrl });
    console.log(JSON.stringify({ msg: "ban_hang_momo_created", env: cfg.env, items: p.items.length }));
    return Response.json({ payment: await withQr(p) }, { status: 201, headers: noStore });
  } catch (e) {
    return bhError(e, "momo_create");
  }
}
