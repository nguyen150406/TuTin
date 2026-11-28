import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/lib/db";
import * as schema from "@/lib/db/schema";
import { watches } from "@/lib/db/schema";
import { memoryLimitStore } from "@/lib/limits";
import { resendMailer, type Mail, type Mailer } from "@/lib/mail";
import { SAMPLE_NEN_MUA } from "@/lib/schema/fixtures";
import type { CheckResult } from "@/lib/schema/check";
import { cronAuthorized } from "./index";
import { cancelWatch, createWatch, runWatches, WatchError, type PriceReader, type WatchDeps } from "./service";
import { lowestPrice, suggestedTarget, watchTargets } from "./targets";

const TIKI = SAMPLE_NEN_MUA.product.url!;
const FPT = SAMPLE_NEN_MUA.cheaper[0].url;
const CPS = SAMPLE_NEN_MUA.cheaper[1].url;
const NAME = SAMPLE_NEN_MUA.product.name;

let db: Db;
beforeAll(async () => {
  const d = drizzle(new PGlite(), { schema });
  await migrate(d, { migrationsFolder: "./drizzle" });
  db = d as unknown as Db;
}, 30_000);
beforeEach(async () => {
  await db.delete(watches);
});

function outbox(fail = false): Mailer & { sent: Mail[] } {
  const sent: Mail[] = [];
  return {
    sent,
    async send(m) {
      if (fail) throw new Error("smtp down");
      sent.push(m);
    },
  };
}

const checkId = crypto.randomUUID();
const deps = (over: Partial<WatchDeps> = {}): WatchDeps => ({
  db,
  mailer: outbox(),
  appUrl: "https://tutin.example",
  loadResult: async (id) => (id === checkId ? SAMPLE_NEN_MUA : undefined),
  ...over,
});
const req = (over: Partial<{ email: string; target_vnd: number; check_id: string }> = {}) => ({ check_id: checkId, email: "Me@Example.com", target_vnd: 250000, ...over });

describe("nơi canh giá (SAA-34)", () => {
  it("chỉ nơi uy tín đọc lại được; bỏ Shopee / TikTok; giá gợi ý thấp hơn 5%", () => {
    const t = watchTargets(SAMPLE_NEN_MUA);
    expect(t.map((x) => x.url)).toEqual([FPT, CPS, TIKI]);
    expect(lowestPrice(t)).toBe(269000);
    expect(suggestedTarget(t)).toBe(255000);
    const shopee: CheckResult = { ...SAMPLE_NEN_MUA, product: { ...SAMPLE_NEN_MUA.product, url: "https://shopee.vn/a-i.1.2", seller_tier: 1 }, cheaper: [] };
    expect(watchTargets(shopee)).toEqual([]);
    const shop4: CheckResult = { ...SAMPLE_NEN_MUA, product: { ...SAMPLE_NEN_MUA.product, seller_tier: 4 }, cheaper: [] };
    expect(watchTargets(shop4)).toEqual([]);
  });
});

describe("bật / hủy canh giá", () => {
  it("lưu, gửi email xác nhận có link hủy; email viết thường", async () => {
    const mailer = outbox();
    const out = await createWatch(req(), deps({ mailer }));
    expect(out.places).toBe(3);
    const [row] = await db.select().from(watches);
    expect(row).toMatchObject({ email: "me@example.com", status: "active", target_vnd: 250000, product_name: NAME });
    expect(mailer.sent).toHaveLength(1);
    expect(mailer.sent[0].to).toBe("me@example.com");
    expect(mailer.sent[0].text).toContain(`https://tutin.example/huy-canh-gia?t=${row.cancel_token}`);
    expect(mailer.sent[0].text).toContain("250.000đ");

    expect(await cancelWatch(db, row.cancel_token)).toBe(NAME);
    const [after] = await db.select().from(watches);
    expect(after).toMatchObject({ status: "cancelled", email: null });
    expect(await cancelWatch(db, row.cancel_token)).toBeUndefined(); // hủy lần hai
    expect(await cancelWatch(db, "x")).toBeUndefined();
  });

  it("từ chối: không có kết quả, giá mong muốn ≥ giá đang có, quá 3 món / email, quá lượt / IP", async () => {
    await expect(createWatch(req({ check_id: crypto.randomUUID() }), deps())).rejects.toMatchObject({ code: "khong_thay_ket_qua" });
    await expect(createWatch(req({ target_vnd: 269000 }), deps())).rejects.toMatchObject({ code: "da_re_hon" });
    for (let i = 0; i < 3; i++) await createWatch(req(), deps());
    await expect(createWatch(req({ email: "me@example.com" }), deps())).rejects.toMatchObject({ code: "qua_nhieu_canh_gia" });
    const limits = memoryLimitStore();
    for (let i = 0; i < 5; i++) await createWatch(req({ email: `a${i}@example.com` }), deps({ limits, ipHash: "h" }));
    await expect(createWatch(req({ email: "b@example.com" }), deps({ limits, ipHash: "h" }))).rejects.toBeInstanceOf(WatchError);
  });

  it("gửi email xác nhận lỗi → không lưu", async () => {
    await expect(createWatch(req(), deps({ mailer: outbox(true) }))).rejects.toMatchObject({ code: "loi_gui_mail" });
    expect(await db.select().from(watches)).toHaveLength(0);
  });
});

