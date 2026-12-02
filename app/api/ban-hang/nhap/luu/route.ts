import { sellerAi } from "@/lib/ban-hang/ai/gemini";
import { BhError } from "@/lib/ban-hang/auth";
import { bhError, limitPerIp, noStore, parseBody, requireAccount } from "@/lib/ban-hang/http";
import { analyzeFile, commitImport, FileInput } from "@/lib/ban-hang/importer";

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
    return Response.json(r, { status: 201, headers: noStore });
  } catch (e) {
    return bhError(e, "import_commit");
  }
}
