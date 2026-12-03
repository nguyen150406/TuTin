import { bhError, noStore, parseBody, requireAccount } from "@/lib/ban-hang/http";
import { AllocSettingsInput, saveAllocSettings } from "@/lib/ban-hang/stock-alloc";

// PUT /api/ban-hang/phan-bo/cai-dat {auto, reserve_pct, min_per_channel, locked_skus, locked_channels} → lưu cài đặt trợ lý chia tồn kho.
export async function PUT(req: Request) {
  try {
    const { db, account } = await requireAccount();
    const settings = await saveAllocSettings(db, account.id, await parseBody(req, AllocSettingsInput));
    return Response.json({ settings }, { headers: noStore });
  } catch (e) {
    return bhError(e, "alloc_settings");
  }
}
