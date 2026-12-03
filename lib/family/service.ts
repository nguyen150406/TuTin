import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto";
import { and, count, eq, gt, inArray, lt, ne } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/lib/db";
import { family_alerts, family_links } from "@/lib/db/schema";
import { escapeHtml, type Mailer } from "@/lib/mail";
import { CASE_VERDICT_LABEL, type CaseResult } from "@/lib/schema/check";
import { errorText } from "@/lib/log";

// Consent Service + Notification Service cho Family Guardian (Architecture mục 4.5, 11 "Human-in-the-loop";
// Data Strategy mục 7.3, 9 notify_family). Đây là logic XÁC ĐỊNH, không giao cho LLM:
//  - Người nhận phải tự bấm đồng ý (consent) qua link trong email; chủ thu hồi được bất cứ lúc nào, người nhận cũng vậy.
//  - Kiểm consent NGAY LÚC GỬI; chỉ gửi bản đã che (kết luận, dấu hiệu, các bước) + link phiếu kiểm – không gửi ảnh chat / QR / STK.
//  - Chống gửi lặp bằng idempotency key (băm link + lượt kiểm); chỉ báo "đã gửi" khi mail service xác nhận.
//  - Không theo dõi ngầm: người thân chỉ nhận cảnh báo khi người dùng BẤM gửi, không xem lịch sử.

export const MAX_LINKS_PER_OWNER = 3;
export const MAX_ALERTS_PER_DAY = 10;
/** Lời mời chưa trả lời quá hạn này thì hết hiệu lực (link trong email không dùng mãi được). */
export const INVITE_TTL_MS = 7 * 86_400_000;
/** Lượt gửi kẹt ở "đang gửi" lâu hơn (máy chủ khởi động lại giữa chừng) thì cho gửi lại. */
export const STALE_SENDING_MS = 10 * 60_000;

const expiredInvite = (l: Pick<FamilyLink, "status" | "created_at">, now: Date) => l.status === "pending" && now.getTime() - new Date(l.created_at).getTime() > INVITE_TTL_MS;

export type LinkStatus = "pending" | "active" | "revoked" | "declined";
type AlertClaim = "claimed" | "sending" | "sent";
export type FamilyLink = {
  id: string;
  owner_hash: string;
  owner_label: string;
  recipient_label: string;
  recipient_email: string | null;
  status: LinkStatus;
  confirm_token: string;
  created_at: Date;
};

export interface FamilyStore {
  create(l: FamilyLink): Promise<void>;
  byOwner(ownerHash: string): Promise<FamilyLink[]>;
  byToken(token: string): Promise<FamilyLink | undefined>;
  update(id: string, patch: Partial<Pick<FamilyLink, "status" | "recipient_email">> & { confirmed_at?: Date; revoked_at?: Date }): Promise<void>;
  /** Giữ chỗ hoặc trả trạng thái của lượt gửi đã có. */
  claimAlert(key: string, linkId: string, checkId: string): Promise<AlertClaim>;
  finishAlert(key: string, ok: boolean): Promise<void>;
  alertsSince(linkIds: string[], since: Date): Promise<number>;
}

export class FamilyError extends Error {
  constructor(
    message: string,
    readonly code: "khong_thay" | "qua_nhieu" | "khong_hop_le" | "chua_dong_y" | "het_luot" | "loi_gui_mail" | "khong_can_bao",
    readonly status: number,
  ) {
    super(message);
  }
}

export const OwnerKey = z.string().regex(/^[a-f0-9]{32,64}$/i);
export const InviteRequest = z.object({
  owner_key: OwnerKey,
  owner_label: z.string().trim().min(1).max(40),
  recipient_label: z.string().trim().min(1).max(40),
  email: z.email().max(200),
});

export type FamilyDeps = { store: FamilyStore; mailer: Mailer; appUrl: string; secret: string; now?: () => Date };

