import { ChatInput, runSellerAgent } from "@/lib/ban-hang/ai/agent";
import { sellerAi } from "@/lib/ban-hang/ai/gemini";
import { loadShopData } from "@/lib/ban-hang/analytics";
import { loadPayouts } from "@/lib/ban-hang/reconcile";
import { bhError, limitPerIp, noStore, parseBody, requireAccount } from "@/lib/ban-hang/http";

// POST /api/ban-hang/tro-ly {message, history[]} → Trợ lý AI người bán trả lời bằng số liệu của shop (Gemini + công cụ).
export async function POST(req: Request) {
  try {
    const { db, account } = await requireAccount();
    const input = await parseBody(req, ChatInput);
    await limitPerIp(req, "tro-ly", 200);
    const data = await loadShopData(db, account.id, { days: 200 });
    const payouts = await loadPayouts(db, account.id, new Date(Date.now() - 60 * 86_400_000));
    const started = Date.now();
    const reply = await runSellerAgent({ ...input, shopName: account.shop_name, data, payouts }, sellerAi());
    console.log(JSON.stringify({ msg: "ban_hang_agent", mode: reply.mode, rounds: reply.rounds, tools: reply.used.length, ms: Date.now() - started, tokens_in: reply.usage?.input, tokens_out: reply.usage?.output, fallback: reply.fallback_reason }));
    return Response.json(reply, { headers: noStore });
  } catch (e) {
    return bhError(e, "agent");
  }
}
