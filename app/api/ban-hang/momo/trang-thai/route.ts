import { connection } from "next/server";
import { BhError } from "@/lib/ban-hang/auth";
import { bhError, noStore, requireAccount } from "@/lib/ban-hang/http";
import { momoConfig, syncPayment } from "@/lib/ban-hang/momo";
import { autoRebalance } from "@/lib/ban-hang/stock-alloc";
import { withQr } from "@/lib/ban-hang/momo-qr";

// GET /api/ban-hang/momo/trang-thai?id=<uuid> → trạng thái một yêu cầu thanh toán; còn chờ thì hỏi lại MoMo.
// Dùng được cả khi MoMo không gọi được thông báo về máy chủ (chạy trên máy cá nhân). Vừa ghi đơn → trợ lý chia lại tồn kho.
export async function GET(req: Request) {
  await connection();
  try {
    const { db, account } = await requireAccount();
    const id = new URL(req.url).searchParams.get("id") ?? "";
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new BhError(400, "loi_dau_vao", "Mã yêu cầu thanh toán không hợp lệ.");
    const r = await syncPayment(db, account.id, id, momoConfig());
    const run = r.recorded ? await autoRebalance(db, account.id, "tu_dong").catch(() => null) : null;
    return Response.json({ payment: await withQr(r.payment), recorded: r.recorded, rebalanced: run ? { id: run.id, skus: run.changes.length, moved_units: run.moved_units } : null }, { headers: noStore });
  } catch (e) {
    return bhError(e, "momo_status");
  }
}
