import { connection } from "next/server";
import { z } from "zod";
import { CHANNEL_KEYS, CHANNELS } from "@/lib/ban-hang/channels";
import { feeChanges, feeRatePct } from "@/lib/ban-hang/fee-versions";
import { bhError, noStore, parseBody, requireAccount } from "@/lib/ban-hang/http";
import { deleteFeeVersion, FeeVersionInput, loadInsightData, saveFeeVersion } from "@/lib/ban-hang/insights";

// Mốc đổi phí theo ngày của từng sàn. Mức phí gốc vẫn khai ở /api/ban-hang/bieu-phi.
// GET → lịch sử phí từng sàn (kèm % phí trên đơn 200.000đ để dễ so) và các mốc sắp tới / vừa áp dụng;
// PUT {channel, effective_from "YYYY-MM-DD", commission_pct (%), …} → thêm/sửa; DELETE ?channel=&from=YYYY-MM-DD → xóa.

export async function GET() {
  await connection();
  try {
    const { db, account } = await requireAccount();
    const { data, history } = await loadInsightData(db, account.id, { days: 7 });
    const channels = Object.entries(history).map(([ch, versions]) => ({
      channel: ch,
      name: CHANNELS[ch as keyof typeof CHANNELS].name,
      versions: versions!.map((v) => ({ ...v, base: v.effective_from.getTime() === 0, rate_on_200k_pct: feeRatePct(v, 200_000) })),
    }));
    return Response.json({ channels, changes: feeChanges(history, data.now, 30) }, { headers: noStore });
  } catch (e) {
    return bhError(e, "fee_versions_list");
  }
}

export async function PUT(req: Request) {
  try {
    const { db, account } = await requireAccount();
    await saveFeeVersion(db, account.id, await parseBody(req, FeeVersionInput));
    return Response.json({ ok: true }, { headers: noStore });
  } catch (e) {
    return bhError(e, "fee_versions_save");
  }
}

export async function DELETE(req: Request) {
  try {
    const { db, account } = await requireAccount();
    const q = new URL(req.url).searchParams;
    const channel = z.enum(CHANNEL_KEYS).parse(q.get("channel"));
    const from = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Ngày dạng YYYY-MM-DD").parse(q.get("from"));
    await deleteFeeVersion(db, account.id, channel, from);
    return Response.json({ ok: true }, { headers: noStore });
  } catch (e) {
    return bhError(e, "fee_versions_delete");
  }
}
