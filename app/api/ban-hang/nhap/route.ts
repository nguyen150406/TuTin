import { connection } from "next/server";
import { desc, eq } from "drizzle-orm";
import { isChannel } from "@/lib/ban-hang/channels";
import { bhError, noStore, requireAccount } from "@/lib/ban-hang/http";
import { deleteImport } from "@/lib/ban-hang/importer";
import { ban_hang_channel_fees, ban_hang_imports } from "@/lib/db/schema";

// GET /api/ban-hang/nhap → lịch sử nhập file + biểu phí đã khai. DELETE ?id= → xóa một lần nhập.
export async function GET() {
  await connection();
  try {
    const { db, account } = await requireAccount();
    const [imports, fees] = await Promise.all([
      db.select().from(ban_hang_imports).where(eq(ban_hang_imports.account_id, account.id)).orderBy(desc(ban_hang_imports.created_at)).limit(50),
      db.select().from(ban_hang_channel_fees).where(eq(ban_hang_channel_fees.account_id, account.id)),
    ]);
    return Response.json({ imports, fees: fees.filter((f) => isChannel(f.channel)) }, { headers: noStore });
  } catch (e) {
    return bhError(e, "imports");
  }
}

export async function DELETE(req: Request) {
  try {
    const { db, account } = await requireAccount();
    const id = new URL(req.url).searchParams.get("id") ?? "";
    if (!/^[0-9a-f-]{36}$/i.test(id)) return Response.json({ code: "loi_dau_vao", message: "Mã lần nhập không hợp lệ" }, { status: 400 });
    await deleteImport(db, account.id, id);
    return Response.json({ ok: true }, { headers: noStore });
  } catch (e) {
    return bhError(e, "import_delete");
  }
}
