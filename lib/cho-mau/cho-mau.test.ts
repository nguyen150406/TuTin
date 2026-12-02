import { describe, expect, it } from "vitest";
import { routeByRules, runCase, type CaseRequest } from "@/lib/agents/orchestrator";
import type { AgentServices, CaseHints } from "@/lib/agents/types";
import { LlmError, type LlmClient } from "@/lib/llm";
import type { CaseResult } from "@/lib/schema/check";
import type { CheckEvent } from "@/lib/schema/events";
import { findOrder, listOrders } from "./catalog";
import { ACCEPT_AFTER_MS, cancelReturn, ChoMauError, createReturn, getOrderView, listOrderViews, memoryChoMauStore, REVIEW_AFTER_MS, type ChoMauDeps } from "./service";

const KEY = "a".repeat(64);
const OTHER = "b".repeat(64);
const T0 = new Date("2026-12-03T03:00:00Z"); // 10:00 giờ Việt Nam

function deps(now = T0): ChoMauDeps & { at: (d: Date) => void } {
  let t = now;
  return { store: memoryChoMauStore(), secret: "test-secret-1234567890", now: () => t, at: (d: Date) => (t = d) };
}

const base = { buyer_key: KEY, order_id: "cm24051", reason: "giao_sai" as const, resolution: "doi_hang" as const, description: "Đặt áo đen size L nhưng nhận áo trắng size M", evidence: [] };

describe("Chợ Mẫu – đơn mẫu", () => {
  it("ngày giao tính lùi từ hôm nay; đơn cũ quá hạn trả hàng", () => {
    const o = findOrder("cm24051", T0)!;
    expect(o.delivered_at).toBe("2026-12-01");
    expect(o.return_until).toBe("2026-12-16");
    expect(o.returnable).toBe(true);
    expect(findOrder("cm23912", T0)!.returnable).toBe(false);
    expect(listOrders(T0)).toHaveLength(4);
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
    expect(as.differences.map((x) => [x.attribute, x.ordered, x.received])).toEqual([
      ["Màu", "Đen", "Trắng"],
      ["Size", "L", "M"],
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
