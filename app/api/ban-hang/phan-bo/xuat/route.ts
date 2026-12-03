import { connection } from "next/server";
import { isAllocChannel } from "@/lib/ban-hang/allocation";
import { BhError } from "@/lib/ban-hang/auth";
import { bhError, requireAccount } from "@/lib/ban-hang/http";
import { channelStock, currentPlan } from "@/lib/ban-hang/stock-alloc";
import { MIME, simpleStockSheet } from "@/lib/ban-hang/stock-file";

// GET /api/ban-hang/phan-bo/xuat?kenh=shopee → file Excel đơn giản: SKU, tên, số tồn cần đặt trên sàn theo hạn mức hiện tại.
export async function GET(req: Request) {
  await connection();
  try {
    const { db, account } = await requireAccount();
    const ch = new URL(req.url).searchParams.get("kenh");
    if (!isAllocChannel(ch)) throw new BhError(400, "sai_san", "Chọn một sàn: shopee, tiktok, lazada hoặc tiki.");
    const rows = channelStock(await currentPlan(db, account.id), ch);
    if (!rows.length) throw new BhError(404, "chua_chia", "Sàn này chưa có hạn mức – bấm “Chia lại ngay” trước.");
    return new Response(new Uint8Array(simpleStockSheet(ch, rows)), {
      headers: { "Content-Type": MIME.xlsx, "Content-Disposition": `attachment; filename="tutin-ton-kho-${ch}.xlsx"`, "Cache-Control": "no-store" },
    });
  } catch (e) {
    return bhError(e, "alloc_export");
  }
}
