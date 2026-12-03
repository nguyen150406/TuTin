import { z } from "zod";
import { choMauDeps } from "@/lib/cho-mau";
import { badInput, choMauError, noStore } from "@/lib/cho-mau/http";
import { BuyerKey, confirmReceived } from "@/lib/cho-mau/service";

// POST /api/cho-mau/don/da-nhan {buyer_key, order_id} → người mua xác nhận đã nhận hàng.
export async function POST(req: Request) {
  const parsed = z.object({ buyer_key: BuyerKey, order_id: z.string().regex(/^cm\d{5,6}$/) }).safeParse(await req.json().catch(() => undefined));
  if (!parsed.success) return badInput("Thiếu đơn");
  try {
    return Response.json({ order: await confirmReceived(parsed.data.buyer_key, parsed.data.order_id, choMauDeps()) }, { headers: noStore });
  } catch (e) {
    return choMauError(e, "received");
  }
}
