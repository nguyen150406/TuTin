import { sellerAi } from "@/lib/ban-hang/ai/gemini";
import { bhError, limitPerIp, noStore, parseBody, requireAccount } from "@/lib/ban-hang/http";
import { generateScript, VideoInput } from "@/lib/ban-hang/video";

// POST /api/ban-hang/video {product, request, duration, format} → AI viết kịch bản video (trình duyệt tự dựng video).
export async function POST(req: Request) {
  try {
    const { account } = await requireAccount();
    const input = await parseBody(req, VideoInput);
    await limitPerIp(req, "video", 60);
    const r = await generateScript({ ...input, shop_name: input.shop_name ?? account.shop_name }, sellerAi());
    console.log(JSON.stringify({ msg: "ban_hang_video_script", mode: r.mode, scenes: r.script.scenes.length, duration: input.duration }));
    return Response.json(r, { headers: noStore });
  } catch (e) {
    return bhError(e, "video_script");
  }
}