export const ownerHash = (ownerKey: string, secret: string) => createHmac("sha256", secret).update(ownerKey.toLowerCase()).digest("hex");
const maskEmail = (e: string) => e.replace(/^(.{1,2}).*(@.*)$/, "$1•••$2");
const base = (appUrl: string) => appUrl.replace(/\/$/, "");

export type LinkView = { id: string; recipient_label: string; email: string; status: LinkStatus };

export async function listLinks(ownerKey: string, d: Pick<FamilyDeps, "store" | "secret" | "now">): Promise<LinkView[]> {
  const links = await d.store.byOwner(ownerHash(ownerKey, d.secret));
  const now = (d.now ?? (() => new Date()))();
  return links.filter((l) => (l.status === "pending" || l.status === "active") && !expiredInvite(l, now)).map((l) => ({ id: l.id, recipient_label: l.recipient_label, email: l.recipient_email ? maskEmail(l.recipient_email) : "", status: l.status }));
}

export async function countActive(ownerKey: string, d: Pick<FamilyDeps, "store" | "secret">): Promise<number> {
  const links = await d.store.byOwner(ownerHash(ownerKey, d.secret));
  return links.filter((l) => l.status === "active").length;
}

export async function invite(req: z.infer<typeof InviteRequest>, d: FamilyDeps): Promise<LinkView> {
  const oh = ownerHash(req.owner_key, d.secret);
  const now = (d.now ?? (() => new Date()))();
  // Lời mời đã hết hạn không chiếm chỗ và không chặn mời lại cùng email.
  const existing = (await d.store.byOwner(oh)).filter((l) => (l.status === "pending" || l.status === "active") && !expiredInvite(l, now));
  if (existing.length >= MAX_LINKS_PER_OWNER) throw new FamilyError(`Mỗi máy liên kết tối đa ${MAX_LINKS_PER_OWNER} người thân`, "qua_nhieu", 409);
  if (existing.some((l) => l.recipient_email?.toLowerCase() === req.email.toLowerCase())) throw new FamilyError("Người này đã được mời", "qua_nhieu", 409);
  const link: FamilyLink = {
    id: randomUUID(),
    owner_hash: oh,
    owner_label: req.owner_label,
    recipient_label: req.recipient_label,
    recipient_email: req.email,
    status: "pending",
    confirm_token: randomBytes(24).toString("base64url"),
    created_at: now,
  };
  const url = `${base(d.appUrl)}/nguoi-than/xac-nhan?t=${encodeURIComponent(link.confirm_token)}`;
  const who = escapeHtml(req.owner_label);
  try {
    await d.mailer.send({
      to: req.email,
      subject: `${req.owner_label} mời bạn nhận cảnh báo lừa đảo từ TuTin`,
      text: `${req.owner_label} dùng TuTin để kiểm tra trước khi mua hàng và chuyển tiền. Họ muốn bạn nhận email khi TuTin thấy rủi ro, để bạn hỗ trợ kịp thời.\n\nBạn chỉ nhận cảnh báo khi ${req.owner_label} bấm gửi; bạn không xem được lịch sử của họ. Có thể hủy bất cứ lúc nào.\n\nĐồng ý hoặc từ chối: ${url}\n\nNếu không biết người này, bỏ qua email.`,
      html: `<p><b>${who}</b> dùng TuTin để kiểm tra trước khi mua hàng và chuyển tiền. Họ muốn bạn nhận email khi TuTin thấy rủi ro, để bạn hỗ trợ kịp thời.</p><p>Bạn chỉ nhận cảnh báo khi ${who} bấm gửi; bạn không xem được lịch sử của họ. Có thể hủy bất cứ lúc nào.</p><p><a href="${url}">Đồng ý hoặc từ chối</a></p><p style="color:#5b6a64">Nếu không biết người này, bỏ qua email.</p>`,
    });
  } catch {
    throw new FamilyError("Chưa gửi được email mời, bạn kiểm tra lại địa chỉ nhé", "loi_gui_mail", 502);
  }
  await d.store.create(link);
  return { id: link.id, recipient_label: link.recipient_label, email: maskEmail(req.email), status: "pending" };
}

