import { z } from "zod";
import { CHANNEL_KEYS } from "@/lib/ban-hang/channels";
import { bhError, noStore, parseBody, requireAccount } from "@/lib/ban-hang/http";
import { ban_hang_channel_fees } from "@/lib/db/schema";

const pct = z.number().min(0).max(60).nullable();
const Input = z.object({
  channel: z.enum(CHANNEL_KEYS),
  commission_pct: pct,
  payment_pct: pct,
  payment_fixed_vnd: z.number().int().min(0).max(1_000_000).nullable(),
  service_pct: pct,
  service_cap_vnd: z.number().int().min(0).max(10_000_000).nullable(),
  seller_pays_shipping: z.boolean().default(false),
});

// PUT /api/ban-hang/bieu-phi {channel, commission_pct (%), …} → lưu biểu phí người bán khai cho một sàn (dùng để ước tính phí khi file không có cột phí).
export async function PUT(req: Request) {
  try {
    const { db, account } = await requireAccount();
    const b = await parseBody(req, Input);
    const v = {
      commission_pct: b.commission_pct == null ? null : b.commission_pct / 100,
      payment_pct: b.payment_pct == null ? null : b.payment_pct / 100,
      payment_fixed_vnd: b.payment_fixed_vnd,
      service_pct: b.service_pct == null ? null : b.service_pct / 100,
      service_cap_vnd: b.service_cap_vnd,
      seller_pays_shipping: b.seller_pays_shipping,
      updated_at: new Date(),
    };
    await db.insert(ban_hang_channel_fees).values({ account_id: account.id, channel: b.channel, ...v }).onConflictDoUpdate({ target: [ban_hang_channel_fees.account_id, ban_hang_channel_fees.channel], set: v });
    return Response.json({ ok: true }, { headers: noStore });
  } catch (e) {
    return bhError(e, "fees");
  }
}
