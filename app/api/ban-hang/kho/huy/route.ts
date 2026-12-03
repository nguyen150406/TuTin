import { z } from "zod";
import { bhError, noStore, parseBody, requireAccount } from "@/lib/ban-hang/http";
import { cancelDoc } from "@/lib/ban-hang/warehouse";

const Body = z.object({ doc: z.string().trim().min(3).max(60) });

// POST {doc} → hủy / hoàn tác phiếu (trả tồn + giá vốn như trước).
export async function POST(req: Request) {
  try {
    const { db, account } = await requireAccount();
    const b = await parseBody(req, Body);
    return Response.json(await cancelDoc(db, account.id, b.doc), { headers: noStore });
  } catch (e) {
    return bhError(e, "kho_cancel");
  }
}
