import { randomBytes, randomUUID } from "node:crypto";
import { and, count, eq, lte, sql } from "drizzle-orm";
import { z } from "zod";
import { matchProduct } from "@/lib/agent/match";
import type { Db } from "@/lib/db";
import { watches, type WatchTarget } from "@/lib/db/schema";
import { vnDay, type LimitStore } from "@/lib/limits";
import { escapeHtml, MailError, type Mail, type Mailer } from "@/lib/mail";
import type { CheckResult } from "@/lib/schema/check";
import { parseProductUrl } from "@/lib/tools/parse-link";
import { readPage } from "@/lib/tools/read-page";
import { tikiProduct } from "@/lib/tools/tiki";
import { lowestPrice, watchTargets } from "./targets";

// Canh giá (SAA-34, docs/02 mục 10): người dùng đặt giá mong muốn + email → mỗi 6 giờ đọc lại giá ở các nơi uy tín
// đã tìm được lúc kiểm (Tiki API / trang nhà bán lẻ – không chạy lại cả vòng agent). Có giá ≤ mục tiêu và so khớp
// chắc chắn cùng món → gửi email một lần rồi kết thúc. Email xóa khỏi DB khi watch kết thúc.

export const WATCH_DAYS = 30;
export const MAX_ACTIVE_PER_EMAIL = 3;
export const MAX_ACTIVE_TOTAL = 200;
export const CREATES_PER_IP_PER_DAY = 5;
/** Lần đọc giá cách nhau ít nhất chừng này (cron 6 giờ; chạy tay `force` thì bỏ qua). */
const MIN_RECHECK_MS = 60 * 60_000;
const DAY_MS = 24 * 3600_000;

export const WatchRequest = z.object({
  check_id: z.uuid(),
  email: z.email().max(200),
  target_vnd: z.number().int().min(1000).max(2_000_000_000),
});
export type WatchRequest = z.infer<typeof WatchRequest>;

export class WatchError extends Error {
  constructor(
    message: string,
    readonly code: "khong_thay_ket_qua" | "khong_co_noi_canh" | "da_re_hon" | "qua_nhieu_canh_gia" | "het_cho" | "het_luot" | "loi_gui_mail",
    readonly status: number,
  ) {
    super(message);
  }
}

export type WatchDeps = {
  db: Db;
  mailer: Mailer;
  /** Địa chỉ app cho link hủy trong email. */
  appUrl: string;
  loadResult: (checkId: string) => Promise<CheckResult | undefined>;
  limits?: LimitStore;
  ipHash?: string;
  now?: number;
};

const vnd = (n: number) => `${n.toLocaleString("de-DE")}đ`;

function cancelUrl(appUrl: string, token: string): string {
  return `${appUrl.replace(/\/$/, "")}/huy-canh-gia?t=${encodeURIComponent(token)}`;
}

export function confirmMail(to: string, name: string, target: number, places: number, cancel: string): Mail {
  const lines = [
    `TuTin đã bật canh giá cho: ${name}`,
    `Khi có nơi bán uy tín giá từ ${vnd(target)} trở xuống, TuTin sẽ gửi email báo bạn.`,
    `TuTin kiểm tra ${places} nơi bán mỗi 6 giờ, trong ${WATCH_DAYS} ngày.`,
    `Không phải bạn đặt, hoặc không cần nữa? Hủy tại đây: ${cancel}`,
  ];
  return {
    to,
    subject: `TuTin đã bật canh giá: ${name.slice(0, 80)}`,
    text: lines.join("\n\n"),
    html: lines.slice(0, 3).map((l) => `<p>${escapeHtml(l)}</p>`).join("") + `<p>Không phải bạn đặt, hoặc không cần nữa? <a href="${escapeHtml(cancel)}">Hủy canh giá</a></p>`,
  };
}

export function hitMail(to: string, name: string, hit: { seller: string; url: string; price_vnd: number }, target: number, at: Date): Mail {
  const when = at.toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", timeZone: "Asia/Ho_Chi_Minh" });
  const lines = [
    `${name} đang có giá ${vnd(hit.price_vnd)} tại ${hit.seller} (bạn muốn từ ${vnd(target)} trở xuống).`,
    `Giá đọc lúc ${when}. Giá có thể đổi, bạn xem lại trên trang trước khi mua.`,
    `Mở trang: ${hit.url}`,
    "TuTin đã tắt canh giá cho món này. Muốn canh tiếp thì bạn kiểm tra lại món trên TuTin.",
  ];
  return {
    to,
    subject: `Có giá tốt: ${name.slice(0, 60)} còn ${vnd(hit.price_vnd)}`,
    text: lines.join("\n\n"),
    html: [lines[0], lines[1]].map((l) => `<p>${escapeHtml(l)}</p>`).join("") + `<p><a href="${escapeHtml(hit.url)}">Mở trang ${escapeHtml(hit.seller)}</a></p><p>${escapeHtml(lines[3])}</p>`,
  };
}

