import { describe, it } from "vitest";
import { scamRules } from "@/lib/agent/scam-rules";
import { tikiProduct, tikiSearch } from "@/lib/tools/tiki";

// Kiểm báo nhầm của luật dấu hiệu lừa đảo trên hàng thật ở Tiki (nhóm dễ bị quảng cáo quá đà).
// pnpm test:live scripts/live/scam-rules.live.ts – in ra món bị bắt để người xem xét.
const KEYWORDS = ["viên uống tiểu đường", "viên uống xương khớp", "thực phẩm chức năng gout", "đông trùng hạ thảo", "tinh dầu xoa bóp", "máy đo huyết áp"];

describe("scamRules trên Tiki thật", () => {
  it("in các món bị luật bắt", async () => {
    let total = 0;
    for (const k of KEYWORDS) {
      const items = await tikiSearch(k, {}, 8);
      for (const it of items) {
        const p = await tikiProduct(it.id).catch(() => undefined);
        if (!p) continue;
        total++;
        const hits = scamRules({
          name: p.name,
          text: p.description,
          tier: p.seller?.official ? 1 : 4,
          price: p.price_vnd,
          reviewCount: p.review_count,
          reviews: p.reviews.map((r) => r.content),
        });
        if (hits.length) console.log(`[${k}] ${p.name} (${p.seller?.name}, ${p.review_count} đánh giá)\n   ${hits.map((h) => `${h.code}: ${h.evidence}`).join("\n   ")}`);
      }
    }
    console.log(`Đã soi ${total} món`);
  }, 180_000);
});
