import { connection } from "next/server";
import { inventoryForecast, loadShopData } from "@/lib/ban-hang/analytics";
import { productImageUrls } from "@/lib/ban-hang/catalog";
import { bhError, noStore, requireAccount } from "@/lib/ban-hang/http";

const int = (v: string | null, d: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Number.parseInt(v ?? "", 10) || d));

// GET /api/ban-hang/ton-kho?horizon=30&lead=7&safety=5 → dự báo nhập hàng gộp mọi sàn.
export async function GET(req: Request) {
  await connection();
  try {
    const { db, account } = await requireAccount();
    const q = new URL(req.url).searchParams;
    const [data, images] = await Promise.all([loadShopData(db, account.id, { days: 60 }), productImageUrls(db, account.id)]);
    const forecast = inventoryForecast(data, { horizonDays: int(q.get("horizon"), 30, 7, 120), leadTimeDays: int(q.get("lead"), 7, 0, 60), safetyDays: int(q.get("safety"), 5, 0, 30) });
    return Response.json({ ...forecast, images }, { headers: noStore });
  } catch (e) {
    return bhError(e, "inventory");
  }
}
