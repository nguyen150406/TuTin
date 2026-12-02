import { z } from "zod";
import { bhError, noStore, parseBody, requireAccount } from "@/lib/ban-hang/http";
import { undoRun } from "@/lib/ban-hang/stock-alloc";

// POST /api/ban-hang/phan-bo/hoan-tac {run_id} → trả hạn mức các sàn về như trước lần chia gần nhất.
export async function POST(req: Request) {
  try {
    const { db, account } = await requireAccount();
    const { run_id } = await parseBody(req, z.object({ run_id: z.uuid("Mã lần chia không hợp lệ") }));
    return Response.json(await undoRun(db, account.id, run_id), { headers: noStore });
  } catch (e) {
    return bhError(e, "alloc_undo");
  }
}
