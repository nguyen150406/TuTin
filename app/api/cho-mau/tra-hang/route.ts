import { defaultLimitStore } from "@/lib/check/service";
import { choMauDeps } from "@/lib/cho-mau";
import { badInput, choMauError, noStore } from "@/lib/cho-mau/http";
import { createReturn, CreateReturn } from "@/lib/cho-mau/service";
import { env } from "@/lib/env";
import { clientIp, hashIp, vnDay } from "@/lib/limits";

// POST /api/cho-mau/tra-hang → tạo yêu cầu trả hàng trên Chợ Mẫu (sàn mô phỏng).
// TuTin chỉ gọi khi người dùng đã bấm "Gửi yêu cầu" trên phiếu (human-in-the-loop).
// Khóa thiết bị tự sinh được, nên giới hạn thêm theo IP để không ai làm đầy DB bằng khóa ngẫu nhiên.
const RETURNS_PER_IP_PER_DAY = 40;

export async function POST(req: Request) {
  const parsed = CreateReturn.safeParse(await req.json().catch(() => undefined));
  if (!parsed.success) return badInput("Yêu cầu trả hàng chưa hợp lệ");
  const ip = clientIp(req.headers);
  const bucket = ip ? hashIp(ip, env().CRON_SECRET) : "khong-ro-ip";
  if (!(await defaultLimitStore().reserve(`cho-mau:${bucket}`, vnDay(), RETURNS_PER_IP_PER_DAY).catch(() => true))) {
    return Response.json({ code: "qua_nhieu", message: "Hôm nay máy này đã gửi nhiều yêu cầu trên Chợ Mẫu, mai thử lại nhé" }, { status: 429 });
  }
  try {
    const view = await createReturn(parsed.data, choMauDeps());
    console.log(JSON.stringify({ msg: "cho_mau_return_created", code: view.code, order_id: view.order_id, by_tutin: view.by_tutin }));
    return Response.json({ return: view }, { status: 201, headers: noStore });
  } catch (e) {
    return choMauError(e, "create");
  }
}
