import { expect, it } from "vitest";
import { existsSync } from "node:fs";
import { respond } from "@/lib/assistant/router";
import { AssistantRequest } from "@/lib/assistant/types";
import { llmConfigured } from "@/lib/assistant/llm";
import { PRODUCTS } from "@/lib/cho-mau/products";

// Đo trợ lý TuTin trên 42 câu thật, đủ 10 loại việc, với model thật (Groq theo .env.local).
// Ghi: bao nhiêu câu xong bằng luật (0 token), token trung bình, thời gian, giỏ có nằm trong ngân sách không.
// Chạy: pnpm test:live scripts/live/tro-ly.live.ts – tốn khoảng 15 nghìn token mỗi lượt.
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const shirt = PRODUCTS.find((p) => p.cat === "thoi-trang" && p.options.some((o) => /size|cỡ/i.test(o.name)))!;
const cooker = "278720408";
const profile = { gender: "nam", birth_year: 1998, height_cm: 172, weight_kg: 68, foot_cm: 26, fit: "vua" };
type C = { m: string; x?: Record<string, unknown>; kind: string };
const C: C[] = [
  // tìm hàng
  { kind: "tim", m: "tìm tai nghe bluetooth dưới 500k" },
  { kind: "tim", m: "nồi cơm điện" },
  { kind: "tim", m: "kem chống nắng cho da dầu" },
  { kind: "tim", m: "áo thun nam" },
  { kind: "tim", m: "giày sneaker nữ dưới 700k" },
  { kind: "tim", m: "đồ chơi cho mèo" },
  { kind: "tim", m: "máy sấy tóc rẻ nhất" },
  { kind: "tim", m: "balo đi học chống gù" },
  { kind: "tim", m: "nồi chiên không dầu" },
  { kind: "tim", m: "sạc dự phòng bán chạy" },
  // soạn giỏ
  { kind: "gio", m: "soạn giỏ đi cắm trại 2 người dưới 1,5 triệu" },
  { kind: "gio", m: "quà sinh nhật cho mẹ tầm 500k" },
  { kind: "gio", m: "mình mới nuôi bé mèo con 2 tháng, cần chuẩn bị gì, khoảng 800k" },
  { kind: "gio", m: "con mình sắp vào lớp 1 cần chuẩn bị gì, tầm 1 triệu" },
  { kind: "gio", m: "đồ cho phòng trọ mới 2 triệu" },
  { kind: "gio", m: "góc làm việc tại nhà 3 triệu" },
  { kind: "gio", m: "đi biển 3 ngày cần mua gì, 1 triệu" },
  { kind: "gio", m: "quà cho bạn gái dưới 700k" },
  { kind: "gio", m: "chuẩn bị đồ đi đám cưới bạn thân, mình là nam, tầm 2 triệu" },
  { kind: "gio", m: "nhà nhiều muỗi quá, có cách nào không, khoảng 400k" },
  { kind: "gio", m: "tôi bị đau lưng khi ngồi làm việc lâu, có gì giúp không, tầm 1 triệu" },
  { kind: "gio", m: "da mặt mình bị mụn nhiều, dưới 600k" },
  { kind: "gio", m: "bắt đầu tập gym tại nhà 1 triệu" },
  { kind: "gio", m: "chuẩn bị đồ cho em bé sắp sinh 2 triệu" },
  // cá nhân hóa
  { kind: "size", m: "mình nên lấy size nào", x: { profile, context: { page: "product", product_id: shirt.id } } },
  { kind: "size", m: "tìm áo thun", x: { profile } },
  // hỏi món
  { kind: "hoi", m: "nồi này nấu được cho mấy người ăn?", x: { context: { page: "product", product_id: cooker } } },
  { kind: "hoi", m: "lòng nồi có chống dính không", x: { context: { page: "product", product_id: cooker } } },
  { kind: "hoi", m: "so với loại khác thì sao", x: { context: { page: "product", product_id: cooker } } },
  { kind: "hoi", m: "có hẹn giờ nấu không", x: { context: { page: "product", product_id: cooker } } },
  // ngân sách
  { kind: "ngan_sach", m: "tháng này tôi tiêu bao nhiêu rồi", x: { budget: { monthly: 3_000_000, warn_pct: 80, cats: {} } } },
  { kind: "ngan_sach", m: "đặt ngân sách tháng 5 triệu" },
  // đơn / đổi trả / chuyển tiền
  { kind: "don", m: "đơn của tôi tới đâu rồi" },
  { kind: "don", m: "muốn trả hàng vì giao sai màu" },
  { kind: "tien", m: "shop nhắn zalo bảo chuyển khoản trước 500k vào số tài khoản 0123456789 thì mới giao" },
  { kind: "tien", m: "có người gọi bảo mình trúng thưởng, cần nộp phí 2 triệu để nhận quà" },
  // hành động
  { kind: "lam", m: "thêm tai nghe bluetooth rẻ nhất vào giỏ" },
  { kind: "lam", m: "mua ngay nồi cơm điện bán chạy nhất" },
  { kind: "lam", m: "mở trang ngân sách" },
  { kind: "khac", m: "chào bạn" },
  { kind: "khac", m: "bạn làm được gì" },
  { kind: "khac", m: "hôm nay trời đẹp ghê" },
];
it("bench", async () => {
  const deps = { now: new Date("2026-12-03T03:00:00Z"), orders: async () => [], allowLlm: async () => true, llmReady: llmConfigured() };
  const rows: Record<string, unknown>[] = [];
  for (const c of C) {
    await new Promise((r) => setTimeout(r, 1500));
    const t0 = Date.now();
    const r = await respond(AssistantRequest.parse({ message: c.m, buyer_key: "b".repeat(64), ...(c.x ?? {}) }), deps);
    const ms = Date.now() - t0;
    const cart = r.blocks.find((b) => b.type === "cart");
    const prods = r.blocks.find((b) => b.type === "products");
    let cartOk: boolean | undefined;
    let cartInfo = "";
    if (cart && cart.type === "cart") {
      const ids = cart.cart.items.map((i) => i.product.id);
      cartOk = (!cart.cart.budget || cart.cart.total <= cart.cart.budget) && new Set(ids).size === ids.length;
      cartInfo = `${cart.cart.items.length} món ${cart.cart.total}/${cart.cart.budget} | ` + cart.cart.items.map((i) => `${i.slot}: ${i.product.name.slice(0, 30)}`).join(" ; ") + (cart.cart.missing.length ? ` | thiếu: ${cart.cart.missing.map((m) => m.slot).join(", ")}` : "");
    }
    const txt = r.blocks.filter((b) => b.type === "text").map((b) => (b as { text: string }).text).join(" ").slice(0, 160);
    rows.push({ kind: c.kind, m: c.m, route: r.usage.route, llm: r.usage.llm_calls, tin: r.usage.tokens_in, tout: r.usage.tokens_out, ms, blocks: r.blocks.map((b) => b.type).join(","), cartOk, cartInfo, prods: prods && prods.type === "products" ? prods.items.slice(0, 3).map((i) => i.product.name.slice(0, 30)).join(" | ") : "", txt });
  }
  const n = rows.length;
  const zero = rows.filter((r) => r.llm === 0).length;
  const tokens = rows.reduce((a, r) => a + (r.tin as number) + (r.tout as number), 0);
  const carts = rows.filter((r) => r.cartOk !== undefined);
  const ruleMs = rows.filter((r) => r.llm === 0).map((r) => r.ms as number).sort((a, b) => a - b);
  const llmMs = rows.filter((r) => (r.llm as number) > 0).map((r) => r.ms as number).sort((a, b) => a - b);
  console.table(rows.map((r) => ({ loai: r.kind, cau: String(r.m).slice(0, 48), duong: r.route, model: r.llm, token: (r.tin as number) + (r.tout as number), ms: r.ms, gio: r.cartOk ?? "" })));
  console.log({ cau: n, khong_can_model: `${zero}/${n} (${Math.round((100 * zero) / n)}%)`, token_tb_moi_cau: Math.round(tokens / n), gio_trong_ngan_sach: `${carts.filter((r) => r.cartOk).length}/${carts.length}`, luat_trung_vi_ms: ruleMs[Math.floor(ruleMs.length / 2)], model_trung_vi_ms: llmMs[Math.floor(llmMs.length / 2)] });
  expect(carts.every((r) => r.cartOk)).toBe(true);
  expect(zero / n).toBeGreaterThanOrEqual(0.7);
}, 600_000);
