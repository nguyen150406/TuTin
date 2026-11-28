import { defineConfig } from "drizzle-kit";

// `pnpm db:generate` sinh SQL migration vào drizzle/ từ lib/db/schema.ts (không cần kết nối DB).
// Migration tự chạy khi server khởi động (instrumentation.ts).
export default defineConfig({
  dialect: "postgresql",
  schema: "./lib/db/schema.ts",
  out: "./drizzle",
});
