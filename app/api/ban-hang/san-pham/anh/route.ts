import { connection } from "next/server";
import { z } from "zod";
import { IMAGE_DATA_RE, IMAGE_MAX_CHARS, isDemoImage, isHttpsImage, productImage, setProductImage } from "@/lib/ban-hang/catalog";
import { bhError, noStore, parseBody, requireAccount } from "@/lib/ban-hang/http";

// GET ?sku= → ảnh sản phẩm (ảnh tải lên trả thẳng byte; link https từ file sàn thì chuyển hướng). URL có ?v= nên cache được.
export async function GET(req: Request) {
  await connection();
  try {
    const { db, account } = await requireAccount();
    const sku = new URL(req.url).searchParams.get("sku") ?? "";
    const img = sku ? await productImage(db, account.id, sku) : null;
    if (img && IMAGE_DATA_RE.test(img)) {
      const comma = img.indexOf(",");
      return new Response(Buffer.from(img.slice(comma + 1), "base64"), {
        headers: { "Content-Type": img.slice(5, img.indexOf(";")), "Cache-Control": "private, max-age=604800", "X-Content-Type-Options": "nosniff" },
      });
    }
    if (img && isDemoImage(img)) return new Response(null, { status: 302, headers: { Location: img, "Cache-Control": "private, max-age=3600" } });
    if (img && isHttpsImage(img)) return new Response(null, { status: 302, headers: { Location: img, "Cache-Control": "private, max-age=3600" } });
    return new Response(null, { status: 404, headers: noStore });
  } catch (e) {
    return bhError(e, "product_image");
  }
}

const Body = z.object({
  sku: z.string().trim().min(1).max(120),
  image: z.string().max(IMAGE_MAX_CHARS).nullable(),
});

// POST {sku, image: data URL | null} → đặt / xóa ảnh riêng của sản phẩm.
export async function POST(req: Request) {
  try {
    const { db, account } = await requireAccount();
    const b = await parseBody(req, Body);
    await setProductImage(db, account.id, b.sku, b.image);
    return Response.json({ ok: true }, { headers: noStore });
  } catch (e) {
    return bhError(e, "product_image_save");
  }
}
