import { ChoMauError } from "./service";

// Trả lỗi chung cho /api/cho-mau/* – không lộ chi tiết nội bộ.
export function choMauError(e: unknown, op: string): Response {
  if (e instanceof ChoMauError) return Response.json({ code: e.code, message: e.message }, { status: e.status });
  console.error(JSON.stringify({ msg: `cho_mau_${op}_failed`, error: e instanceof Error ? e.message : String(e) }));
  return Response.json({ code: "loi_he_thong", message: "Có lỗi phía Chợ Mẫu, bạn thử lại nhé" }, { status: 500 });
}

export const badInput = (message: string) => Response.json({ code: "loi_dau_vao", message }, { status: 400 });
export const noStore = { "Cache-Control": "no-store" };
