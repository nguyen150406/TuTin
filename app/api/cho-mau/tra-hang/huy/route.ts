import { z } from "zod";
import { choMauDeps } from "@/lib/cho-mau";
import { badInput, choMauError, noStore } from "@/lib/cho-mau/http";
import { BuyerKey, cancelReturn } from "@/lib/cho-mau/service";

// POST /api/cho-mau/tra-hang/huy {buyer_key, return_id} → hủy yêu cầu khi shop chưa đồng ý.
export async function POST(req: Request) {
  const parsed = z.object({ buyer_key: BuyerKey, return_id: z.uuid() }).safeParse(await req.json().catch(() => undefined));
  if (!parsed.success) return badInput("Thiếu thông tin yêu cầu");
  try {
    return Response.json({ return: await cancelReturn(parsed.data.buyer_key, parsed.data.return_id, choMauDeps()) }, { headers: noStore });
  } catch (e) {
    return choMauError(e, "cancel");
  }
}
