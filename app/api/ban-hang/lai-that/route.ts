import { connection } from "next/server";
import { trueProfit } from "@/lib/ban-hang/costs";
import { bhError, noStore, requireAccount } from "@/lib/ban-hang/http";
import { loadInsightData, periodBounds } from "@/lib/ban-hang/insights";

// GET /api/ban-hang/lai-that?days=30 → lãi thật (sau phí sàn, giá vốn, quảng cáo, vận hành) tổng và từng sàn + các khoản chi đã khai.
export async function GET(req: Request) {
  await connection();
  try {
    const { db, account } = await requireAccount();
    const days = [7, 14, 30, 60, 90].includes(Number(new URL(req.url).searchParams.get("days"))) ? Number(new URL(req.url).searchParams.get("days")) : 30;
    const { data, costs } = await loadInsightData(db, account.id, { days: days * 2 + 1 });
    return Response.json(
      { ...trueProfit(data, costs, days), period: periodBounds(data.now, days), costs: costs.sort((a, b) => b.from.getTime() - a.from.getTime()) },
      { headers: noStore },
    );
  } catch (e) {
    return bhError(e, "true_profit");
  }
}
