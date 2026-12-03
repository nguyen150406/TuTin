import { connection } from "next/server";
import { loadDataHealth } from "@/lib/ban-hang/data-health";
import { bhError, noStore, requireAccount } from "@/lib/ban-hang/http";

// GET /api/ban-hang/du-lieu → dữ liệu của shop còn thiếu gì (tồn kho, giá vốn, phí sàn, chi phí, nhà cung cấp) + mốc ngày đang tính.
export async function GET() {
  await connection();
  try {
    const { db, account } = await requireAccount();
    return Response.json(await loadDataHealth(db, account.id), { headers: noStore });
  } catch (e) {
    return bhError(e, "data_health");
  }
}