/** Người nhận trả lời lời mời (bấm nút trên trang, không tự đồng ý khi chỉ mở link). */
export async function respond(token: string, accept: boolean, d: Pick<FamilyDeps, "store" | "now">): Promise<{ owner_label: string; status: LinkStatus }> {
  const link = token ? await d.store.byToken(token) : undefined;
  if (!link) throw new FamilyError("Lời mời không còn hiệu lực", "khong_thay", 404);
  const now = (d.now ?? (() => new Date()))();
  if (accept) {
    if (link.status === "revoked" || link.status === "declined") throw new FamilyError("Lời mời đã bị hủy", "khong_thay", 410);
    if (expiredInvite(link, now)) throw new FamilyError("Lời mời đã hết hạn, bạn nhờ người mời gửi lại nhé", "khong_thay", 410);
    await d.store.update(link.id, { status: "active", confirmed_at: now });
    return { owner_label: link.owner_label, status: "active" };
  }
  await d.store.update(link.id, { status: link.status === "active" ? "revoked" : "declined", recipient_email: null, revoked_at: now });
  return { owner_label: link.owner_label, status: link.status === "active" ? "revoked" : "declined" };
}

export async function revokeByOwner(ownerKey: string, linkId: string, d: Pick<FamilyDeps, "store" | "secret" | "now">): Promise<void> {
  const link = (await d.store.byOwner(ownerHash(ownerKey, d.secret))).find((l) => l.id === linkId);
  if (!link) throw new FamilyError("Không tìm thấy liên kết", "khong_thay", 404);
  await d.store.update(link.id, { status: "revoked", recipient_email: null, revoked_at: (d.now ?? (() => new Date()))() });
}

/** Gửi cảnh báo cho người thân đã đồng ý. Người dùng bấm nút mới gọi; consent kiểm ngay lúc này. */
export async function sendAlert(
  ownerKey: string,
  checkId: string,
  d: FamilyDeps & { loadCase: (id: string) => Promise<CaseResult | undefined> },
): Promise<{ sent: number; duplicate: number; pending: number; failed: number }> {
  const res = await d.loadCase(checkId);
  if (!res) throw new FamilyError("Không tìm thấy phiếu kiểm", "khong_thay", 404);
  if (res.risk_level !== "high" && res.risk_level !== "medium") throw new FamilyError("Phiếu kiểm này không có rủi ro cần báo", "khong_can_bao", 422);
  const links = (await d.store.byOwner(ownerHash(ownerKey, d.secret))).filter((l) => l.status === "active" && l.recipient_email);
  if (!links.length) throw new FamilyError("Chưa có người thân nào đồng ý nhận cảnh báo", "chua_dong_y", 409);
  const now = (d.now ?? (() => new Date()))();
  if ((await d.store.alertsSince(links.map((l) => l.id), new Date(now.getTime() - 86_400_000))) >= MAX_ALERTS_PER_DAY) throw new FamilyError("Đã gửi nhiều cảnh báo hôm nay", "het_luot", 429);
  const share = `${base(d.appUrl)}/r/${checkId}`;
  const out = { sent: 0, duplicate: 0, pending: 0, failed: 0 };
  for (const l of links) {
    const key = createHash("sha256").update(`${l.id}:${checkId}`).digest("hex");
    const claim = await d.store.claimAlert(key, l.id, checkId);
    if (claim !== "claimed") {
      if (claim === "sent") out.duplicate++;
      else out.pending++;
      continue;
    }
    let sent = false;
    try {
      // Người nhận có thể đã rút đồng ý từ lúc đọc danh sách hoặc trong lúc giữ chỗ.
      const current = await d.store.byToken(l.confirm_token);
      if (current?.status === "active" && current.recipient_email) {
        const mail = alertMail(current.owner_label, res, share, `${base(d.appUrl)}/nguoi-than/xac-nhan?t=${encodeURIComponent(current.confirm_token)}`);
        await d.mailer.send({ to: current.recipient_email, ...mail });
        sent = true;
      }
    } catch {
      out.failed++;
    }
    // Khi mailer đã nhận mà ghi trạng thái lỗi: chỗ giữ vẫn còn ("đang gửi") nên lần bấm lại không gửi trùng;
    // không ném lỗi để những người thân còn lại vẫn được gửi.
    try {
      await d.store.finishAlert(key, sent);
    } catch (e) {
      console.error(JSON.stringify({ msg: "family_alert_finish_failed", error: errorText(e) }));
    }
    if (sent) out.sent++;
  }
  if (!out.sent && !out.duplicate && !out.pending && !out.failed) throw new FamilyError("Chưa có người thân nào đồng ý nhận cảnh báo", "chua_dong_y", 409);
  return out;
}

