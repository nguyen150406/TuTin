import { createHash } from "node:crypto";
import { eq, sql, type Column } from "drizzle-orm";
import type { Db } from "@/lib/db";
import { rate_limits, usage_daily } from "@/lib/db/schema";
import type { ErrorCode } from "@/lib/schema/events";
import { errorText } from "@/lib/log";

// Giới hạn lượt và hạn mức chi mỗi ngày (SAA-46, docs/02 mục 11).
// - Mỗi IP 15 lượt / ngày; giám khảo (cookie mã mời) có hạn riêng theo mã, không chung với IP (nhiều giám khảo chung một mạng).
// - Lượt trả từ cache / không gọi model không tính: giữ chỗ lúc bắt đầu, trả lại nếu lượt không chạy agent.
// - Chi phí ước tính hôm nay ≥ DAILY_SPEND_CAP_USD → chỉ trả kết quả đã lưu (qua_tai).
// - Kho giới hạn lỗi (DB chết) → cho chạy (không khóa người dùng vì lỗi của mình), ghi log.
// Ngày tính theo giờ Việt Nam.

export type DayUsage = { checks: number; cachedChecks: number; tokensIn: number; tokensOut: number; searches: number; costUsd: number };

export interface LimitStore {
  /** Tăng đếm nếu chưa tới `max`; false = đã hết lượt. */
  reserve(key: string, day: string, max: number): Promise<boolean>;
  refund(key: string, day: string): Promise<void>;
  spent(day: string): Promise<number>;
  record(day: string, u: DayUsage): Promise<void>;
}

export type Client = {
  /** IP đã băm (hashIp) – không lưu IP thật. */
  ipHash?: string;
  /** Mã giám khảo đã kiểm hợp lệ. */
  judgeCode?: string;
};

export type LimitConfig = { perIp: number; perCode: number; capUsd: number };

export type Gate = {
  day: string;
  /** Có giá trị = chỉ trả kết quả đã lưu, kèm lỗi này khi không có cache. */
  cacheOnly?: { code: ErrorCode; message: string };
  /** Gọi khi lượt dừng; `ranAgent` = đã gọi model / tìm kiếm (tốn tiền) – không thì trả lại lượt. */
  release(ranAgent: boolean): Promise<void>;
};

export function vnDay(now = Date.now()): string {
  return new Date(now + 7 * 3600_000).toISOString().slice(0, 10);
}

/** Băm IP kèm muối (CRON_SECRET) để đếm lượt mà không lưu IP. */
export function hashIp(ip: string, salt = ""): string {
  return createHash("sha256").update(`${salt}:${ip}`).digest("hex").slice(0, 24);
}

/**
 * IP người dùng.
 * - Vercel ghi đè X-Forwarded-For / X-Real-IP bằng IP thật (chống giả mạo) nhưng để nguyên các header lạ client tự gửi
 *   như True-Client-IP → trên Vercel chỉ tin X-Forwarded-For / X-Real-IP, nếu không ai cũng gửi True-Client-IP ngẫu nhiên
 *   để vượt hạn lượt và đốt hết ngân sách ngày của mọi người.
 * - Nơi khác (máy mình, Render): Render nối thêm vào X-Forwarded-For chứ không xóa giá trị client gửi, IP thật đứng đầu.
 *   Test local gửi True-Client-IP để có hạn lượt riêng.
 */
export function clientIp(h: Headers, opts: { vercel?: boolean } = {}): string | undefined {
  const first = h.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (opts.vercel ?? process.env.VERCEL === "1") return first || h.get("x-real-ip")?.trim() || undefined;
  const direct = h.get("true-client-ip") ?? h.get("cf-connecting-ip") ?? h.get("x-real-ip");
  return (direct ?? first)?.trim() || undefined;
}

