import { connection } from "next/server";
import { and, eq, inArray } from "drizzle-orm";
import * as XLSX from "xlsx";
import { CHANNELS } from "@/lib/ban-hang/channels";
import { bhError, requireAccount } from "@/lib/ban-hang/http";
import { bulkRows, LISTING_CHANNELS, type ListingChannel, type ListingDraft } from "@/lib/ban-hang/listing";
import { ban_hang_listings } from "@/lib/db/schema";

// GET /api/ban-hang/niem-yet/xuat?kenh=shopee&ids=a,b → file Excel đăng hàng loạt cho một sàn (các cột phổ biến;
// người bán dán vào mẫu đăng hàng loạt tải từ trang quản lý của sàn). Không có ids = mọi niêm yết đã lưu.
export async function GET(req: Request) {
  await connection();
  try {
    const { db, account } = await requireAccount();
    const q = new URL(req.url).searchParams;
    const ch = (LISTING_CHANNELS as readonly string[]).includes(q.get("kenh") ?? "") ? (q.get("kenh") as ListingChannel) : "shopee";
    const ids = (q.get("ids") ?? "").split(",").filter((x) => /^[0-9a-f-]{36}$/i.test(x)).slice(0, 200);
    const rows = await db
      .select()
      .from(ban_hang_listings)
      .where(ids.length ? and(eq(ban_hang_listings.account_id, account.id), inArray(ban_hang_listings.id, ids)) : eq(ban_hang_listings.account_id, account.id));
    const grid = bulkRows(rows.map((r) => ({ sku: r.sku, price_vnd: r.price_vnd, stock: r.stock, draft: r.draft as unknown as ListingDraft })), ch);
    const ws = XLSX.utils.aoa_to_sheet(grid);
    ws["!cols"] = grid[0].map((h) => ({ wch: h === "Mô tả" ? 80 : h === "Tên sản phẩm" ? 50 : 18 }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, CHANNELS[ch].name.slice(0, 30));
    const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
    return new Response(new Uint8Array(buf), {
      headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="tutin-dang-hang-loat-${ch}.xlsx"`, "Cache-Control": "no-store" },
    });
  } catch (e) {
    return bhError(e, "listing_export");
  }
}
