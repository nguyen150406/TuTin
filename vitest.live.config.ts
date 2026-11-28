import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Thử công cụ với mạng thật và key thật trong .env.local. Không chạy trong CI.
// Chạy: pnpm test:live
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./", import.meta.url)) } },
  test: { include: ["scripts/live/**/*.live.ts"], testTimeout: 60_000 },
});