/** Nội dung cảnh báo: chỉ kết luận, dấu hiệu (chữ do code viết, không có đoạn trích chat) và các bước – không PII. */
export function alertMail(ownerLabel: string, r: CaseResult, shareUrl: string, manageUrl: string): { subject: string; text: string; html: string } {
  const signals = r.findings.filter((f) => f.severity !== "nhe").slice(0, 3).map((f) => f.text);
  const steps = r.family?.simple_steps ?? [];
  const subject = `TuTin: ${ownerLabel} cần bạn xem giúp – ${CASE_VERDICT_LABEL[r.verdict]}`;
  const text = [
    `${ownerLabel} vừa kiểm tra một yêu cầu trên TuTin và muốn bạn xem giúp.`,
    `Kết luận: ${CASE_VERDICT_LABEL[r.verdict]} – ${r.headline}`,
    signals.length ? `Dấu hiệu:\n${signals.map((s) => `- ${s}`).join("\n")}` : "",
    steps.length ? `Nên làm:\n${steps.map((s) => `- ${s}`).join("\n")}` : "",
    `Xem phiếu kiểm (đã che số tài khoản, số điện thoại): ${shareUrl}`,
    `Hãy gọi điện trực tiếp cho ${ownerLabel}. Không nhận cảnh báo nữa: ${manageUrl}`,
  ]
    .filter(Boolean)
    .join("\n\n");
  const li = (xs: string[]) => `<ul>${xs.map((x) => `<li>${escapeHtml(x)}</li>`).join("")}</ul>`;
  const html = [
    `<p><b>${escapeHtml(ownerLabel)}</b> vừa kiểm tra một yêu cầu trên TuTin và muốn bạn xem giúp.</p>`,
    `<p><b>${escapeHtml(CASE_VERDICT_LABEL[r.verdict])}</b> – ${escapeHtml(r.headline)}</p>`,
    signals.length ? `<p>Dấu hiệu:</p>${li(signals)}` : "",
    steps.length ? `<p>Nên làm:</p>${li(steps)}` : "",
    `<p><a href="${shareUrl}">Xem phiếu kiểm</a> (đã che số tài khoản, số điện thoại).</p>`,
    `<p>Hãy gọi điện trực tiếp cho ${escapeHtml(ownerLabel)}.</p><p style="color:#5b6a64"><a href="${manageUrl}">Không nhận cảnh báo nữa</a></p>`,
  ].join("");
  return { subject, text, html };
}

// ---------- Kho: Postgres hoặc bộ nhớ ----------

