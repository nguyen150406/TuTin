import { z } from "zod";
import { bhError, noStore, parseBody, requireAccount } from "@/lib/ban-hang/http";
import { receiveDoc } from "@/lib/ban-hang/warehouse";

const Body = z.object({
  doc: z.string().trim().min(3).max(60),
  defects: z.array(z.object({ sku: z.string().trim().min(1).max(120), qty_defect: z.number().int().min(0).max(1_000_000) })).max(100).default([]),
});

// POST {doc, defects} → nhận hàng cho phiếu đặt hàng: ghi số vỡ, cộng tồn, cập nhật giá vốn.
export async function POST(req: Request) {
  try {
    const { db, account } = await requireAccount();
    const b = await parseBody(req, Body);
    return Response.json(await receiveDoc(db, account.id, b.doc, b.defects), { headers: noStore });
  } catch (e) {
    return bhError(e, "kho_receive");
  }
}
