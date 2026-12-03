import { connection } from "next/server";
import { z } from "zod";
import { bhError, noStore, parseBody, requireAccount } from "@/lib/ban-hang/http";
import { applyPlan, currentPlan, listRuns } from "@/lib/ban-hang/stock-alloc";

// GET  /api/ban-hang/phan-bo → kế hoạch chia tồn kho giữa các sàn (hạn mức hiện tại, đề xuất, lý do) + nhật ký trợ lý.
// POST /api/ban-hang/phan-bo {skus?} → chia lại ngay các SKU cần chia (hoặc chỉ các SKU nêu), ghi nhật ký.
export async function GET() {
  await connection();
  try {
    const { db, account } = await requireAccount();
    const [plan, runs] = await Promise.all([currentPlan(db, account.id), listRuns(db, account.id)]);
    return Response.json({ plan, runs }, { headers: noStore });
  } catch (e) {
    return bhError(e, "alloc_get");
  }
}

const ApplyInput = z.object({ skus: z.array(z.string().trim().min(1).max(120)).max(500).optional() });

export async function POST(req: Request) {
  try {
    const { db, account } = await requireAccount();
    const input = await parseBody(req, ApplyInput);
    const run = await applyPlan(db, account.id, await currentPlan(db, account.id), "tay", { skus: input.skus });
    const [plan, runs] = await Promise.all([currentPlan(db, account.id), listRuns(db, account.id)]);
    return Response.json({ run, plan, runs }, { status: run ? 201 : 200, headers: noStore });
  } catch (e) {
    return bhError(e, "alloc_apply");
  }
}