/** Bật canh giá. Gửi email xác nhận có link hủy; gửi lỗi thì không lưu. */
export async function createWatch(req: WatchRequest, deps: WatchDeps): Promise<{ id: string; expires_at: string; places: number }> {
  const now = deps.now ?? Date.now();
  const email = req.email.trim().toLowerCase();
  const result = await deps.loadResult(req.check_id);
  if (!result) throw new WatchError("Không tìm thấy kết quả kiểm tra", "khong_thay_ket_qua", 404);
  const targets = watchTargets(result);
  if (!targets.length) throw new WatchError("Không có nơi bán uy tín nào đọc lại được giá", "khong_co_noi_canh", 400);
  const low = lowestPrice(targets);
  if (low && req.target_vnd >= low) throw new WatchError(`Đang có nơi bán ${vnd(low)}, đã bằng hoặc rẻ hơn mức bạn muốn`, "da_re_hon", 400);

  const [{ n: mine }] = await deps.db.select({ n: count() }).from(watches).where(and(eq(watches.email, email), eq(watches.status, "active")));
  if (mine >= MAX_ACTIVE_PER_EMAIL) throw new WatchError(`Mỗi email canh tối đa ${MAX_ACTIVE_PER_EMAIL} món cùng lúc`, "qua_nhieu_canh_gia", 429);
  const [{ n: all }] = await deps.db.select({ n: count() }).from(watches).where(eq(watches.status, "active"));
  if (all >= MAX_ACTIVE_TOTAL) throw new WatchError("TuTin đang canh quá nhiều món, bạn thử lại sau nhé", "het_cho", 503);
  if (deps.limits && deps.ipHash && !(await deps.limits.reserve(`watch:${deps.ipHash}`, vnDay(now), CREATES_PER_IP_PER_DAY))) {
    throw new WatchError("Hôm nay bạn đã bật canh giá nhiều lần, mai thử lại nhé", "het_luot", 429);
  }

  const id = randomUUID();
  const token = randomBytes(24).toString("base64url");
  const expires = new Date(now + WATCH_DAYS * DAY_MS);
  const name = result.product.name;
  await deps.db.insert(watches).values({
    id,
    check_id: req.check_id,
    product_name: name,
    email,
    target_vnd: req.target_vnd,
    targets,
    cancel_token: token,
    expires_at: expires,
    created_at: new Date(now),
  });
  try {
    await deps.mailer.send(confirmMail(email, name, req.target_vnd, targets.length, cancelUrl(deps.appUrl, token)));
  } catch (e) {
    await deps.db.delete(watches).where(eq(watches.id, id));
    if (deps.limits && deps.ipHash) await deps.limits.refund(`watch:${deps.ipHash}`, vnDay(now)).catch(() => undefined);
    console.error(JSON.stringify({ msg: "watch_mail_failed", error: e instanceof Error ? e.message : String(e) }));
    const badAddress = e instanceof MailError && e.status === 422; // Resend: địa chỉ không hợp lệ
    throw new WatchError(badAddress ? "Chưa gửi được email xác nhận, bạn kiểm tra lại địa chỉ email nhé" : "Chưa gửi được email xác nhận, bạn thử lại sau ít phút nhé", "loi_gui_mail", 502);
  }
  console.log(JSON.stringify({ msg: "watch_created", watch_id: id, check_id: req.check_id, places: targets.length }));
  return { id, expires_at: expires.toISOString(), places: targets.length };
}

/** Hủy bằng mã trong email. Trả tên món nếu hủy được, undefined nếu mã sai / đã kết thúc. */
export async function cancelWatch(db: Db, token: string): Promise<string | undefined> {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return undefined;
  const [row] = await db
    .update(watches)
    .set({ status: "cancelled", email: null })
    .where(and(eq(watches.cancel_token, token), eq(watches.status, "active")))
    .returning({ name: watches.product_name });
  return row?.name;
}

export type PriceReader = (url: string) => Promise<{ price_vnd?: number; name?: string }>;

