import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BuyerFrame } from "@/components/buyer-frame";
import type { BuyerSection } from "@/lib/ui/buyer-nav";

// Khung menu trái của người mua (03/12, phương án A).

const frame = (active: BuyerSection, extra: { family?: boolean; showTitle?: boolean } = {}) =>
  renderToStaticMarkup(createElement(BuyerFrame, { active, family: extra.family ?? false, showTitle: extra.showTitle } as ComponentProps<typeof BuyerFrame>, createElement("p", null, "Nội dung")));

const LABELS = ["Kiểm một món", "Tư vấn mua sắm", "Trước khi chuyển tiền", "Đổi trả, khiếu nại", "Hồ sơ", "Ngân sách", "Đã kiểm"];

describe("BuyerFrame", () => {
  it("menu có đủ mục, mục đang mở có aria-current, tiêu đề và mô tả của mục", () => {
    const h = frame("ho_so");
    expect(h).toContain(`aria-label="Các mục của người mua"`);
    for (const l of LABELS) expect(h).toContain(l);
    expect(h).not.toContain("Người thân");
    expect(h).toMatch(/<a[^>]*href="\/ho-so"[^>]*aria-current="page"|<a[^>]*aria-current="page"[^>]*href="\/ho-so"/);
    expect(h.match(/aria-current="page"/g)?.filter(Boolean).length).toBeGreaterThanOrEqual(1);
    expect(h).toMatch(/<h1[^>]*>Hồ sơ<\/h1>/);
    expect(h).toContain("Chỉ lưu trên máy này.");
    expect(h).toContain("Nội dung");
  });

  it("có đầu trang chung (công tắc Người mua | Người bán) và nhãn AI cho Tư vấn", () => {
    const h = frame("kiem", { family: true });
    expect(h).toContain("Người bán");
    expect(h).toContain("Người thân");
    expect(h).toMatch(/Tư vấn mua sắm[\s\S]{0,200}>AI</);
  });

  it("showTitle={false} thì không có h1 của mục", () => {
    expect(frame("kiem", { showTitle: false })).not.toMatch(/<h1[^>]*>Kiểm một món<\/h1>/);
  });
});
