import { z } from "zod";
import { sellerMediaAi } from "@/lib/ban-hang/ai/gemini";
import { productImage } from "@/lib/ban-hang/catalog";
import { bhError, limitPerIp, noStore, parseBody, requireAccount } from "@/lib/ban-hang/http";
import { refImage, sceneImage } from "@/lib/ban-hang/video-ai";

const Body = z.object({
  prompt: z.string().trim().min(3).max(600),
  shot: z.enum(["toan_canh", "can_canh", "boi_canh", "dong_goi"]).default("boi_canh"),
  format: z.enum(["9:16", "1:1"]).default("9:16"),
  product: z.string().trim().max(150).default(""),
  /** Ảnh sản phẩm thật làm mẫu: data URL, ảnh có sẵn của shop mẫu (/ban-hang/demo/...) hoặc SKU (lấy ảnh đã lưu). */
  ref: z.string().max(3_000_000).nullable().optional(),
  sku: z.string().trim().max(120).nullable().optional(),
});

// POST → {image: data URL}: ảnh một cảnh quảng cáo dựng từ ảnh sản phẩm thật. Hết hạn mức (khóa chưa bật thanh toán) → 429.
export async function POST(req: Request) {
  try {
    const { db, account } = await requireAccount();
    const b = await parseBody(req, Body);
    await limitPerIp(req, "video-scene", 150);
    const ref = (await refImage(b.ref)) ?? (b.sku ? await refImage(await productImage(db, account.id, b.sku)) : null);
    const image = await sceneImage(sellerMediaAi(), { prompt: b.prompt, shot: b.shot, format: b.format, product: b.product, ref });
    return Response.json({ image, used_ref: Boolean(ref) }, { headers: noStore });
  } catch (e) {
    return bhError(e, "video_scene");
  }
}
