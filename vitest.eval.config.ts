import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Bộ đánh giá agent (SAA-14 / SAA-47): model thật + mạng thật, tốn tiền API. Chạy qua `pnpm eval` (scripts/eval/index.mjs).
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./", import.meta.url)) } },
  test: { include: ["scripts/eval/**/*.eval.ts"], testTimeout: 60 * 60_000 },
});