export function dbFamilyStore(db: Db): FamilyStore {
  return {
    async create(l) {
      await db.insert(family_links).values(l);
    },
    async byOwner(oh) {
      const rows = await db.select().from(family_links).where(and(eq(family_links.owner_hash, oh), ne(family_links.status, "declined")));
      return rows.map((r) => ({ ...r, status: r.status as LinkStatus }));
    },
    async byToken(t) {
      const [r] = await db.select().from(family_links).where(eq(family_links.confirm_token, t)).limit(1);
      return r ? { ...r, status: r.status as LinkStatus } : undefined;
    },
    async update(id, patch) {
      await db.update(family_links).set(patch).where(eq(family_links.id, id));
    },
    async claimAlert(key, linkId, checkId) {
      const id = randomUUID();
      // Giữ nguyên hàng đã có và đọc trạng thái trong cùng câu lệnh.
      const [row] = await db.insert(family_alerts)
        .values({ id, link_id: linkId, check_id: checkId, idempotency_key: key, status: "sending" })
        .onConflictDoUpdate({ target: family_alerts.idempotency_key, set: { idempotency_key: key } })
        .returning({ id: family_alerts.id, status: family_alerts.status, created_at: family_alerts.created_at });
      if (row.id === id) return "claimed";
      if (row.status === "sent") return "sent";
      // Kẹt ở "đang gửi" quá lâu: giành lại chỗ. Điều kiện "vẫn cũ" nằm trong câu UPDATE nên chỉ một lượt giành được
      // (lượt đầu đặt created_at mới; không so bằng mốc thời gian vì Postgres lưu tới micro giây).
      const cutoff = new Date(Date.now() - STALE_SENDING_MS);
      if (row.created_at < cutoff) {
        const taken = await db
          .update(family_alerts)
          .set({ created_at: new Date() })
          .where(and(eq(family_alerts.idempotency_key, key), eq(family_alerts.status, "sending"), lt(family_alerts.created_at, cutoff)))
          .returning({ id: family_alerts.id });
        if (taken.length) return "claimed";
      }
      return "sending";
    },
    async finishAlert(key, ok) {
      // Gửi lỗi: xóa chỗ giữ để người dùng bấm lại được.
      if (ok) await db.update(family_alerts).set({ status: "sent", sent_at: new Date() }).where(eq(family_alerts.idempotency_key, key));
      else await db.delete(family_alerts).where(eq(family_alerts.idempotency_key, key));
    },
    async alertsSince(ids, since) {
      if (!ids.length) return 0;
      const [r] = await db.select({ n: count() }).from(family_alerts).where(and(inArray(family_alerts.link_id, ids), gt(family_alerts.created_at, since)));
      return Number(r?.n ?? 0);
    },
  };
}

export function memoryFamilyStore(): FamilyStore {
  const links = new Map<string, FamilyLink>();
  const alerts = new Map<string, { link: string; at: number; ok?: boolean }>();
  return {
    async create(l) {
      links.set(l.id, { ...l });
    },
    async byOwner(oh) {
      return [...links.values()].filter((l) => l.owner_hash === oh && l.status !== "declined").map((l) => ({ ...l }));
    },
    async byToken(t) {
      const l = [...links.values()].find((x) => x.confirm_token === t);
      return l ? { ...l } : undefined;
    },
    async update(id, patch) {
      const l = links.get(id);
      if (!l) return;
      if (patch.status) l.status = patch.status;
      if ("recipient_email" in patch) l.recipient_email = patch.recipient_email ?? null;
    },
    async claimAlert(key, linkId) {
      const existing = alerts.get(key);
      if (existing && (existing.ok || Date.now() - existing.at <= STALE_SENDING_MS)) return existing.ok ? "sent" : "sending";
      alerts.set(key, { link: linkId, at: Date.now() });
      return "claimed";
    },
    async finishAlert(key, ok) {
      if (ok) alerts.get(key)!.ok = true;
      else alerts.delete(key);
    },
    async alertsSince(ids, since) {
      return [...alerts.values()].filter((a) => ids.includes(a.link) && a.at > since.getTime()).length;
    },
  };
}
