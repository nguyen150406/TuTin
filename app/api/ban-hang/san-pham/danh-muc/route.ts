import { connection } from "next/server";
import { productCatalog } from "@/lib/ban-hang/catalog";
import { bhError, noStore, requireAccount } from "@/lib/ban-hang/http";

// GET /api/ban-hang/san-pham/danh-muc?days=30 → mọi sản phẩm của shop kèm ảnh, giá, tồn kho, bán trong kỳ.
export async function GET(req: Request) {
  await connection();
  try {
    const { db, account } = await requireAccount();
    const days = Math.min(90, Math.max(7, Number(new URL(req.url).searchParams.get("days")) || 30));
    return Response.json(await productCatalog(db, account.id, { days }), { headers: noStore });
  } catch (e) {
    return bhError(e, "catalog");
  }
}
