import { connection } from "next/server";
import { inventoryForecast } from "@/lib/ban-hang/analytics";
import { DEFAULT_RATE_MONTHLY_PCT, restockFunding } from "@/lib/ban-hang/funding";
import { bhError, noStore, requireAccount } from "@/lib/ban-hang/http";
import { loadInsightData } from "@/lib/ban-hang/insights";

const num = (v: string | null, lo: number, hi: number) => {
  const n = Number(v);
  return v != null && v !== "" && Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : null;
};

// GET /api/ban-hang/von-nhap?cash=20000000&rate=2&horizon=30&lead=7 → lô nào đáng nhập, thiếu vốn bao nhiêu,
// vay (Vay vốn nhanh) có lợi không. Không gọi API bên cho vay: chỉ tính và đưa link giới thiệu.
export async function GET(req: Request) {
  await connection();
  try {
    const { db, account } = await requireAccount();
    const q = new URL(req.url).searchParams;
    const { data, history } = await loadInsightData(db, account.id, { days: 60 });
    const inv = inventoryForecast(data, { horizonDays: num(q.get("horizon"), 7, 120) ?? 30, leadTimeDays: num(q.get("lead"), 0, 60) ?? 7 });
    return Response.json(restockFunding(data, inv, { history, cash_vnd: num(q.get("cash"), 0, 100_000_000_000), rate_monthly_pct: num(q.get("rate"), 0, 10) ?? DEFAULT_RATE_MONTHLY_PCT }), { headers: noStore });
  } catch (e) {
    return bhError(e, "funding");
  }
}
