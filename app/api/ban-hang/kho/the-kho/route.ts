import { connection } from "next/server";
import { bhError, noStore, requireAccount } from "@/lib/ban-hang/http";
import { stockCard } from "@/lib/ban-hang/warehouse";

// GET ?sku=&days=60 → thẻ kho: từng lần nhập / xuất / bán trên sàn và tồn sau mỗi dòng.
export async function GET(req: Request) {
  await connection();
  try {
    const { db, account } = await requireAccount();
    const q = new URL(req.url).searchParams;
    const days = Math.min(90, Math.max(7, Number(q.get("days")) || 60));
    return Response.json(await stockCard(db, account.id, q.get("sku") ?? "", days), { headers: noStore });
  } catch (e) {
    return bhError(e, "stock_card");
  }
}
