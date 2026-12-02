import { PGlite } from "@electric-sql/pglite";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, describe, expect, it } from "vitest";
import type { Db } from "@/lib/db";
import * as schema from "@/lib/db/schema";
import { loadShopData } from "../analytics";
import { register } from "../auth";
import { upsertProduct } from "../store";
import { AGENT_DECLS, runSellerAgent } from "./agent";
import { noAi, type AiProvider, type GenRequest, type GenResult } from "./gemini";

// Agent giao việc: Gemini giả gọi lần lượt các công cụ làm việc; kiểm dữ liệu thật sự được ghi vào DB của đúng shop,
// thẻ kết quả + hoàn tác trả về đủ, và khi không có AI thì không làm gì mà báo rõ.

let db: Db;
let accountId: string;
beforeAll(async () => {
  const d = drizzle(new PGlite(), { schema });
  await migrate(d, { migrationsFolder: "./drizzle" });
  db = d as unknown as Db;
  accountId = (await register(db, { email: "agent@vi-du.vn", password: "matkhau123", shop_name: "Nhà Gốm" })).id;
}, 30_000);

const res = (over: Partial<GenResult>): GenResult => ({ text: "", functionCalls: [], modelContent: { role: "model", parts: [] }, usage: { input: 1, output: 1 }, model: "fake", ...over });
const call = (name: string, args: Record<string, unknown>) => ({ name, args });
const calls = (...c: { name: string; args: Record<string, unknown> }[]) => res({ functionCalls: c, modelContent: { role: "model", parts: c.map((x) => ({ functionCall: x })) } });

const DRAFT = {
  recognized: true,
  product_type: "Bình gốm men lam vẽ tay",
  brand: "",
  category: "Nhà cửa & Đời sống",
  sku_suggestion: "BINH-GOM-LAM",
  short_description: "Bình gốm men lam dáng cao, vẽ tay hoa sen.",
  highlights: ["Men lam vẽ tay", "Cao 30cm, cắm hoa dài"],
  description: "**Giới thiệu**\nBình gốm men lam vẽ tay hoa sen, dáng cao thanh, hợp cắm hoa dài và trang trí phòng khách.",
  attributes: [{ name: "Chiều cao", value: "30cm", source: "seller" }],
  usage_instructions: [],
  search_keywords: ["bình gốm", "men lam"],
  needs_confirmation: [],
  confidence: "high",
  channels: {
    shopee: { title: "Bình gốm men lam vẽ tay hoa sen dáng cao 30cm cắm hoa trang trí", description: "**Giới thiệu**\nBình gốm men lam vẽ tay hoa sen, dáng cao thanh, hợp cắm hoa dài, trang trí phòng khách, bàn làm việc.", hashtags: [] },
    tiktok: { title: "Bình gốm men lam vẽ tay hoa sen", description: "Cắm hoa là xinh. Bình gốm men lam vẽ tay hoa sen, cao 30cm, men bóng đẹp, hợp trang trí phòng khách.", hashtags: ["binhgom", "decor"] },
  },
};
const SCRIPT = {
  title: "Bình gốm men lam",
  palette: "xanh_tin_cay",
  scenes: [
    { kind: "mo_dau", headline: "Góc nhà xinh hơn", sub: "", seconds: 3, motion: "zoom_in" },
    { kind: "diem_noi_bat", headline: "Men lam vẽ tay", sub: "Từng nét hoa sen", seconds: 4, motion: "pan_left" },
    { kind: "gia", headline: "Chỉ 250.000đ", sub: "", seconds: 4, motion: "zoom_out" },
    { kind: "keu_goi", headline: "Đặt ngay trên Shopee", sub: "", seconds: 4, motion: "zoom_in" },
  ],
  caption: "Bình gốm men lam vẽ tay cho góc nhà thêm xinh.",
  hashtags: ["binhgom", "decor", "nhacua", "gomviet"],
};

