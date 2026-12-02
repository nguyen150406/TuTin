import { defaultLimitStore } from "@/lib/check/service";
import { choMauDeps } from "@/lib/cho-mau";
import { badInput, choMauError, noStore } from "@/lib/cho-mau/http";
import { createCheckout, CreateCheckout } from "@/lib/cho-mau/service";
import { env } from "@/lib/env";
import { clientIp, hashIp, vnDay } from "@/lib/limits";

// POST /api/cho-mau/dat-hang {buyer_key, lines[], shipping_method, payment_method, voucher?} → thanh toán giỏ (mô phỏng, không trừ tiền).
// Khóa thiết bị tự sinh được, nên giới hạn thêm theo IP.
const CHECKOUTS_PER_IP_PER_DAY = 60;

export async function POST(req: Request) {
  const parsed = CreateCheckout.safeParse(await req.json().catch(() => undefined));
  if (!parsed.success) return badInput("Đơn hàng chưa hợp lệ");
  const ip = clientIp(req.headers);
  const bucket = ip ? hashIp(ip, env().CRON_SECRET) : "khong-ro-ip";
  if (!(await defaultLimitStore().reserve(`cho-mau-don:${bucket}`, vnDay(), CHECKOUTS_PER_IP_PER_DAY).catch(() => true))) {
    return Response.json({ code: "qua_nhieu", message: "Hôm nay máy này đã đặt nhiều đơn thử, mai thử lại nhé" }, { status: 429 });
  }
  try {
    const out = await createCheckout(parsed.data, choMauDeps());
    console.log(JSON.stringify({ msg: "cho_mau_checkout", checkout_id: out.checkout_id, orders: out.orders.length, voucher: parsed.data.voucher ? 1 : 0 }));
    return Response.json(out, { status: 201, headers: noStore });
  } catch (e) {
    return choMauError(e, "order");
  }
}