describe("lượt canh giá", () => {
  const prices = (map: Record<string, { price_vnd?: number; name?: string } | Error>): PriceReader => async (url) => {
    const v = map[url];
    if (v instanceof Error) throw v;
    return v ?? {};
  };

  it("có nơi ≤ giá mong muốn và cùng món → gửi email một lần, kết thúc, xóa email", async () => {
    await createWatch(req(), deps());
    const mailer = outbox();
    const read = prices({ [FPT]: { price_vnd: 249000, name: "Tai nghe Bluetooth TWS Xiaomi Redmi Buds 6 Play" }, [CPS]: { price_vnd: 275000, name: "Tai nghe Xiaomi Redmi Buds 6 Play" }, [TIKI]: new Error("Tiki chặn") });
    const s = await runWatches({ db, mailer, read });
    expect(s).toMatchObject({ checked: 1, hits: 1, errors: 1 });
    expect(mailer.sent[0].subject).toContain("249.000đ");
    expect(mailer.sent[0].text).toContain(FPT);
    const [row] = await db.select().from(watches);
    expect(row).toMatchObject({ status: "hit", email: null });
    expect(row.targets.find((t) => t.url === FPT)?.price_vnd).toBe(249000);
    expect((await runWatches({ db, mailer, read, force: true })).checked).toBe(0); // đã kết thúc
  });

  it("giá rẻ nhưng khác món (bản Pro) → không báo; cập nhật giá; lượt sau trong 1 giờ không đọc lại trừ khi force", async () => {
    await createWatch(req(), deps());
    const mailer = outbox();
    const read = prices({ [FPT]: { price_vnd: 199000, name: "Tai nghe Redmi Buds 6 Pro" }, [CPS]: { price_vnd: 270000, name: "Tai nghe Xiaomi Redmi Buds 6 Play" } });
    const now = Date.now();
    expect(await runWatches({ db, mailer, read, now })).toMatchObject({ checked: 1, hits: 0 });
    expect(mailer.sent).toHaveLength(0);
    const [row] = await db.select().from(watches);
    expect(row.status).toBe("active");
    expect(row.targets.find((t) => t.url === CPS)?.price_vnd).toBe(270000);
    expect((await runWatches({ db, mailer, read, now: now + 10 * 60_000 })).checked).toBe(0);
    expect((await runWatches({ db, mailer, read, now: now + 10 * 60_000, force: true })).checked).toBe(1);
    expect((await runWatches({ db, mailer, read, now: now + 2 * 3600_000 })).checked).toBe(1);
  });

  it("gửi email báo giá lỗi → giữ active để lượt sau thử lại", async () => {
    await createWatch(req(), deps());
    const read = prices({ [FPT]: { price_vnd: 240000, name: "Tai nghe Bluetooth TWS Xiaomi Redmi Buds 6 Play" } });
    expect(await runWatches({ db, mailer: outbox(true), read })).toMatchObject({ hits: 0, errors: 1 });
    const [row] = await db.select().from(watches);
    expect(row.status).toBe("active");
    expect(row.email).toBe("me@example.com");
  });

  it("quá 30 ngày → hết hạn, xóa email, không đọc giá", async () => {
    await createWatch(req(), deps());
    const later = Date.now() + 31 * 24 * 3600_000;
    let reads = 0;
    const s = await runWatches({ db, mailer: outbox(), read: async () => (reads++, {}), now: later });
    expect(s).toMatchObject({ expired: 1, checked: 0 });
    expect(reads).toBe(0);
    const [row] = await db.select().from(watches).where(eq(watches.status, "expired"));
    expect(row.email).toBeNull();
  });
});

describe("cron + email", () => {
  it("cron chỉ nhận đúng CRON_SECRET", () => {
    const h = (v?: string) => new Headers(v ? { authorization: v } : {});
    expect(cronAuthorized(h("Bearer 0123456789abcdef"), "0123456789abcdef")).toBe(true);
    expect(cronAuthorized(h("Bearer sai"), "0123456789abcdef")).toBe(false);
    expect(cronAuthorized(h(), "0123456789abcdef")).toBe(false);
    expect(cronAuthorized(h("Bearer x"), undefined)).toBe(false);
  });

  it("Resend: gọi đúng API, lỗi HTTP thành MailError", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const ok = (async (url: string, init: RequestInit) => (calls.push({ url, init }), new Response("{}", { status: 200 }))) as unknown as typeof fetch;
    await resendMailer("re_key", "TuTin <a@b.vn>", ok).send({ to: "x@y.vn", subject: "s", text: "t", html: "<p>t</p>" });
    expect(calls[0].url).toBe("https://api.resend.com/emails");
    expect((calls[0].init.headers as Record<string, string>).Authorization).toBe("Bearer re_key");
    expect(JSON.parse(calls[0].init.body as string)).toMatchObject({ from: "TuTin <a@b.vn>", to: ["x@y.vn"], subject: "s" });
    const bad = (async () => new Response("invalid", { status: 422 })) as unknown as typeof fetch;
    await expect(resendMailer("k", "f", bad).send({ to: "x@y.vn", subject: "s", text: "t", html: "t" })).rejects.toThrow("Resend HTTP 422");
  });
});
