import { and, desc, eq, gt, isNotNull, lt } from "drizzle-orm";
import type { CheckEvidence } from "@/lib/agent/ledger";
import { getDb, type Db } from "@/lib/db";
import { checks } from "@/lib/db/schema";
import type { CheckResult } from "@/lib/schema/check";
import type { CheckRecord, CheckStore } from "./store";

// Lưu lượt kiểm vào Postgres (SAA-13). Kho bộ nhớ (store.ts) vẫn lo phát SSE trực tiếp;
// repo lưu lúc lượt dừng (ask / done / error) để: tra cache 24h, GET sau khi khởi động lại, trả lời ask sau deploy.

export const CACHE_MS = 24 * 60 * 60 * 1000;

export type SaveExtra = {
  cacheKey?: string;
  /** Kết quả đủ tốt để dùng lại 24h (không partial, có kết luận). */
  cacheable?: boolean;
  trace?: string[];
  durationMs?: number;
  rounds?: number;
  tokensIn?: number;
  tokensOut?: number;
  /** Bằng chứng cho TryOn – giữ 24 giờ. */
  evidence?: CheckEvidence;
};

/** Bằng chứng chỉ giữ 24 giờ (docs/02 mục 9, 14.3). */
export const EVIDENCE_MS = 24 * 60 * 60 * 1000;

export interface CheckRepo {
  save(r: CheckRecord, extra?: SaveExtra): Promise<void>;
  load(id: string): Promise<CheckRecord | undefined>;
  /** Kết quả còn hạn cache cho khóa này (mới nhất). */
  findCached(key: string, now?: Date): Promise<{ id: string; result: CheckResult } | undefined>;
  /** Bằng chứng của lượt kiểm còn trong hạn 24 giờ. */
  loadEvidence(id: string, now?: Date): Promise<CheckEvidence | undefined>;
  /** Xóa bằng chứng quá 24 giờ (kết quả giữ nguyên). Trả số dòng đã xóa. */
  purgeEvidence(now?: Date): Promise<number>;
}

/**
 * Bản mới nhất của một lượt kiểm (GET /api/check/[id], hỏi tiếp, trang chia sẻ, canh giá, cảnh báo người thân).
 * Vercel chạy nhiều máy chủ, mỗi máy một kho bộ nhớ riêng: lượt đang chạy / đã xong ở máy này thì bộ nhớ là bản mới nhất;
 * lượt "đang hỏi" thì câu trả lời có thể đã rơi vào máy khác và chạy tiếp ở đó → so với DB, lấy bản cập nhật sau.
 */
export async function latestRecord(id: string, store: CheckStore, repo: CheckRepo | undefined): Promise<CheckRecord | undefined> {
  const mem = store.get(id);
  if (mem && mem.status !== "ask") return mem;
  const saved = await repo?.load(id).catch(() => undefined);
  if (!saved || !mem) return saved ?? mem;
  return saved.updated_at > mem.updated_at ? saved : mem;
}

/** Repo theo DATABASE_URL; không có DB → undefined. */
export function defaultRepo(): CheckRepo | undefined {
  const db = getDb();
  return db ? dbRepo(db) : undefined;
}

export function dbRepo(db: Db): CheckRepo {
  return {
    async save(r, extra = {}) {
      const result = [...r.events].reverse().find((e) => e.event === "result");
      const res = result?.event === "result" ? result.data : undefined;
      const row = {
        id: r.id,
        input: r.input,
        answer: r.answer ?? null,
        status: r.status,
        mode: res?.mode ?? "tham_dinh",
        verdict: res?.mode === "tham_dinh" ? res.verdict : null,
        result: res ?? null,
        events: r.events,
        cache_key: extra.cacheKey ?? null,
        cache_until: extra.cacheable && extra.cacheKey ? new Date(r.updated_at + CACHE_MS) : null,
        trace: extra.trace ?? null,
        duration_ms: extra.durationMs ?? null,
        rounds: extra.rounds ?? null,
        tokens_in: extra.tokensIn ?? null,
        tokens_out: extra.tokensOut ?? null,
        evidence: extra.evidence ?? null,
        created_at: new Date(r.created_at),
        updated_at: new Date(r.updated_at),
      };
      const update: Partial<typeof row> = { ...row };
      delete update.id;
      delete update.created_at;
      if (!extra.evidence) delete update.evidence; // lần lưu sau (vd. lỗi ghi lại) không xóa bằng chứng đã có
      await db.insert(checks).values(row).onConflictDoUpdate({ target: checks.id, set: update });
    },

    async load(id) {
      if (!/^[0-9a-f-]{36}$/i.test(id)) return undefined; // cột uuid: chuỗi lạ làm Postgres báo lỗi
      const [row] = await db.select().from(checks).where(eq(checks.id, id)).limit(1);
      if (!row) return undefined;
      return {
        id: row.id,
        input: row.input,
        answer: row.answer ?? undefined,
        status: row.status as CheckRecord["status"],
        events: row.events,
        created_at: row.created_at.getTime(),
        updated_at: row.updated_at.getTime(),
      };
    },

    async findCached(key, now = new Date()) {
      const [row] = await db
        .select({ id: checks.id, result: checks.result })
        .from(checks)
        .where(and(eq(checks.cache_key, key), gt(checks.cache_until, now)))
        .orderBy(desc(checks.updated_at))
        .limit(1);
      return row?.result?.mode === "tham_dinh" ? { id: row.id, result: row.result } : undefined;
    },

    async loadEvidence(id, now = new Date()) {
      if (!/^[0-9a-f-]{36}$/i.test(id)) return undefined;
      const [row] = await db
        .select({ evidence: checks.evidence })
        .from(checks)
        .where(and(eq(checks.id, id), gt(checks.created_at, new Date(now.getTime() - EVIDENCE_MS))))
        .limit(1);
      return row?.evidence ?? undefined;
    },

    async purgeEvidence(now = new Date()) {
      const rows = await db
        .update(checks)
        .set({ evidence: null })
        .where(and(isNotNull(checks.evidence), lt(checks.created_at, new Date(now.getTime() - EVIDENCE_MS))))
        .returning({ id: checks.id });
      return rows.length;
    },
  };
}