/** Gemini giả: yêu cầu có `json` = công cụ con (soạn niêm yết / kịch bản video); yêu cầu có `tools` = vòng lặp agent theo kịch bản. */
function fake(agentTurns: ((req: GenRequest) => GenResult)[]): AiProvider & { seen: GenRequest[] } {
  const seen: GenRequest[] = [];
  let turn = 0;
  return {
    configured: true,
    model: "fake",
    seen,
    async generate(req) {
      seen.push(req);
      if (req.json) return res({ text: JSON.stringify(/kịch bản video/i.test(req.system) ? SCRIPT : DRAFT) });
      return agentTurns[Math.min(turn++, agentTurns.length - 1)](req);
    },
  };
}
const img = { kind: "image" as const, name: "binh.jpg", mimeType: "image/jpeg" as const, data: "A".repeat(400) };

describe("agent giao việc", () => {
  it("khai báo công cụ hợp lệ với Gemini: enum chỉ gồm chuỗi, tên không trùng", () => {
    const enums: unknown[] = [];
    const walk = (x: unknown) => {
      if (Array.isArray(x)) return x.forEach(walk);
      if (x && typeof x === "object") for (const [k, v] of Object.entries(x)) {
          if (k === "enum") enums.push(...(v as unknown[]));
          else walk(v);
        }
    };
    walk(AGENT_DECLS);
    expect(enums.length).toBeGreaterThan(0);
    expect(enums.every((e) => typeof e === "string")).toBe(true);
    expect(new Set(AGENT_DECLS.map((d) => d.name)).size).toBe(AGENT_DECLS.length);
  });

  it("một lệnh: soạn niêm yết từ ảnh → lưu (giá, tồn) → làm video, ghi DB đúng shop", async () => {
    const ai = fake([
      () => calls(call("soan_niem_yet", { gia_vnd: 250_000, san: ["shopee", "tiktok"] })),
      () => calls(call("luu_niem_yet", { ton_kho: 40 }), call("tao_video", { yeu_cau: "vui nhộn" })),
      () => res({ text: "**Đã xong:** đã lưu BINH-GOM-LAM và làm video." }),
    ]);
    const data = await loadShopData(db, accountId);
    const r = await runSellerAgent({ message: "Đăng sản phẩm này giá 250k tồn 40 rồi làm video", history: [], shopName: "Nhà Gốm", data, attachments: [img], db, accountId }, ai);
    expect(r.mode).toBe("ai");
    expect(r.done).toEqual(["Soạn niêm yết", "Lưu niêm yết", "Làm video"]);
    expect(r.changed).toBe(true);
    // ảnh đính kèm đi vào lời gọi soạn niêm yết, model agent chỉ nhận ghi chú
    expect(ai.seen.find((q) => q.json && !/kịch bản video/i.test(q.system))!.contents[0].parts.some((p) => p.inlineData?.data === img.data)).toBe(true);
    expect(ai.seen[0].contents.some((c) => c.parts.some((p) => /gửi kèm 1 ảnh/.test(p.text ?? "")))).toBe(true);

    const [l] = await db.select().from(schema.ban_hang_listings).where(eq(schema.ban_hang_listings.account_id, accountId));
    expect(l).toMatchObject({ sku: "BINH-GOM-LAM", price_vnd: 250_000, stock: 40 });
    expect(l.image).toBe(`data:image/jpeg;base64,${img.data}`);
    const [p] = await db.select().from(schema.ban_hang_products).where(and(eq(schema.ban_hang_products.account_id, accountId), eq(schema.ban_hang_products.sku, "BINH-GOM-LAM")));
    expect(p).toMatchObject({ name: "Bình gốm men lam vẽ tay", price_vnd: 250_000, stock: 40 });

    const types = r.cards.map((c) => c.type);
    expect(types).toEqual(["niem_yet", "thay_doi", "video"]);
    const draft = r.cards[0] as Extract<(typeof r.cards)[number], { type: "niem_yet" }>;
    expect(draft.data.saved).toEqual({ sku: "BINH-GOM-LAM" });
    const saved = r.cards[1] as Extract<(typeof r.cards)[number], { type: "thay_doi" }>;
    expect(saved.data.saved_listing).toBe("BINH-GOM-LAM");
    expect(saved.data.undo[0]).toMatchObject({ method: "DELETE", path: expect.stringMatching(/^\/niem-yet\?id=/) });
    const video = r.cards[2] as Extract<(typeof r.cards)[number], { type: "video" }>;
    expect(video.data.photos).toHaveLength(1);
    expect(video.data.script.scenes.reduce((s, x) => s + x.seconds, 0)).toBe(15);
  });

  it("cộng tồn kho khi vừa nhập hàng, trả cách hoàn tác bằng giá trị cũ", async () => {
    await upsertProduct(db, accountId, { sku: "SAC-20K", name: "Sạc dự phòng 20.000mAh", category: null, cost_vnd: 180_000, price_vnd: 320_000, stock: 3 });
    const ai = fake([() => calls(call("cap_nhat_san_pham", { thay_doi: [{ san_pham: "sạc dự phòng", them_ton_kho: 50 }, { san_pham: "khong-co-mon-nay", gia_ban_vnd: 1 }] })), () => res({ text: "Đã cộng 50 vào tồn kho." })]);
    const r = await runSellerAgent({ message: "Vừa nhập 50 cái sạc dự phòng", history: [], shopName: "Nhà Gốm", data: await loadShopData(db, accountId), db, accountId }, ai);
    const [p] = await db.select().from(schema.ban_hang_products).where(and(eq(schema.ban_hang_products.account_id, accountId), eq(schema.ban_hang_products.sku, "SAC-20K")));
    expect(p.stock).toBe(53);
    const card = r.cards[0] as Extract<(typeof r.cards)[number], { type: "thay_doi" }>;
    expect(card.data.rows[0]).toMatchObject({ before: expect.stringContaining("tồn 3"), after: expect.stringContaining("tồn 53") });
    expect(card.data.undo).toEqual([{ method: "POST", path: "/san-pham", body: { sku: "SAC-20K", name: "Sạc dự phòng 20.000mAh", category: null, cost_vnd: 180_000, price_vnd: 320_000, stock: 3 } }]);
    expect(card.data.note).toMatch(/khong-co-mon-nay/);
  });

  it("lưu khi chưa có bản nháp → báo lỗi cho model, không ghi gì", async () => {
    let errSeen = "";
    const ai = fake([
      () => calls(call("luu_niem_yet", {})),
      (req) => {
        errSeen = String((req.contents.at(-1)!.parts[0].functionResponse!.response as { result?: { error?: string } }).result?.error ?? "");
        return res({ text: "Chưa có bản nháp." });
      },
    ]);
    const r = await runSellerAgent({ message: "lưu đi", history: [], shopName: "Nhà Gốm", data: await loadShopData(db, accountId), db, accountId }, ai);
    expect(errSeen).toMatch(/Chưa có bản nháp/);
    expect(r.done).toEqual([]);
    expect(r.changed).toBe(false);
  });

  it("không có AI → không làm việc được giao, nói rõ và chỉ sang tab", async () => {
    const r = await runSellerAgent({ message: "Tăng giá 5% cho sạc dự phòng", history: [], shopName: "Nhà Gốm", data: await loadShopData(db, accountId), db, accountId }, noAi);
    expect(r.mode).toBe("tu_dong");
    expect(r.done).toEqual([]);
    expect(r.text).toMatch(/chưa làm được việc bạn giao/);
    const [p] = await db.select().from(schema.ban_hang_products).where(and(eq(schema.ban_hang_products.account_id, accountId), eq(schema.ban_hang_products.sku, "SAC-20K")));
    expect(p.price_vnd).toBe(320_000);
  });
});
