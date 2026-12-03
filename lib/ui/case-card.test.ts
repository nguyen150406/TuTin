import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CaseCard } from "@/components/case-card";
import { CaseResult } from "@/lib/schema/check";

const at = "2026-12-03T13:00:00.000Z";
const base = CaseResult.parse({
  mode: "bao_ve",
  partial: false,
  task: "thanh_toan",
  verdict: "rui_ro_cao",
  risk_level: "high",
  headline: "Dấu hiệu chính: đòi đóng phí / chuyển tiền để được hoàn tiền",
  agents: ["orchestrator", "payment_scam"],
  findings: [
    { id: "pay1", agent: "payment_scam", code: "refund_fee", text: "Đòi đóng phí / chuyển tiền để được hoàn tiền", severity: "nang", evidence_ids: ["e1"], assessment: "observed_risk_signal" },
    { id: "orc1", agent: "orchestrator", code: "official_warning", text: "Nguồn chính thức có cảnh báo liên quan: Cảnh giác khi chuyển nhầm tiền", severity: "nhe", evidence_ids: ["e2"], assessment: "info" },
  ],
  evidence: [
    { id: "e1", source_type: "user_text", label: "Nội dung bạn gửi", excerpt: "chuyển 300k phí xác minh để em hoàn tiền", verification_status: "observed_not_independently_verified", retrieved_at: at },
    { id: "e2", source_type: "public_web", label: "Cảnh giác khi chuyển nhầm tiền", url: "https://example.gov.vn/a", excerpt: "Đối với người chuyển nhầm tiền: lưu trữ bằng chứng", verification_status: "official_source", retrieved_at: at },
  ],
  missing_information: [],
  actions: [],
  uses_draft_knowledge: false,
  checked_at: at,
});

const findingsOf = (html: string) => html.slice(html.indexOf("Dấu hiệu TuTin thấy"), html.indexOf("Gửi người thân xem"));

describe("CaseCard (phiếu kiểm bảo vệ)", () => {
  it("bong bóng trích dẫn dưới mỗi dấu hiệu chỉ lấy chữ trong tin nhắn / mã QR của người dùng, không lấy đoạn trang web", () => {
    const html = findingsOf(renderToStaticMarkup(createElement(CaseCard, { result: base, onNew: () => {} })));
    expect(html).toContain("chuyển 300k phí xác minh để em hoàn tiền");
    expect(html).not.toContain("Đối với người chuyển nhầm tiền");
  });
});

describe("đích nhảy của nhãn bằng chứng [n] (03/12)", () => {
  it("chừa chỗ cho dải menu dính trên điện thoại (scroll-margin)", () => {
    const h = renderToStaticMarkup(createElement(CaseCard, { result: base, onNew: () => {} }));
    expect(h).toMatch(/<li[^>]*id="bang-chung-1"[^>]*class="[^"]*scroll-mt-28[^"]*lg:scroll-mt-6|<li[^>]*class="[^"]*scroll-mt-28[^"]*lg:scroll-mt-6[^"]*"[^>]*id="bang-chung-1"/);
  });
});
