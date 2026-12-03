import { z } from "zod";
import { badInput, noStore } from "@/lib/cho-mau/http";
import { productById, returnDaysFor, shopFor } from "@/lib/cho-mau/products";

// POST /api/cho-mau/san-pham {ids} → thông tin gọn của các món (giỏ hàng, trang thanh toán, giỏ TuTin soạn).
export async function POST(req: Request) {
  const parsed = z.object({ ids: z.array(z.string().regex(/^\d{1,12}$/)).max(60) }).safeParse(await req.json().catch(() => undefined));
  if (!parsed.success) return badInput("Danh sách sản phẩm không hợp lệ");
  const products = parsed.data.ids.flatMap((id) => {
    const p = productById(id);
    return p ? [{ id: p.id, name: p.name, img: p.img, price: p.price, list_price: p.list_price, cat: p.cat, options: p.options, shop: shopFor(p), return_days: returnDaysFor(p.cat) }] : [];
  });
  return Response.json({ products }, { headers: noStore });
}
