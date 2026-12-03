import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("Kênh người bán", () => {
  it("không in tên biến cấu hình cổng thanh toán cho người dùng", () => {
    for (const f of ["components/ban-hang/momo-panel.tsx", "app/api/ban-hang/momo/route.ts"]) expect(readFileSync(f, "utf8")).not.toMatch(/MOMO_(PARTNER|ACCESS|SECRET)/);
  });
});
