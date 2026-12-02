import { z } from "zod";
import { choMauDeps } from "@/lib/cho-mau";
import { badInput, choMauError, noStore } from "@/lib/cho-mau/http";
import { BuyerKey, listOrderViews } from "@/lib/cho-mau/service";

// POST /api/cho-mau/don {buyer_key} → đơn hàng mẫu của máy này kèm yêu cầu trả hàng (sàn mô phỏng).
// POST để khóa thiết bị không nằm trên URL / log.
export async function POST(req: Request) {
  const parsed = z.object({ buyer_key: BuyerKey }).safeParse(await req.json().catch(() => undefined));
  if (!parsed.success) return badInput("Thiếu khóa thiết bị");
  try {
    return Response.json({ orders: await listOrderViews(parsed.data.buyer_key, choMauDeps()) }, { headers: noStore });
  } catch (e) {
    return choMauError(e, "list");
  }
}
