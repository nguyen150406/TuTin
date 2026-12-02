import { sellerDb } from "@/lib/ban-hang/db";
import { handleIpn, momoConfig } from "@/lib/ban-hang/momo";
import { autoRebalance } from "@/lib/ban-hang/stock-alloc";

// POST /api/ban-hang/momo/ipn – MoMo gọi về khi khách trả xong (hoặc thất bại). Không cần đăng nhập: chỉ tin thông báo
// khi chữ ký HMAC đúng, nếu không thì hỏi lại MoMo. Luôn trả 204 để MoMo không gửi lại mãi; lỗi được ghi log.
export async function POST(req: Request) {
  const cfg = momoConfig();
  if (!cfg) return new Response(null, { status: 204 });
  try {
    const data = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!data || typeof data !== "object") return new Response(null, { status: 204 });
    const db = await sellerDb();
    const r = await handleIpn(db, data, cfg);
    if (r?.recorded) await autoRebalance(db, r.payment.account_id, "tu_dong").catch((e) => console.warn(JSON.stringify({ msg: "ban_hang_momo_rebalance_failed", error: e instanceof Error ? e.message.slice(0, 200) : String(e) })));
    console.log(JSON.stringify({ msg: "ban_hang_momo_ipn", found: Boolean(r), status: r?.payment.status ?? null, recorded: r?.recorded ?? false, verified_by: r?.verified_by ?? null }));
  } catch (e) {
    console.error(JSON.stringify({ msg: "ban_hang_momo_ipn_failed", error: e instanceof Error ? e.message.slice(0, 200) : String(e) }));
  }
  return new Response(null, { status: 204 });
}
