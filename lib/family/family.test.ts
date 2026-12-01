import { describe, expect, it, vi } from "vitest";
import type { Mail, Mailer } from "@/lib/mail";
import type { CaseResult } from "@/lib/schema/check";
import { countActive, invite, listLinks, memoryFamilyStore, respond, revokeByOwner, sendAlert, type FamilyDeps } from "./service";

const OWNER = "c".repeat(32);

function deps(fail = false): FamilyDeps & { sent: Mail[] } {
  const sent: Mail[] = [];
  const mailer: Mailer = {
    async send(m) {
      if (fail) throw new Error("mail down");
      sent.push(m);
    },
  };
  return { store: memoryFamilyStore(), mailer, appUrl: "https://tutin.test", secret: "s".repeat(20), sent };
}

const highCase: CaseResult = {
  mode: "bao_ve",
  partial: false,
  task: "thanh_toan",
  verdict: "rui_ro_cao",
  risk_level: "high",
  headline: "Rủi ro cao: xin mã OTP – đừng chuyển tiền",
  agents: ["orchestrator", "payment_scam", "family_guardian"],
  findings: [{ id: "f1", agent: "payment_scam", code: "otp_request", text: "Xin mã OTP / mã xác nhận", severity: "nang", evidence_ids: ["e1"], assessment: "observed_risk_signal" }],
  evidence: [{ id: "e1", source_type: "user_text", label: "Nội dung bạn gửi", excerpt: "gửi mã OTP cho [SĐT •••678]", verification_status: "observed_not_independently_verified", retrieved_at: "2026-12-01T00:00:00.000Z" }],
  missing_information: [],
  actions: [],
  family: { verdict: "de_xuat_nho_nguoi_than", simple_steps: ["Dừng lại."], can_alert: true },
  uses_draft_knowledge: true,
  checked_at: "2026-12-01T00:00:00.000Z",
};
const CHECK = "11111111-1111-4111-8111-111111111111";

function tokenFrom(m: Mail): string {
  return decodeURIComponent(m.text.match(/t=([^\s]+)/)![1]);
}

