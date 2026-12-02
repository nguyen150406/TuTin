import { connection } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { BhError } from "@/lib/ban-hang/auth";
import { bhError, noStore, parseBody, requireAccount } from "@/lib/ban-hang/http";
import { SaveListingInput, saveListing } from "@/lib/ban-hang/store";
import { ban_hang_listings } from "@/lib/db/schema";

// GET → niêm yết đã lưu. POST → lưu niêm yết + tạo/cập nhật sản phẩm cùng SKU. DELETE ?id= → xóa niêm yết.
export async function GET() {
  await connection();
  try {
    const { db, account } = await requireAccount();
    const items = await db.select().from(ban_hang_listings).where(eq(ban_hang_listings.account_id, account.id)).orderBy(desc(ban_hang_listings.updated_at)).limit(100);
    return Response.json({ items }, { headers: noStore });
  } catch (e) {
    return bhError(e, "listings");
  }
}

export async function POST(req: Request) {
  try {
    const { db, account } = await requireAccount();
    const b = await parseBody(req, SaveListingInput);
    await saveListing(db, account.id, b);
    return Response.json({ ok: true, sku: b.sku }, { status: 201, headers: noStore });
  } catch (e) {
    return bhError(e, "listing_save");
  }
}

export async function DELETE(req: Request) {
  try {
    const { db, account } = await requireAccount();
    const id = new URL(req.url).searchParams.get("id") ?? "";
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new BhError(400, "loi_dau_vao", "Mã niêm yết không hợp lệ");
    await db.delete(ban_hang_listings).where(and(eq(ban_hang_listings.id, id), eq(ban_hang_listings.account_id, account.id)));
    return Response.json({ ok: true }, { headers: noStore });
  } catch (e) {
    return bhError(e, "listing_delete");
  }
}
