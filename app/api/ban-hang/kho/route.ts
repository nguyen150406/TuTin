import { connection } from "next/server";
import { loadShopData } from "@/lib/ban-hang/analytics";
import { bhError, noStore, parseBody, requireAccount } from "@/lib/ban-hang/http";
import { loadSourcing, supplierStats } from "@/lib/ban-hang/sourcing";
import { createDoc, DocInput, listDocs } from "@/lib/ban-hang/warehouse";

// GET /api/ban-hang/kho?sku= → phiếu nhập/xuất/kiểm kê gần nhất + danh sách sản phẩm (tồn, giá vốn) + nhà cung cấp cho form.
export async function GET(req: Request) {
  await connection();
  try {
    const { db, account } = await requireAccount();
    const sku = new URL(req.url).searchParams.get("sku") || undefined;
    const [docs, d, src] = await Promise.all([listDocs(db, account.id, { limit: 80, sku }), loadShopData(db, account.id), loadSourcing(db, account.id)]);
    const lastCost = new Map<string, number>();
    for (const q of src.quotes) if (!lastCost.has(q.sku)) lastCost.set(q.sku, q.unit_cost_vnd);
    return Response.json(
      {
        docs,
        products: d.products.map((p) => ({ sku: p.sku, name: p.name, stock: p.stock ?? 0, cost_vnd: p.cost_vnd, quote_vnd: lastCost.get(p.sku) ?? null })),
        suppliers: supplierStats(src).map((s) => ({ id: s.id, name: s.name })),
      },
      { headers: noStore },
    );
  } catch (e) {
    return bhError(e, "kho_list");
  }
}

// POST → tạo phiếu (nhập ngay / đặt hàng chờ về / xuất / kiểm kê).
export async function POST(req: Request) {
  try {
    const { db, account } = await requireAccount();
    const b = await parseBody(req, DocInput);
    return Response.json(await createDoc(db, account.id, b), { headers: noStore });
  } catch (e) {
    return bhError(e, "kho_create");
  }
}
