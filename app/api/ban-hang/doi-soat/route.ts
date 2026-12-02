import { z } from "zod";
import { sellerAi } from "@/lib/ban-hang/ai/gemini";
import { loadShopData } from "@/lib/ban-hang/analytics";
import { BhError } from "@/lib/ban-hang/auth";
import { bhError, limitPerIp, noStore, parseBody, requireAccount } from "@/lib/ban-hang/http";
import { defaultPeriod, explainRecon, loadPayouts, reconcile } from "@/lib/ban-hang/reconcile";

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional();
const Input = z.object({ from: day, to: day });

// POST /api/ban-hang/doi-soat {from?, to?} (ngày đặt đơn) → đối soát quyết toán các sàn + AI tóm tắt & soạn thư khiếu nại.
export async function POST(req: Request) {
  try {
    const { db, account } = await requireAccount();
    const b = await parseBody(req, Input);
    await limitPerIp(req, "doi-soat", 80);
    const now = new Date();
    const def = defaultPeriod(now);
    const from = b.from ? new Date(`${b.from}T00:00:00+07:00`) : def.from;
    const to = b.to ? new Date(`${b.to}T23:59:59+07:00`) : def.to;
    if (from > to || to.getTime() - from.getTime() > 400 * 86_400_000) throw new BhError(400, "ky_sai", "Kỳ đối soát không hợp lệ (tối đa khoảng 13 tháng).");
    const data = await loadShopData(db, account.id, { now, days: Math.ceil((now.getTime() - from.getTime()) / 86_400_000) + 50 });
    const payouts = await loadPayouts(db, account.id, from);
    if (!payouts.length) return Response.json({ empty: true, period: { from, to } }, { headers: noStore });
    const r = reconcile(data, payouts, { from, to });
    const ai = await explainRecon(r, account.shop_name, sellerAi());
    return Response.json({ ...r, ai }, { headers: noStore });
  } catch (e) {
    return bhError(e, "reconcile");
  }
}