describe("Family consent + cảnh báo", () => {
  it("chưa đồng ý thì không gửi; đồng ý rồi gửi một lần (idempotent), không có đoạn trích chat", async () => {
    const d = deps();
    await invite({ owner_key: OWNER, owner_label: "Mẹ Lan", recipient_label: "Con gái", email: "con@example.com" }, d);
    expect(d.sent).toHaveLength(1);
    expect(await countActive(OWNER, d)).toBe(0);
    await expect(sendAlert(OWNER, CHECK, { ...d, loadCase: async () => highCase })).rejects.toMatchObject({ code: "chua_dong_y" });

    await respond(tokenFrom(d.sent[0]), true, d);
    expect(await countActive(OWNER, d)).toBe(1);
    const r1 = await sendAlert(OWNER, CHECK, { ...d, loadCase: async () => highCase });
    expect(r1).toEqual({ sent: 1, duplicate: 0, pending: 0, failed: 0 });
    const alert = d.sent[1];
    expect(alert.to).toBe("con@example.com");
    expect(alert.text).toContain("https://tutin.test/r/" + CHECK);
    expect(alert.text).not.toContain("gửi mã OTP cho"); // không gửi đoạn trích tin nhắn
    const r2 = await sendAlert(OWNER, CHECK, { ...d, loadCase: async () => highCase });
    expect(r2).toEqual({ sent: 0, duplicate: 1, pending: 0, failed: 0 });
  });

  it("thu hồi → không gửi nữa; người nhận tự hủy được", async () => {
    const d = deps();
    const link = await invite({ owner_key: OWNER, owner_label: "Bố", recipient_label: "Con trai", email: "a@example.com" }, d);
    await respond(tokenFrom(d.sent[0]), true, d);
    await revokeByOwner(OWNER, link.id, d);
    await expect(sendAlert(OWNER, CHECK, { ...d, loadCase: async () => highCase })).rejects.toMatchObject({ code: "chua_dong_y" });
    expect(await listLinks(OWNER, d)).toEqual([]);
  });

  it("bỏ qua người rút đồng ý trong lúc đang gửi một đợt cảnh báo", async () => {
    const d = deps();
    await invite({ owner_key: OWNER, owner_label: "Bố", recipient_label: "Con", email: "first@example.com" }, d);
    await invite({ owner_key: OWNER, owner_label: "Bố", recipient_label: "Cháu", email: "second@example.com" }, d);
    const [firstToken, secondToken] = d.sent.map(tokenFrom);
    await respond(firstToken, true, d);
    await respond(secondToken, true, d);
    const recipients: string[] = [];
    const mailer: Mailer = {
      async send(mail) {
        recipients.push(mail.to);
        if (mail.to === "first@example.com") await respond(secondToken, false, d);
      },
    };

    await expect(sendAlert(OWNER, CHECK, { ...d, mailer, loadCase: async () => highCase })).resolves.toEqual({ sent: 1, duplicate: 0, pending: 0, failed: 0 });
    expect(recipients).toEqual(["first@example.com"]);
  });

  it("lượt gửi đồng thời chưa được xác nhận và có thể thử lại sau lỗi", async () => {
    const d = deps();
    await invite({ owner_key: OWNER, owner_label: "Bố", recipient_label: "Con", email: "recipient@example.invalid" }, d);
    await respond(tokenFrom(d.sent[0]), true, d);
    const { promise: started, resolve: start } = Promise.withResolvers<void>();
    const { promise: blocked, resolve: unblock } = Promise.withResolvers<void>();
    const mailer: Mailer = {
      async send() {
        start();
        await blocked;
        throw new Error("mail down");
      },
    };
    const loadCase = async () => highCase;
    const first = sendAlert(OWNER, CHECK, { ...d, mailer, loadCase });
    await started;
    try {
      expect(await sendAlert(OWNER, CHECK, { ...d, mailer, loadCase })).toEqual({ sent: 0, duplicate: 0, pending: 1, failed: 0 });
    } finally {
      unblock();
    }
    expect(await first).toEqual({ sent: 0, duplicate: 0, pending: 0, failed: 1 });
    expect(await sendAlert(OWNER, CHECK, { ...d, loadCase })).toEqual({ sent: 1, duplicate: 0, pending: 0, failed: 0 });
  });

  it("phiếu không có rủi ro → không báo", async () => {
    const d = deps();
    await invite({ owner_key: OWNER, owner_label: "Bố", recipient_label: "Con", email: "b@example.com" }, d);
    await respond(tokenFrom(d.sent[0]), true, d);
    await expect(sendAlert(OWNER, CHECK, { ...d, loadCase: async () => ({ ...highCase, risk_level: "low", verdict: "chua_thay_dau_hieu" }) })).rejects.toMatchObject({ code: "khong_can_bao" });
  });

  it("gửi mail mời lỗi → không lưu liên kết; tối đa 3 người", async () => {
    const bad = deps(true);
    await expect(invite({ owner_key: OWNER, owner_label: "X", recipient_label: "Y", email: "c@example.com" }, bad)).rejects.toMatchObject({ code: "loi_gui_mail" });
    expect(await listLinks(OWNER, bad)).toEqual([]);
    const d = deps();
    for (const e of ["1@x.vn", "2@x.vn", "3@x.vn"]) await invite({ owner_key: OWNER, owner_label: "X", recipient_label: "Y", email: e }, d);
    await expect(invite({ owner_key: OWNER, owner_label: "X", recipient_label: "Y", email: "4@x.vn" }, d)).rejects.toMatchObject({ code: "qua_nhieu" });
  });

  it("danh sách chỉ hiện email đã che", async () => {
    const d = deps();
    await invite({ owner_key: OWNER, owner_label: "X", recipient_label: "Y", email: "nguyenvana@example.com" }, d);
    expect((await listLinks(OWNER, d))[0].email).toBe("ng•••@example.com");
  });
});

