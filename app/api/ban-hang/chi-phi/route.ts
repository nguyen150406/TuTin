import { connection } from "next/server";
import { z } from "zod";
import { bhError, noStore, parseBody, requireAccount } from "@/lib/ban-hang/http";
import { addCost, CostInput, deleteCost, loadInsightData } from "@/lib/ban-hang/insights";

// Chi phí ngoài phí sàn (quảng cáo theo sàn, vận hành, khác) người bán khai theo kỳ.
// GET → danh sách; POST {channel|null, kind, period_from, period_to, amount_vnd, note} → thêm; DELETE ?id= → xóa.

export async function GET() {
  await connection();
  try {
    const { db, account } = await requireAccount();
    const { costs } = await loadInsightData(db, account.id, { days: 7 });
    return Response.json({ costs: costs.sort((a, b) => b.from.getTime() - a.from.getTime()) }, { headers: noStore });
  } catch (e) {
    return bhError(e, "costs_list");
  }
}

export async function POST(req: Request) {
  try {
    const { db, account } = await requireAccount();
    const id = await addCost(db, account.id, await parseBody(req, CostInput));
    return Response.json({ ok: true, id }, { headers: noStore });
  } catch (e) {
    return bhError(e, "costs_add");
  }
}

export async function DELETE(req: Request) {
  try {
    const { db, account } = await requireAccount();
    const id = z.string().uuid("Mã khoản chi không hợp lệ").parse(new URL(req.url).searchParams.get("id"));
    await deleteCost(db, account.id, id);
    return Response.json({ ok: true }, { headers: noStore });
  } catch (e) {
    return bhError(e, "costs_delete");
  }
}
