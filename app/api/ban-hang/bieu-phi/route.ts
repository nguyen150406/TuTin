import { bhError, noStore, parseBody, requireAccount } from "@/lib/ban-hang/http";
import { FeeInput, saveFees } from "@/lib/ban-hang/store";

// PUT /api/ban-hang/bieu-phi {channel, commission_pct (%), …} → lưu biểu phí người bán khai cho một sàn (dùng để ước tính phí khi file không có cột phí).
export async function PUT(req: Request) {
  try {
    const { db, account } = await requireAccount();
    await saveFees(db, account.id, await parseBody(req, FeeInput));
    return Response.json({ ok: true }, { headers: noStore });
  } catch (e) {
    return bhError(e, "fees");
  }
}