describe("hạn lời mời, lượt gửi kẹt, lỗi ghi trạng thái", () => {
  it("lời mời quá 7 ngày không đồng ý được, không chiếm chỗ và mời lại được", async () => {
    let now = new Date("2026-12-01T00:00:00Z");
    const d = { ...deps(), now: () => now };
    await invite({ owner_key: OWNER, owner_label: "Mẹ", recipient_label: "Con", email: "con@example.com" }, d);
    now = new Date("2026-12-09T00:00:00Z");
    await expect(respond(tokenFrom(d.sent[0]), true, d)).rejects.toMatchObject({ status: 410 });
    expect(await listLinks(OWNER, d)).toEqual([]);
    await invite({ owner_key: OWNER, owner_label: "Mẹ", recipient_label: "Con", email: "con@example.com" }, d);
    await respond(tokenFrom(d.sent[1]), true, d);
    expect(await countActive(OWNER, d)).toBe(1);
  });

  it("lượt 'đang gửi' quá 10 phút thì gửi lại được", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-01T00:00:00Z") });
    try {
      const store = memoryFamilyStore();
      expect(await store.claimAlert("k", "l1", CHECK)).toBe("claimed");
      expect(await store.claimAlert("k", "l1", CHECK)).toBe("sending");
      vi.setSystemTime(new Date("2026-12-01T00:11:00Z"));
      expect(await store.claimAlert("k", "l1", CHECK)).toBe("claimed");
    } finally {
      vi.useRealTimers();
    }
  });

  it("email đã gửi mà ghi trạng thái lỗi: vẫn báo đã gửi, không ném lỗi", async () => {
    const d = deps();
    await invite({ owner_key: OWNER, owner_label: "Mẹ", recipient_label: "Con", email: "con@example.com" }, d);
    await respond(tokenFrom(d.sent[0]), true, d);
    const store = { ...d.store, finishAlert: async () => { throw new Error("db down"); } };
    const err = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(await sendAlert(OWNER, CHECK, { ...d, store, loadCase: async () => highCase })).toMatchObject({ sent: 1, failed: 0 });
    err.mockRestore();
  });
});

describe("dbFamilyStore trên Postgres thật (PGlite + migration drizzle/)", () => {
  it("consent, idempotency key unique, thu hồi xóa email; lượt bảo vệ lưu chữ đã che", async () => {
    const { PGlite } = await import("@electric-sql/pglite");
    const { drizzle } = await import("drizzle-orm/pglite");
    const { migrate } = await import("drizzle-orm/pglite/migrator");
    const schema = await import("@/lib/db/schema");
    const { dbFamilyStore } = await import("./service");
    const db = drizzle(new PGlite(), { schema });
    await migrate(db, { migrationsFolder: "./drizzle" });
    const d = { ...deps(), store: dbFamilyStore(db as never) };
    const link = await invite({ owner_key: OWNER, owner_label: "Mẹ", recipient_label: "Con", email: "con@example.com" }, d);
    await respond(tokenFrom(d.sent[0]), true, d);
    expect(await countActive(OWNER, d)).toBe(1);
    expect(await d.store.claimAlert("pending-test", link.id, CHECK)).toBe("claimed");
    expect(await d.store.claimAlert("pending-test", link.id, CHECK)).toBe("sending");
    await d.store.finishAlert("pending-test", false);
    expect(await sendAlert(OWNER, CHECK, { ...d, loadCase: async () => highCase })).toEqual({ sent: 1, duplicate: 0, pending: 0, failed: 0 });
    expect(await sendAlert(OWNER, CHECK, { ...d, loadCase: async () => highCase })).toEqual({ sent: 0, duplicate: 1, pending: 0, failed: 0 });
    // Lượt kẹt "đang gửi" quá 10 phút (máy chủ khởi động lại giữa chừng) thì giành lại được, và chỉ một lần.
    expect(await d.store.claimAlert("stale-test", link.id, CHECK)).toBe("claimed");
    const { eq } = await import("drizzle-orm");
    await db.update(schema.family_alerts).set({ created_at: new Date(Date.now() - 11 * 60_000) }).where(eq(schema.family_alerts.idempotency_key, "stale-test"));
    expect(await d.store.claimAlert("stale-test", link.id, CHECK)).toBe("claimed");
    expect(await d.store.claimAlert("stale-test", link.id, CHECK)).toBe("sending");
    await revokeByOwner(OWNER, link.id, d);
    const rows = await db.select().from(schema.family_links);
    expect(rows[0]).toMatchObject({ status: "revoked", recipient_email: null });
  }, 30_000);
});
