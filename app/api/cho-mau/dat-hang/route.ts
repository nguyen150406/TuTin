import { defaultLimitStore } from "@/lib/check/service";
import { choMauDeps } from "@/lib/cho-mau";
import { badInput, choMauError, noStore } from "@/lib/cho-mau/http";
import { createOrder, CreateOrder } from "@/lib/cho-mau/service";
import { env } from "@/lib/env";
import { clientIp, hashIp, vnDay } from "@/lib/limits";

// POST /api/cho-mau/dat-hang {buyer_key, product_id, options} → đặt hàng trên Chợ Mẫu (sàn mô phỏng, không thanh toán thật).
// Khóa thiết bị tự sinh được, nên giới hạn thêm theo IP.
const ORDERS_PER_IP_PER_DAY = 60;

export async function POST(req: Request) {
  const parsed = CreateOrder.safeParse(await req.json().catch(() => undefined));
  if (!parsed.success) return badInput("Đơn hàng chưa hợp lệ");
  const ip = clientIp(req.headers);
  const bucket = ip ? hashIp(ip, env().CRON_SECRET) : "khong-ro-ip";
  if (!(await defaultLimitStore().reserve(`cho-mau-don:${bucket}`, vnDay(), ORDERS_PER_IP_PER_DAY).catch(() => true))) {
    return Response.json({ code: "qua_nhieu", message: "Hôm nay máy này đã đặt nhiều đơn thử, mai thử lại nhé" }, { status: 429 });
  }
  try {
    const order = await createOrder(parsed.data, choMauDeps());
    console.log(JSON.stringify({ msg: "cho_mau_order_created", code: order.code, product_id: order.product_id }));
    return Response.json({ order }, { status: 201, headers: noStore });
  } catch (e) {
    return choMauError(e, "order");
  }
}
