import { FamilyError } from "./service";
import { errorText } from "@/lib/log";

// Trả lỗi chung cho các route /api/family/* – không lộ chi tiết nội bộ.
export function familyError(e: unknown, op: string): Response {
  if (e instanceof FamilyError) return Response.json({ code: e.code, message: e.message }, { status: e.status });
  console.error(JSON.stringify({ msg: `family_${op}_failed`, error: errorText(e) }));
  return Response.json({ code: "loi_he_thong", message: "Có lỗi phía TuTin, bạn thử lại nhé" }, { status: 500 });
}

export const notEnabled = () => Response.json({ code: "chua_bat", message: "Tính năng người thân nhận cảnh báo chưa bật trên máy chủ này" }, { status: 503 });
export const badInput = (message: string) => Response.json({ code: "loi_dau_vao", message }, { status: 400 });
