import { describe, expect, it } from "vitest";
import { runCheck } from "@/lib/agent/runner";
import { createLlm } from "@/lib/llm";
import type { CheckEvent } from "@/lib/schema/events";

// Chạy cả vòng agent với model thật (LLM_PROVIDER trong .env.local, mặc định Groq) và mạng thật.
// Tốn token + 1–3 lượt Tavily mỗi ca. Chạy: pnpm test:live scripts/live/agent.live.ts
const CASES = [
  "https://tiki.vn/tai-nghe-bluetooth-true-wireless-redmi-buds-6-play-hang-chinh-hang-p279323604.html",
  "https://www.lazada.vn/products/noi-chien-khong-dau-tefal-42-lit-ey401d15-i983004230.html",
  "https://shopee.vn/Tai-nghe-True-Wireless-Earbuds-SoundPEATS-Freedots-Bluetooth-5.0-H%C3%A0ng-ch%C3%ADnh-h%C3%A3ng-i.313873802.9156825570",
  // Gõ tên, không có link (PRD mục 6A)
  "Nồi chiên không dầu Philips HD9252",
  "viên uống hạ đường huyết chữa khỏi tiểu đường",
];

describe("agent với model thật", () => {
  for (const url of CASES) {
    it(url.startsWith("http") ? new URL(url).hostname : `tên: ${url}`, { timeout: 90_000 }, async () => {
      const events: CheckEvent[] = [];
      const out = await runCheck({ text: url }, (e) => events.push(e), { llm: createLlm() });
      for (const e of events) {
        if (e.event === "step") console.log(`  [${e.data.status}] ${e.data.label}${e.data.detail ? ` – ${e.data.detail}` : ""}`);
        else if (e.event === "plan") console.log("  plan:", e.data.steps.map((s) => s.label).join(" | "));
        else if (e.event === "error") console.log("  error:", e.data);
      }
      const r = out.result;
      console.log(
        `→ ${out.status} submitted=${out.submitted} rounds=${out.rounds} tools=${out.toolCalls} ${out.ms}ms tokens=${out.usage.input_tokens}/${out.usage.output_tokens}`,
      );
      for (const t of out.trace) console.log("  trace:", t);
      if (out.error) console.log("  lỗi đã nuốt:", out.error);
      if (r) {
        console.log(`  ${r.verdict} – ${r.headline}`);
        for (const x of r.reasons) console.log(`  • ${x.text} [${x.source_ids.join(",")}]`);
        for (const x of r.scam_signals) console.log(`  ! ${x.code} (${x.severity}): ${x.evidence}`);
        for (const c of r.cheaper) console.log(`  rẻ hơn: ${c.seller} ${c.price.vnd} ${c.url}`);
        for (const n of out.notes) console.log(`  verify: ${n.rule} – ${n.detail}`);
      }
      expect(out.status).toBe("result");
    });
  }
});