/** Đọc lại giá một nơi bán: Tiki qua API, nơi khác đọc trang (ld+json / giá trên trang). */
export const readPrice: PriceReader = async (url) => {
  const parsed = parseProductUrl(url);
  if (parsed?.platform === "tiki" && parsed.item_id) {
    const p = await tikiProduct(parsed.item_id);
    return { price_vnd: p.price_vnd, name: p.name };
  }
  const r = await readPage(url);
  return { price_vnd: r.product?.price_vnd, name: r.product?.name ?? r.title };
};

export type RunSummary = { checked: number; hits: number; expired: number; errors: number };

/**
 * Một lượt canh giá (cron mỗi 6 giờ hoặc chạy tay). Nhận việc bằng UPDATE … FOR UPDATE SKIP LOCKED nên hai lượt
 * chạy chồng không đọc trùng một watch. Gửi email lỗi → giữ active, lượt sau thử lại.
 */
export async function runWatches(deps: { db: Db; mailer: Mailer; read?: PriceReader; now?: number; force?: boolean; limit?: number }): Promise<RunSummary> {
  const now = new Date(deps.now ?? Date.now());
  const read = deps.read ?? readPrice;
  const summary: RunSummary = { checked: 0, hits: 0, expired: 0, errors: 0 };

  const expired = await deps.db
    .update(watches)
    .set({ status: "expired", email: null })
    .where(and(eq(watches.status, "active"), lte(watches.expires_at, now)))
    .returning({ id: watches.id });
  summary.expired = expired.length;

  // Tham số thời gian trong sql`` thô gửi dạng chuỗi ISO (postgres-js không nhận Date ở đây).
  const nowIso = now.toISOString();
  const beforeIso = new Date(now.getTime() - (deps.force ? 0 : MIN_RECHECK_MS)).toISOString();
  const claimed = await deps.db
    .update(watches)
    .set({ last_checked_at: now })
    .where(
      sql`${watches.id} in (select ${watches.id} from ${watches} where ${watches.status} = 'active' and ${watches.expires_at} > ${nowIso}::timestamptz
        and (${watches.last_checked_at} is null or ${watches.last_checked_at} <= ${beforeIso}::timestamptz)
        order by ${watches.last_checked_at} asc nulls first limit ${deps.limit ?? 50} for update skip locked)`,
    )
    .returning();

  const handle = async (w: (typeof claimed)[number]) => {
    summary.checked++;
    // Đọc các nơi bán của một watch song song (≤ 5); lỗi một nơi thì giữ giá cũ.
    const reads = await Promise.all(
      w.targets.map(async (t) => {
        try {
          return { t, r: await read(t.url) };
        } catch (e) {
          summary.errors++;
          console.error(JSON.stringify({ msg: "watch_read_failed", watch_id: w.id, url: t.url, error: e instanceof Error ? e.message : String(e) }));
          return { t, r: undefined };
        }
      }),
    );
    const targets: WatchTarget[] = reads.map(({ t, r }) => ({ ...t, price_vnd: r?.price_vnd ?? t.price_vnd }));
    let hit: { seller: string; url: string; price_vnd: number } | undefined;
    for (const { t, r } of reads) {
      const same = r?.name ? matchProduct(w.product_name, r.name).verdict === "chac_chan" : false;
      if (r?.price_vnd && r.price_vnd <= w.target_vnd && same && (!hit || r.price_vnd < hit.price_vnd)) hit = { seller: t.seller, url: t.url, price_vnd: r.price_vnd };
    }
    if (hit && w.email) {
      try {
        await deps.mailer.send(hitMail(w.email, w.product_name, hit, w.target_vnd, now));
        await deps.db.update(watches).set({ status: "hit", notified_at: now, email: null, targets }).where(eq(watches.id, w.id));
        summary.hits++;
        console.log(JSON.stringify({ msg: "watch_hit", watch_id: w.id, price_vnd: hit.price_vnd }));
        return;
      } catch (e) {
        summary.errors++;
        console.error(JSON.stringify({ msg: "watch_mail_failed", watch_id: w.id, error: e instanceof Error ? e.message : String(e) }));
      }
    }
    await deps.db.update(watches).set({ targets }).where(eq(watches.id, w.id));
  };
  // 4 watch một lúc: 50 watch × 5 nơi xong trong vài phút (workflow chờ tối đa 5 phút), không dồn tải lên một trang.
  for (let i = 0; i < claimed.length; i += 4) await Promise.all(claimed.slice(i, i + 4).map(handle));
  console.log(JSON.stringify({ msg: "watch_run", ...summary }));
  return summary;
}
