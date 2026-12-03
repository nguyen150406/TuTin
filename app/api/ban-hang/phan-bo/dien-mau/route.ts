import { z } from "zod";
import { ALLOC_CHANNELS } from "@/lib/ban-hang/allocation";
import { BhError } from "@/lib/ban-hang/auth";
import { bhError, limitPerIp, parseBody, requireAccount } from "@/lib/ban-hang/http";
import { channelStock, currentPlan } from "@/lib/ban-hang/stock-alloc";
import { EXT, fillStockTemplate, MIME, StockFileError } from "@/lib/ban-hang/stock-file";

const Input = z.object({
  kenh: z.enum(ALLOC_CHANNELS),
  file: z.object({ name: z.string().trim().min(1).max(200), content: z.string().min(10).max(14_000_000) }),
});

// POST /api/ban-hang/phan-bo/dien-mau {kenh, file: {name, content (base64)}} → chính file mẫu cập nhật hàng loạt của sàn,
// đã điền số tồn mới vào cột tồn kho ở đúng dòng SKU. Tóm tắt (cột nào, bao nhiêu dòng) nằm trong header X-TuTin-Ket-Qua.
export async function POST(req: Request) {
  try {
    const { db, account } = await requireAccount();
    const input = await parseBody(req, Input);
    await limitPerIp(req, "dien-mau", 200);
    const rows = channelStock(await currentPlan(db, account.id), input.kenh);
    if (!rows.length) throw new BhError(404, "chua_chia", "Sàn này chưa có hạn mức – bấm “Chia lại ngay” trước.");
    let r;
    try {
      r = fillStockTemplate(Buffer.from(input.file.content, "base64"), input.file.name, new Map(rows.map((x) => [x.sku, x.qty])));
    } catch (e) {
      if (e instanceof StockFileError) throw new BhError(400, "file_khong_hop_le", e.message);
      throw e;
    }
    if (!r.updated && !r.unchanged) throw new BhError(400, "khong_khop_sku", `Đã tìm thấy cột “${r.sku_header}” và “${r.stock_header}” nhưng không SKU nào trong file khớp SKU của shop trong TuTin.`);
    const base = input.file.name.replace(/\.[^.]+$/, "").replace(/[^\w.-]+/g, "_").slice(0, 80) || "mau";
    const summary = { sheet: r.sheet, header_row: r.header_row, sku_header: r.sku_header, stock_header: r.stock_header, updated: r.updated, unchanged: r.unchanged, missing_skus: r.missing_skus.slice(0, 30), unknown_count: r.unknown_skus.length };
    return new Response(new Uint8Array(r.buffer), {
      headers: {
        "Content-Type": MIME[r.bookType] ?? MIME.xlsx,
        "Content-Disposition": `attachment; filename="${base}-tutin.${EXT[r.bookType] ?? "xlsx"}"`,
        "X-TuTin-Ket-Qua": encodeURIComponent(JSON.stringify(summary)),
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    return bhError(e, "alloc_fill_template");
  }
}
