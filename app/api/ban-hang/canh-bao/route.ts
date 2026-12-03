import { connection } from "next/server";
import { buildAlerts } from "@/lib/ban-hang/alerts";
import { bhError, noStore, requireAccount } from "@/lib/ban-hang/http";
import { loadInsightData } from "@/lib/ban-hang/insights";
import { taxEstimate } from "@/lib/ban-hang/tax";

// GET /api/ban-hang/canh-bao?days=30 → cảnh báo chủ động (lỗ theo sàn, lãi thật âm, đổi phí, hết hàng, trả hàng, thuế…).
export async function GET(req: Request) {
  await connection();
  try {
    const { db, account } = await requireAccount();
    const days = [7, 14, 30].includes(Number(new URL(req.url).searchParams.get("days"))) ? Number(new URL(req.url).searchParams.get("days")) : 30;
    const { data, history, costs } = await loadInsightData(db, account.id, { ytd: true });
    return Response.json(buildAlerts(data, { days, history, costs, tax: taxEstimate(data.lines, data.now) }), { headers: noStore });
  } catch (e) {
    return bhError(e, "alerts");
  }
}
