import { connection } from "next/server";
import { clearChecks, listChecks } from "@/lib/account/checks";
import { bhError, noStore, requireAccount } from "@/lib/ban-hang/http";

// GET /api/tai-khoan/da-kiem → món đã kiểm của tài khoản TuTin (mới nhất trước). DELETE → xóa danh sách.
// Chưa đăng nhập → 401 chua_dang_nhap (giao diện mời đăng nhập).
export async function GET() {
  await connection();
  try {
    const { db, account } = await requireAccount();
    return Response.json({ items: await listChecks(db, account.id) }, { headers: noStore });
  } catch (e) {
    return bhError(e, "da_kiem");
  }
}

export async function DELETE() {
  try {
    const { db, account } = await requireAccount();
    await clearChecks(db, account.id);
    return Response.json({ ok: true }, { headers: noStore });
  } catch (e) {
    return bhError(e, "da_kiem_xoa");
  }
}
