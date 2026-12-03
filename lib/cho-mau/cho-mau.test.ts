import { describe, expect, it } from "vitest";
import { routeByRules, runCase, type CaseRequest } from "@/lib/agents/orchestrator";
import type { AgentServices, CaseHints } from "@/lib/agents/types";
import { LlmError, type LlmClient } from "@/lib/llm";
import type { CaseResult } from "@/lib/schema/check";
import type { CheckEvent } from "@/lib/schema/events";
import { attrKind, canonValue, sameValue } from "@/lib/agents/after-sales";
import { listSampleOrders, SAMPLE_ORDERS, sampleOrderAt } from "./catalog";
import { CATEGORIES, PRODUCTS, productById } from "./products";
import { ACCEPT_AFTER_MS, cancelReturn, ChoMauError, createOrder, createReturn, getOrderView, listOrderViews, memoryChoMauStore, REVIEW_AFTER_MS, type ChoMauDeps } from "./service";

const KEY = "a".repeat(64);
const OTHER = "b".repeat(64);
const T0 = new Date("2026-12-03T03:00:00Z"); // 10:00 giờ Việt Nam

function deps(now = T0): ChoMauDeps & { at: (d: Date) => void } {
  let t = now;
  return { store: memoryChoMauStore(), secret: "test-secret-1234567890", now: () => t, at: (d: Date) => (t = d) };
}

const base = { buyer_key: KEY, order_id: "cm24051", reason: "giao_sai" as const, resolution: "doi_hang" as const, description: "Đặt áo đen size L nhưng nhận áo trắng size M", evidence: [] };

const sample = (id: string) => sampleOrderAt(SAMPLE_ORDERS.find((s) => s.id === id)!, T0);

