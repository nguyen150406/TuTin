// Chạy một lần khi server khởi động, trước khi nhận request (Next.js instrumentation).
// Có DATABASE_URL → áp migration trong drizzle/ (SAA-13). Render free không có preDeploy nên làm ở đây;
// migration của Drizzle chạy lại an toàn (bỏ qua bản đã áp).
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || !process.env.DATABASE_URL) return;
  const { migrateOnStartup } = await import("./lib/db/migrate");
  await migrateOnStartup();
}
