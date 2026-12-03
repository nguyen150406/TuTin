import type { NextRequest } from "next/server";
import { env } from "@/lib/env";
import { JUDGE_COOKIE, validJudgeCode } from "@/lib/judge";
import { clientIp, hashIp, type Client } from "@/lib/limits";

/** IP đã băm + mã giám khảo (cookie do proxy.ts đặt khi mở link ?code=) – cho giới hạn lượt (SAA-46). */
export function clientOf(req: NextRequest): Client {
  const ip = clientIp(req.headers);
  return {
    judgeCode: validJudgeCode(req.cookies.get(JUDGE_COOKIE)?.value),
    ipHash: ip ? hashIp(ip, env().CRON_SECRET) : undefined,
  };
}
