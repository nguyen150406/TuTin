import { sellerAi } from "@/lib/ban-hang/ai/gemini";
import { BhError } from "@/lib/ban-hang/auth";
import { bhError, limitPerIp, noStore, parseBody, requireAccount } from "@/lib/ban-hang/http";
import { analyzeFile, commitImport, FileInput } from "@/lib/ban-hang/importer";
import { autoRebalance } from "@/lib/ban-hang/stock-alloc";

// POST /api/ban-hang/nhap/luu {channel, kind, file, mapping} → đọc lại file với ánh xạ người bán đã duyệt và lưu.
export async function POST(req: Request) {
  try {
    const { db, account } = await requireAccount();
    const input = await parseBody(req, FileInput);
    if (!input.mapping) throw new BhError(400, "thieu_anh_xa", "Thiếu ánh xạ cột – hãy xem trước rồi xác nhận.");
    await limitPerIp(req, "luu", 100);
    const preview = await analyzeFile(input.kind, input.file, sellerAi(), input.mapping);
    const r = await commitImport(db, account.id, { channel: input.channel, kind: input.kind, fileName: input.file.name, preview });
    console.log(JSON.stringify({ msg: "ban_hang_import", kind: input.kind, channel: input.channel, saved: r.saved, skipped: r.skipped }));
    // Có đơn mới / tồn kho mới → trợ lý chia lại tồn kho giữa các sàn (nếu người bán bật tự động). Lỗi không chặn việc nhập.
    const run = input.kind !== "quyet_toan" && r.saved ? await autoRebalance(db, account.id, "tu_dong").catch(() => null) : null;
    return Response.json({ ...r, rebalanced: run ? { id: run.id, skus: run.changes.length, moved_units: run.moved_units } : null }, { status: 201, headers: noStore });
  } catch (e) {
    return bhError(e, "import_commit");
  }
}