export async function gate(store: LimitStore, client: Client, cfg: LimitConfig, now = Date.now()): Promise<Gate> {
  const day = vnDay(now);
  const noop = async () => {};
  const safe = async <T,>(p: Promise<T>, fallback: T, what: string): Promise<T> => {
    try {
      return await p;
    } catch (e) {
      console.error(JSON.stringify({ msg: "limit_store_failed", what, error: errorText(e) }));
      return fallback;
    }
  };

  if ((await safe(store.spent(day), 0, "spent")) >= cfg.capUsd) {
    return { day, release: noop, cacheOnly: { code: "qua_tai", message: "TuTin đã dùng hết ngân sách hôm nay. Món đã được kiểm trong 24 giờ qua vẫn xem được." } };
  }

  const key = client.judgeCode ? `code:${client.judgeCode}` : client.ipHash ? `ip:${client.ipHash}` : undefined;
  if (!key) return { day, release: noop }; // chạy máy mình / không rõ IP
  const max = client.judgeCode ? cfg.perCode : cfg.perIp;
  const ok = await safe(store.reserve(key, day, max), true, "reserve");
  if (!ok) {
    return { day, release: noop, cacheOnly: { code: "het_luot", message: `Bạn đã dùng hết ${max} lượt kiểm hôm nay. Món đã được kiểm trong 24 giờ qua vẫn xem được.` } };
  }
  return {
    day,
    release: async (ranAgent) => {
      if (!ranAgent) await safe(store.refund(key, day), undefined, "refund");
    },
  };
}

export function memoryLimitStore(): LimitStore {
  const counts = new Map<string, number>();
  const usage = new Map<string, DayUsage>();
  return {
    async reserve(key, day, max) {
      const k = `${key}|${day}`;
      const n = counts.get(k) ?? 0;
      if (n >= max) return false;
      counts.set(k, n + 1);
      return true;
    },
    async refund(key, day) {
      const k = `${key}|${day}`;
      counts.set(k, Math.max(0, (counts.get(k) ?? 0) - 1));
    },
    async spent(day) {
      return usage.get(day)?.costUsd ?? 0;
    },
    async record(day, u) {
      const cur = usage.get(day) ?? { checks: 0, cachedChecks: 0, tokensIn: 0, tokensOut: 0, searches: 0, costUsd: 0 };
      usage.set(day, {
        checks: cur.checks + u.checks,
        cachedChecks: cur.cachedChecks + u.cachedChecks,
        tokensIn: cur.tokensIn + u.tokensIn,
        tokensOut: cur.tokensOut + u.tokensOut,
        searches: cur.searches + u.searches,
        costUsd: cur.costUsd + u.costUsd,
      });
    },
  };
}

export function dbLimitStore(db: Db): LimitStore {
  return {
    async reserve(key, day, max) {
      // Một câu lệnh: thêm mới (count 1) hoặc +1 khi còn dưới max – không đua khi nhiều request cùng lúc.
      const rows = await db
        .insert(rate_limits)
        .values({ key, day, count: 1 })
        .onConflictDoUpdate({
          target: [rate_limits.key, rate_limits.day],
          set: { count: sql`${rate_limits.count} + 1` },
          setWhere: sql`${rate_limits.count} < ${max}`,
        })
        .returning({ count: rate_limits.count });
      return rows.length > 0 && max > 0;
    },
    async refund(key, day) {
      await db
        .update(rate_limits)
        .set({ count: sql`greatest(${rate_limits.count} - 1, 0)` })
        .where(sql`${rate_limits.key} = ${key} and ${rate_limits.day} = ${day}`);
    },
    async spent(day) {
      const [row] = await db.select({ cost: usage_daily.cost_usd }).from(usage_daily).where(eq(usage_daily.day, day)).limit(1);
      return row?.cost ?? 0;
    },
    async record(day, u) {
      const add = (col: Column, v: number) => sql`${col} + ${v}`;
      await db
        .insert(usage_daily)
        .values({ day, checks: u.checks, cached_checks: u.cachedChecks, tokens_in: u.tokensIn, tokens_out: u.tokensOut, searches: u.searches, cost_usd: u.costUsd })
        .onConflictDoUpdate({
          target: usage_daily.day,
          set: {
            checks: add(usage_daily.checks, u.checks),
            cached_checks: add(usage_daily.cached_checks, u.cachedChecks),
            tokens_in: add(usage_daily.tokens_in, u.tokensIn),
            tokens_out: add(usage_daily.tokens_out, u.tokensOut),
            searches: add(usage_daily.searches, u.searches),
            cost_usd: add(usage_daily.cost_usd, u.costUsd),
            updated_at: new Date(),
          },
        });
    },
  };
}