describe("Chợ Mẫu – hàng và đơn mẫu", () => {
  it("chữ trong dữ liệu ở dạng NFC (dấu dựng sẵn) để luật đọc đúng “nữ”, “bé”", () => {
    for (const p of PRODUCTS) expect(p.name).toBe(p.name.normalize("NFC"));
  });
  it("dữ liệu hàng hợp lệ: đủ danh mục, có ảnh, phân loại không rỗng; đơn mẫu trỏ đúng hàng và phân loại có thật", () => {
    expect(PRODUCTS.length).toBeGreaterThan(200);
    for (const c of CATEGORIES) expect(PRODUCTS.some((p) => p.cat === c.key)).toBe(true);
    expect(new Set(PRODUCTS.map((p) => p.id)).size).toBe(PRODUCTS.length);
    for (const p of PRODUCTS) {
      expect(p.img).toMatch(/^ts\//);
      expect(p.price).toBeGreaterThan(0);
      for (const o of p.options) expect(o.values.length).toBeGreaterThan(0);
    }
    for (const s of SAMPLE_ORDERS) {
      const p = productById(s.product_id)!;
      expect(p, s.id).toBeDefined();
      for (const [k, v] of s.variant) expect(p.options.find((o) => o.name === k)?.values.some((x) => x.label === v), `${s.id} ${k}=${v}`).toBe(true);
    }
  });

  it("ngày giao tính lùi từ hôm nay; đơn cũ quá hạn trả hàng", () => {
    const o = sample("cm24051");
    expect(o.delivered_at).toBe("2026-12-01");
    expect(o.return_until).toBe("2026-12-16");
    expect(o.returnable).toBe(true);
    expect(o.image).toMatch(/^ts\//);
    expect(sample("cm23912").returnable).toBe(false);
    expect(listSampleOrders(T0)).toHaveLength(4);
  });
});

describe("Chợ Mẫu – đặt hàng (mô phỏng)", () => {
  const withOpts = PRODUCTS.find((p) => p.options.length === 2)!;
  const opts = Object.fromEntries(withOpts.options.map((o) => [o.name, o.values[0].label]));

  it("bắt chọn đủ phân loại và đúng giá trị có thật", async () => {
    const d = deps();
    await expect(createOrder({ buyer_key: KEY, product_id: withOpts.id, options: {} }, d)).rejects.toMatchObject({ code: "khong_hop_le" });
    await expect(createOrder({ buyer_key: KEY, product_id: withOpts.id, options: { ...opts, [withOpts.options[0].name]: "Không có" } }, d)).rejects.toMatchObject({ code: "khong_hop_le" });
    await expect(createOrder({ buyer_key: KEY, product_id: "1", options: {} }, d)).rejects.toMatchObject({ code: "khong_thay" });
  });

  it("đặt xong: chờ xác nhận, hủy được; sau ít phút giao xong, còn hạn trả, chỉ máy đó thấy, trả hàng được", async () => {
    const d = deps();
    const placed = await createOrder({ buyer_key: KEY, product_id: withOpts.id, options: opts }, d);
    expect(placed.id).toMatch(/^cm\d{6}$/);
    expect(placed.status).toBe("cho_xac_nhan");
    expect(placed.can_cancel).toBe(true);
    expect(placed.returnable).toBe(false);
    d.at(new Date(T0.getTime() + 2 * 60_000));
    const o = (await getOrderView(KEY, placed.id, d))!;
    expect(o.status).toBe("da_giao");
    expect(o.can_cancel).toBe(false);
    expect(o.delivered_at).toBe("2026-12-03");
    expect(o.returnable).toBe(true);
    expect(o.variant).toEqual(withOpts.options.map((x) => [x.name, x.values[0].label]));
    expect((await listOrderViews(KEY, d))[0].id).toBe(o.id);
    expect((await listOrderViews(OTHER, d)).some((x) => x.id === o.id)).toBe(false);
    const r = await createReturn({ ...base, order_id: o.id }, d);
    expect((await getOrderView(KEY, o.id, d))?.return?.code).toBe(r.code);
    await expect(createReturn({ ...base, buyer_key: OTHER, order_id: o.id }, d)).rejects.toMatchObject({ code: "khong_thay" });
  });
});

describe("So phân loại có tên tùy sàn", () => {
  it("nhận ra màu / size dù tên và giá trị viết khác nhau", () => {
    expect(attrKind("Màu sắc")).toBe("mau");
    expect(attrKind("Chọn Size")).toBe("size");
    expect(attrKind("Kích cỡ")).toBe("size");
    expect(canonValue("size", "Size L (60-70kg)")).toBe("l");
    expect(canonValue("size", "2XL")).toBe("2xl");
    expect(sameValue("mau", "MÀU ĐEN", "đen")).toBe(true);
    expect(sameValue("size", "Size L (60-70kg)", "L")).toBe(true);
    expect(sameValue("size", "Size L (60-70kg)", "M")).toBe(false);
  });
});

describe("Chợ Mẫu – yêu cầu trả hàng", () => {
  it("tạo → trạng thái tự đổi theo thời gian (đã gửi → shop xem → đồng ý)", async () => {
    const d = deps();
    const r = await createReturn(base, d);
    expect(r.code).toMatch(/^TH-\d{6}$/);
    expect(r.status).toBe("da_gui");
    d.at(new Date(T0.getTime() + REVIEW_AFTER_MS));
    expect((await getOrderView(KEY, "cm24051", d))?.return?.status).toBe("dang_xem");
    d.at(new Date(T0.getTime() + ACCEPT_AFTER_MS));
    const v = (await getOrderView(KEY, "cm24051", d))!.return!;
    expect(v.status).toBe("dong_y");
    expect(v.status_label).toContain("đổi hàng");
  });

  it("mỗi máy một bộ đơn riêng; không tạo trùng khi đang xử lý", async () => {
    const d = deps();
    await createReturn(base, d);
    await expect(createReturn(base, d)).rejects.toMatchObject({ code: "da_co_yeu_cau" });
    expect((await listOrderViews(OTHER, d)).every((o) => !o.return)).toBe(true);
  });

  it("đơn quá hạn / không có → từ chối", async () => {
    const d = deps();
    await expect(createReturn({ ...base, order_id: "cm23912" }, d)).rejects.toBeInstanceOf(ChoMauError);
    await expect(createReturn({ ...base, order_id: "cm00000" }, d)).rejects.toMatchObject({ code: "khong_thay" });
  });

  it("hủy được trước khi shop đồng ý, rồi gửi lại được; sau khi đồng ý thì không hủy", async () => {
    const d = deps();
    const r = await createReturn(base, d);
    expect((await cancelReturn(KEY, r.id, d)).status).toBe("da_huy");
    const again = await createReturn(base, d);
    d.at(new Date(T0.getTime() + ACCEPT_AFTER_MS));
    await expect(cancelReturn(KEY, again.id, d)).rejects.toMatchObject({ code: "khong_hop_le" });
    await expect(cancelReturn(OTHER, again.id, d)).rejects.toMatchObject({ code: "khong_thay" });
  });
});

// ---- After-Sales Agent đọc đơn qua API của sàn ----

const noLlm: LlmClient = {
  provider: "groq",
  model: "fake",
  parallelTools: false,
  chat: async () => {
    throw new LlmError("thiếu key", "thieu_key");
  },
};

async function runWithOrder(raw: string, d: ChoMauDeps, hints: CaseHints = {}) {
  const h: CaseHints = { task: "sau_mua", family_owner: KEY, cho_mau_order: "cm24051", ...hints };
  const route = routeByRules(raw, h, 0);
  if (route.kind !== "case") throw new Error(route.kind);
  const services: AgentServices = {
    lookup: { enabled: false },
    scamProvider: { enabled: false },
    urlReputation: { provider: "disabled" },
    fingerprintSecret: "x".repeat(20),
    searchCredits: 0,
    searchRounds: 0,
    choMauOrder: (key, id) => getOrderView(key, id, d),
  };
  const events: CheckEvent[] = [];
  const req: CaseRequest = { raw, qrs: [], hints: h, route };
  await runCase(req, (e) => events.push(e), { llm: noLlm, services, now: () => d.now!().getTime() });
  return events.find((e) => e.event === "result")?.data as CaseResult;
}

describe("After-Sales + Chợ Mẫu", () => {
  it("lấy 'đã đặt' và hạn từ đơn; người mua chỉ cần kể nhận gì → soạn sẵn yêu cầu trả hàng", async () => {
    const r = await runWithOrder("Nhận được áo màu trắng, size M, có quay video mở hộp", deps());
    const as = r.after_sales!;
    expect(as.order?.code).toBe("CM24051");
    const [[colorAttr, color], [sizeAttr, size]] = sample("cm24051").variant;
    expect(as.differences.map((x) => [x.attribute, x.ordered, x.received])).toEqual([
      [colorAttr, color, "Trắng"],
      [sizeAttr, size, "M"],
    ]);
    // Bằng chứng "đã đặt" là đơn của sàn (API), "đã nhận" là lời người mua.
    const ev = r.evidence.find((e) => e.id === as.differences[0].evidence_ids[0]);
    expect(ev?.source_type).toBe("api");
    expect(as.deadline?.date).toBe("2026-12-16");
    expect(as.return_request).toMatchObject({ reason: "giao_sai", resolution: "doi_hang" });
    expect(as.return_request?.evidence).toContain("Video quay lúc mở hộp");
    expect(r.verdict).toBe("co_co_so");
    expect(r.actions.some((a) => a.type === "verify_official")).toBe(false);
  });

  it("đơn đã có yêu cầu đang xử lý → báo trạng thái, không soạn trùng", async () => {
    const d = deps();
    await createReturn(base, d);
    const r = await runWithOrder("Nhận áo trắng size M", d);
    expect(r.after_sales?.existing_return?.code).toMatch(/^TH-/);
    expect(r.after_sales?.return_request).toBeUndefined();
    expect(r.findings.some((f) => f.code === "return_exists")).toBe(true);
  });

  it("đơn quá hạn → không soạn yêu cầu, nói rõ đã quá hạn", async () => {
    const r = await runWithOrder("Túi nhận được màu đen, bị rách quai", deps(), { cho_mau_order: "cm23912" });
    expect(r.after_sales?.return_request).toBeUndefined();
    expect(r.findings.find((f) => f.code === "deadline_passed")?.text).toContain("quá hạn");
  });

  it("khóa thiết bị khác không đọc được đơn của máy này (không có yêu cầu của người khác)", async () => {
    const d = deps();
    await createReturn(base, d);
    const r = await runWithOrder("Nhận áo trắng size M", d, { family_owner: OTHER });
    expect(r.after_sales?.existing_return).toBeUndefined();
    expect(r.after_sales?.return_request).toBeDefined();
  });
});

describe("Nhãn danh mục dùng ở trình duyệt", () => {
  it("CAT_NAMES khớp đúng danh mục trong dữ liệu hàng", async () => {
    const { CAT_NAMES } = await import("./labels");
    expect(CAT_NAMES).toEqual(Object.fromEntries(CATEGORIES.map((c) => [c.key, c.name])));
  });
});
