import { describe, expect, it } from "vitest";
import { AfterSalesSummary, AnyResult, CheckResult, limitViolations } from "./check";
import { CheckEvent, encodeEvent, parseEvents } from "./events";
import { SAMPLE_CHUA_DU, SAMPLE_DUNG_MUA, SAMPLE_EVENTS, SAMPLE_NEN_MUA } from "./fixtures";

describe("CheckResult", () => {
  it("dữ liệu mẫu đều đúng schema và trong giới hạn", () => {
    for (const r of [SAMPLE_NEN_MUA, SAMPLE_DUNG_MUA, SAMPLE_CHUA_DU]) {
      expect(CheckResult.parse(r)).toEqual(r);
      expect(AnyResult.parse(r).mode).toBe("tham_dinh");
      expect(limitViolations(r)).toEqual([]);
    }
  });

  it("từ chối tier 4 trong chỗ rẻ hơn và URL sai", () => {
    const bad = structuredClone(SAMPLE_NEN_MUA) as unknown as { cheaper: { tier: number; url: string }[] };
    bad.cheaper[0].tier = 4;
    expect(CheckResult.safeParse(bad).success).toBe(false);
    const bad2 = structuredClone(SAMPLE_NEN_MUA);
    bad2.sources[0].url = "khong-phai-url";
    expect(CheckResult.safeParse(bad2).success).toBe(false);
  });

  it("báo vượt giới hạn", () => {
    const r = structuredClone(SAMPLE_NEN_MUA);
    r.headline = "a".repeat(91);
    r.reasons = [...r.reasons, r.reasons[0]];
    expect(limitViolations(r)).toEqual(["headline dài quá 90 ký tự", "quá 3 lý do"]);
  });
});

describe("SSE", () => {
  it("mã hóa rồi tách lại được, kể cả khi bị cắt giữa chừng", () => {
    const text = ": ping\n\n" + SAMPLE_EVENTS.map(encodeEvent).join("");
    const cut = Math.floor(text.length / 2);
    const a = parseEvents(text.slice(0, cut));
    const b = parseEvents(a.rest + text.slice(cut));
    expect([...a.events, ...b.events]).toEqual(SAMPLE_EVENTS);
    expect(b.rest).toBe("");
  });

  it("mọi sự kiện mẫu đúng schema", () => {
    for (const e of SAMPLE_EVENTS) expect(CheckEvent.safeParse(e).success).toBe(true);
  });
});

describe("phiếu sau mua cũ (còn dữ liệu đơn Chợ Mẫu)", () => {
  it("vẫn đọc được và bỏ phần đơn / yêu cầu trả hàng của Chợ Mẫu", () => {
    const old = {
      issue: "giao_sai",
      differences: [],
      checklist: [],
      policy_notes: [],
      order: { store: "cho_mau", id: "cm12345", code: "CM12345", product: "Áo thun", shop: "Shop Mẫu", variant: [["Màu", "Đỏ"]], delivered_at: "2026-12-01", return_until: "2026-12-08" },
      return_request: { reason: "giao_sai", reason_label: "Giao sai", resolution: "doi_hang" },
      existing_return: { id: "r1", code: "TR1", status_label: "Chờ shop" },
    };
    const r = AfterSalesSummary.safeParse(old);
    expect(r.success).toBe(true);
    expect("order" in r.data!).toBe(false);
    expect("return_request" in r.data!).toBe(false);
    expect("existing_return" in r.data!).toBe(false);
  });
});
