import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { GROUPS, SellerCenter } from "@/components/ban-hang/center";

const account = { id: "6b0c3c1e-0000-4000-8000-000000000001", email: "dung-thu@mau.tutin", shop_name: "Minh Châu Home (shop mẫu)", is_demo: true };

describe("Kênh người bán: 5 nhóm thay cho 10 tab", () => {
  it("gom đủ 10 mục vào Hôm nay · Bán hàng · Tiền · Kho · Trợ lý", () => {
    expect(GROUPS.map((g) => g.label)).toEqual(["Hôm nay", "Bán hàng", "Tiền", "Kho", "Trợ lý"]);
    expect(GROUPS.flatMap((g) => g.items.map((i) => i.key)).sort()).toEqual(["ai", "import", "inventory", "listing", "momo", "overview", "products", "profit", "reconcile", "video"]);
  });

  it("mở ra là Hôm nay, có thanh điều hướng (trái + dưới), không còn thẻ tên shop to với nhãn chữ hoa", () => {
    const out = renderToStaticMarkup(createElement(SellerCenter, { account }));
    expect(out).toMatch(/<h1[^>]*>Hôm nay<\/h1>/);
    expect(out.match(/aria-label="Các mục quản lý"/g)).toHaveLength(2);
    expect(out).toMatch(/aria-current="page"[^>]*>.*?Hôm nay/);
    expect(out).not.toContain("Kênh người bán · nhiều sàn");
  });

  it("không in tên biến cấu hình cổng thanh toán cho người dùng", () => {
    for (const f of ["components/ban-hang/momo-panel.tsx", "app/api/ban-hang/momo/route.ts"]) expect(readFileSync(f, "utf8")).not.toMatch(/MOMO_(PARTNER|ACCESS|SECRET)/);
  });
});
