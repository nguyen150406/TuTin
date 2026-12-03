import { connection } from "next/server";
import { loadShopData } from "@/lib/ban-hang/analytics";
import { bhError, noStore, parseBody, requireAccount } from "@/lib/ban-hang/http";
import { compareSources, loadSourcing, supplierStats, SupplierInput, upsertSupplier } from "@/lib/ban-hang/sourcing";

// GET ?sku=&qty= → nhà cung cấp (chỉ số thực tế + báo giá hiện hành) và bảng so sánh nguồn hàng cho các món cần nhập.
export async function GET(req: Request) {
  await connection();
  try {
    const { db, account } = await requireAccount();
    const q = new URL(req.url).searchParams;
    const sku = q.get("sku") || undefined;
    const qty = Number(q.get("qty")) || undefined;
    const [d, src] = await Promise.all([loadShopData(db, account.id), loadSourcing(db, account.id)]);
    const names = new Map(d.products.map((p) => [p.sku, p.name]));
    const seen = new Set<string>();
    const quotes = src.quotes
      .filter((x) => {
        const k = `${x.supplier_id}|${x.sku}`;
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      })
      .map((x) => ({ supplier_id: x.supplier_id, sku: x.sku, name: names.get(x.sku) ?? x.sku, unit_cost_vnd: x.unit_cost_vnd, ship_per_unit_vnd: x.ship_per_unit_vnd, moq: x.moq, lead_days: x.lead_days, defect_pct: x.defect_pct, note: x.note, quoted_at: x.quoted_at }));
    return Response.json({ suppliers: supplierStats(src), quotes, compare: compareSources(d, src, { sku, qty }) }, { headers: noStore });
  } catch (e) {
    return bhError(e, "sourcing");
  }
}

// POST {name, region?, contact?, note?} → thêm / sửa nhà cung cấp.
export async function POST(req: Request) {
  try {
    const { db, account } = await requireAccount();
    const b = await parseBody(req, SupplierInput);
    return Response.json(await upsertSupplier(db, account.id, b), { headers: noStore });
  } catch (e) {
    return bhError(e, "supplier_save");
  }
}
