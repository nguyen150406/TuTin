import { z } from "zod";
import { choMauDeps } from "@/lib/cho-mau";
import { badInput, choMauError, noStore } from "@/lib/cho-mau/http";
import { BuyerKey, cancelOrder } from "@/lib/cho-mau/service";

// POST /api/cho-mau/don/huy {buyer_key, order_id, reason} → hủy đơn khi shop chưa giao cho vận chuyển.
export async function POST(req: Request) {
  const parsed = z.object({ buyer_key: BuyerKey, order_id: z.string().regex(/^cm\d{5,6}$/), reason: z.string().trim().min(2).max(80) }).safeParse(await req.json().catch(() => undefined));
  if (!parsed.success) return badInput("Thiếu đơn hoặc lý do hủy");
  try {
    return Response.json({ order: await cancelOrder(parsed.data.buyer_key, parsed.data.order_id, parsed.data.reason, choMauDeps()) }, { headers: noStore });
  } catch (e) {
    return choMauError(e, "cancel_order");
  }
}
