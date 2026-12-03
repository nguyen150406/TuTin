import { z } from "zod";
import { AnyResult } from "./check";

// Sự kiện SSE giữa BE và FE (docs/02 mục 8). Mỗi sự kiện: `event: <type>\ndata: <json>\n\n`.

export const PlanStep = z.object({ id: z.string().min(1), label: z.string().min(1) });
export type PlanStep = z.infer<typeof PlanStep>;

export const StepStatus = z.enum(["running", "done", "skipped", "error"]);
export type StepStatus = z.infer<typeof StepStatus>;

// khong_co_lua_chon: tư vấn không có món nào hợp nhu cầu / ngân sách (khác "không tìm thấy món này" của lượt kiểm một món).
export const ErrorCode = z.enum(["link_khong_ho_tro", "khong_tim_thay", "het_luot", "qua_tai", "loi_he_thong", "khong_co_lua_chon"]);
export type ErrorCode = z.infer<typeof ErrorCode>;

export const CheckEvent = z.discriminatedUnion("event", [
  z.object({ event: z.literal("accepted"), data: z.object({ check_id: z.string(), cached: z.boolean() }) }),
  z.object({ event: z.literal("plan"), data: z.object({ steps: z.array(PlanStep) }) }),
  z.object({
    event: z.literal("step"),
    data: z.object({
      id: z.string(),
      plan_step_id: z.string().optional(),
      status: StepStatus,
      label: z.string(), // viết cho người dùng: "Tìm giá ở nhà bán lẻ lớn"
      detail: z.string().optional(),
    }),
  }),
  z.object({
    event: z.literal("ask"),
    // kind: "ten" hỏi tên mẫu (lọc tên), "ngan_sach" / "nhu_cau" khi tư vấn hỏi lại (F6). Không có = "ten".
    data: z.object({ question: z.string(), quick_replies: z.array(z.string()), kind: z.enum(["ten", "ngan_sach", "nhu_cau"]).optional() }),
  }),
  z.object({ event: z.literal("result"), data: AnyResult }),
  z.object({ event: z.literal("error"), data: z.object({ code: ErrorCode, message: z.string() }) }),
  z.object({ event: z.literal("done"), data: z.object({}) }),
]);
export type CheckEvent = z.infer<typeof CheckEvent>;

/** Mã hóa một sự kiện thành khung SSE. */
export function encodeEvent(e: CheckEvent): string {
  return `event: ${e.event}\ndata: ${JSON.stringify(e.data)}\n\n`;
}

/**
 * Tách luồng SSE thành sự kiện (dùng ở FE với fetch + ReadableStream).
 * Trả về các sự kiện đọc được và phần chữ còn dở để ghép với lần đọc sau.
 */
export function parseEvents(buffer: string): { events: CheckEvent[]; rest: string } {
  const events: CheckEvent[] = [];
  const blocks = buffer.split("\n\n");
  const rest = blocks.pop() ?? "";
  for (const block of blocks) {
    let type = "";
    let data = "";
    for (const line of block.split("\n")) {
      if (line.startsWith(":")) continue; // chú thích, vd ": ping"
      if (line.startsWith("event:")) type = line.slice(6).trim();
      else if (line.startsWith("data:")) data += line.slice(5).trim();
    }
    if (!type) continue;
    let json: unknown = {};
    try {
      json = data ? JSON.parse(data) : {};
    } catch {
      continue; // khung hỏng: bỏ qua, không làm vỡ cả luồng
    }
    const parsed = CheckEvent.safeParse({ event: type, data: json });
    if (parsed.success) events.push(parsed.data);
  }
  return { events, rest };
}
