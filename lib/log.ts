// Ghi log không lộ chữ người dùng (Vercel giữ log, mọi người trong nhóm xem được).

/**
 * Chữ của một lỗi để ghi log. Drizzle bọc lỗi truy vấn thành "Failed query: … params: <mọi tham số>" – tham số là chữ
 * người dùng gõ, email, mật khẩu đã băm… → chỉ giữ mã + lời báo của Postgres (không có giá trị dòng).
 */
export function errorText(e: unknown, max = 300): string {
  if (!(e instanceof Error)) return String(e).slice(0, max);
  if (e.message.startsWith("Failed query:")) {
    const cause = e.cause instanceof Error ? (e.cause as Error & { code?: unknown }) : undefined;
    const code = typeof cause?.code === "string" ? ` ${cause.code}` : "";
    return `db${code}: ${cause?.message ?? "truy vấn thất bại"}`.slice(0, max);
  }
  return e.message.slice(0, max);
}

/** Nhật ký agent (trace) để ghi log: bỏ phần trong ngoặc kép – nơi trace chép lại nhu cầu / tên món người dùng gõ. */
export function traceForLog(trace: string[] | undefined): string[] | undefined {
  return trace?.map((line) => line.replace(/"[^"]*"/g, '"…"'));
}
