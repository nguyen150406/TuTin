import { sellerAi } from "@/lib/ban-hang/ai/gemini";
import { bhError, limitPerIp, noStore, parseBody, requireAccount } from "@/lib/ban-hang/http";
import { analyzeFile, FileInput } from "@/lib/ban-hang/importer";

// POST /api/ban-hang/nhap/xem-truoc {channel, kind, file{name, content, encoding}, mapping?}
// → đọc file, AI + luật ánh xạ cột, trả bản xem trước (chưa lưu gì).
export async function POST(req: Request) {
  try {
    await requireAccount();
    const input = await parseBody(req, FileInput);
    await limitPerIp(req, "xem-truoc", 150);
    const preview = await analyzeFile(input.kind, input.file, sellerAi(), input.mapping);
    // Không gửi lại toàn bộ bảng dữ liệu, chỉ bản xem trước.
    return Response.json({ ...preview, table: undefined }, { headers: noStore });
  } catch (e) {
    return bhError(e, "import_preview");
  }
}
