import type { NextRequest } from "next/server";
import { llmConfigured } from "@/lib/assistant/llm";
import { respond } from "@/lib/assistant/router";
import { AssistantRequest } from "@/lib/assistant/types";
import { choMauDeps } from "@/lib/cho-mau";
import { listOrderViews, type OrderView } from "@/lib/cho-mau/service";
import { defaultLimitStore } from "@/lib/check/service";
import { env } from "@/lib/env";
import { JUDGE_COOKIE, validJudgeCode } from "@/lib/judge";
import { clientIp, hashIp, vnDay } from "@/lib/limits";
import { estimateCost } from "@/lib/limits/cost";

// POST /api/tro-ly – trợ lý TuTin trong sàn. Hồ sơ, ngân sách, giỏ hàng do trình duyệt gửi theo từng câu,
// server KHÔNG lưu và KHÔNG ghi log nội dung (chỉ ghi đường xử lý + số token để theo dõi chi phí).
// Hạn mức: luật thì không giới hạn; câu cần gọi model tính lượt riêng (mặc định 60 / IP / ngày) và chung hạn mức chi mỗi ngày.

const LLM_PER_IP = 60;
const LLM_PER_CODE = 300;

export async function POST(req: NextRequest) {
  const parsed = AssistantRequest.safeParse(await req.json().catch(() => undefined));
  if (!parsed.success) return Response.json({ code: "loi_dau_vao", message: "Câu hỏi trống hoặc quá dài" }, { status: 400 });
  const body = parsed.data;
  const limits = defaultLimitStore();
  const ip = clientIp(req.headers);
  const judge = validJudgeCode(req.cookies.get(JUDGE_COOKIE)?.value);
  const key = judge ? `tl:code:${judge}` : ip ? `tl:ip:${hashIp(ip, env().CRON_SECRET)}` : undefined;
  const day = vnDay();
  let allowed: boolean | undefined;
  let orders: Promise<OrderView[]> | undefined;
  try {
    const out = await respond(body, {
      now: new Date(),
      llmReady: llmConfigured(),
      orders: () => (orders ??= body.buyer_key ? listOrderViews(body.buyer_key, choMauDeps()) : Promise.resolve([])),
      allowLlm: async () => {
        if (allowed !== undefined) return allowed;
        try {
          if ((await limits.spent(day)) >= env().DAILY_SPEND_CAP_USD) return (allowed = false);
          allowed = key ? await limits.reserve(key, day, judge ? LLM_PER_CODE : LLM_PER_IP) : true;
        } catch {
          allowed = true;
        }
        return allowed;
      },
    });
    if (allowed && out.usage.llm_calls === 0 && key) await limits.refund(key, day).catch(() => {});
    if (out.usage.llm_calls > 0) {
      const model = out.usage.model ?? "unknown";
      await limits
        .record(day, { checks: 0, cachedChecks: 0, tokensIn: out.usage.tokens_in, tokensOut: out.usage.tokens_out, searches: 0, costUsd: estimateCost({ [model]: { input_tokens: out.usage.tokens_in, output_tokens: out.usage.tokens_out } }, 0) })
        .catch(() => {});
    }
    console.log(JSON.stringify({ msg: "tro_ly", route: out.usage.route, llm: out.usage.llm_calls, tin: out.usage.tokens_in, tout: out.usage.tokens_out, ms: out.usage.ms }));
    return Response.json(out, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error(JSON.stringify({ msg: "tro_ly_failed", error: e instanceof Error ? e.message : String(e) }));
    return Response.json({ code: "loi_he_thong", message: "TuTin đang trục trặc, bạn thử lại nhé" }, { status: 500 });
  }
}
