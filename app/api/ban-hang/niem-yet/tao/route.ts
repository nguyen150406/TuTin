import { sellerAi } from "@/lib/ban-hang/ai/gemini";
import { bhError, limitPerIp, noStore, parseBody, requireAccount } from "@/lib/ban-hang/http";
import { generateListing, ListingInput } from "@/lib/ban-hang/listing";

// POST /api/ban-hang/niem-yet/tao {image?, hints, channels[]} → AI soạn niêm yết từ ảnh + bản riêng từng sàn (chưa lưu).
export async function POST(req: Request) {
  try {
    await requireAccount();
    const input = await parseBody(req, ListingInput);
    await limitPerIp(req, "niem-yet", 60);
    const started = Date.now();
    const r = await generateListing(input, sellerAi());
    console.log(JSON.stringify({ msg: "ban_hang_listing", mode: r.mode, channels: input.channels.length, image: Boolean(input.image), ms: Date.now() - started }));
    return Response.json(r, { headers: noStore });
  } catch (e) {
    return bhError(e, "listing_generate");
  }
}
