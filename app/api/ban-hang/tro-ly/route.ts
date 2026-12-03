import { ChatInput, runSellerAgent } from "@/lib/ban-hang/ai/agent";
import { sellerAi } from "@/lib/ban-hang/ai/gemini";
import { loadShopData } from "@/lib/ban-hang/analytics";
import type { ListingDraft } from "@/lib/ban-hang/listing";
import { loadPayouts } from "@/lib/ban-hang/reconcile";
import { bhError, limitPerIp, noStore, parseBody, requireAccount } from "@/lib/ban-hang/http";
import { env } from "@/lib/env";

// POST /api/ban-hang/tro-ly {message, history[], attachments[], pending_draft?} → agent người bán: trả lời bằng số liệu
// của shop và tự làm việc được giao (niêm yết, giá – tồn kho, video, nhập file, file đăng hàng loạt, khiếu nại, biểu phí).
export async function POST(req: Request) {
  try {
    const { db, account } = await requireAccount();
    const input = await parseBody(req, ChatInput);
    await limitPerIp(req, "tro-ly", 200);
    const load = async () => ({
      data: await loadShopData(db, account.id, { days: 200 }),
      payouts: await loadPayouts(db, account.id, new Date(Date.now() - 60 * 86_400_000)),
    });
    const { data, payouts } = await load();
    const started = Date.now();
    const reply = await runSellerAgent(
      {
        message: input.message,
        history: input.history,
        attachments: input.attachments,
        pendingDraft: input.pending_draft ? { draft: input.pending_draft.draft as unknown as ListingDraft, image: input.pending_draft.image ?? null } : null,
        shopName: account.shop_name,
        data,
        payouts,
        db,
        accountId: account.id,
        appUrl: env().APP_URL ?? new URL(req.url).origin,
        reload: load,
        page: input.page,
      },
      sellerAi(),
    );
    console.log(
      JSON.stringify({ msg: "ban_hang_agent", mode: reply.mode, rounds: reply.rounds, tools: reply.used.length, done: reply.done.length, attachments: input.attachments.length, ms: Date.now() - started, tokens_in: reply.usage?.input, tokens_out: reply.usage?.output, fallback: reply.fallback_reason }),
    );
    return Response.json(reply, { headers: noStore });
  } catch (e) {
    return bhError(e, "agent");
  }
}
