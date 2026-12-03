import { z } from "zod";
import { BudgetSchema, type BudgetState } from "@/lib/personal/budget";
import { ProfileSchema } from "@/lib/personal/profile";
import type { SizeAdvice } from "@/lib/personal/size";

// Kiểu dữ liệu trợ lý TuTin trong sàn: yêu cầu từ trình duyệt và các "khối" trả lời để giao diện vẽ.

export const PageKind = z.enum(["home", "product", "cart", "checkout", "orders", "order", "shop", "budget", "profile", "favorites", "other"]);

const Line = z.object({
  product_id: z.string().regex(/^\d{1,12}$/),
  options: z.record(z.string().max(60), z.string().max(80)).default({}),
  quantity: z.number().int().min(1).max(10).default(1),
  selected: z.boolean().optional(),
});

/** Trạng thái hội thoại gọn gửi lại mỗi lượt (thay cho lưu phiên ở server). */
export const Memory = z.object({
  intent: z.string().max(30).optional(),
  /** Câu tìm / nhu cầu gần nhất và ràng buộc giá – để "rẻ hơn", "loại khác" hiểu được. */
  query: z.string().max(200).optional(),
  min: z.number().int().optional(),
  max: z.number().int().optional(),
  cat: z.string().max(40).optional(),
  gender: z.enum(["nam", "nu"]).optional(),
  /** Phần câu tìm không nằm trong `query` nhưng phải giữ cho lượt sau: người nhận, size ("cho mẹ", "cho bé 2 tuổi size 37"). */
  ctx: z.string().max(60).optional(),
  /** Món vừa đưa ra (để "món thứ 2", "so sánh 2 món đầu"). */
  shown: z.array(z.string().max(14)).max(12).optional(),
  /** Giỏ soạn: tên vị trí của từng món trong `shown` (để "đổi món 2", "bỏ món 3"). */
  slots: z.array(z.string().max(60)).max(12).optional(),
  /** Kế hoạch giỏ gần nhất (đổi ngân sách không cần gọi model lại). */
  plan: z.unknown().optional(),
  budget: z.number().int().optional(),
  /** Món người dùng đã bảo đổi đi trong giỏ soạn (không đưa lại khi soạn lại). */
  skip: z.array(z.string().max(14)).max(20).optional(),
  /** Đơn đang nói tới. */
  order_id: z.string().max(10).optional(),
  /** Các dòng hàng vừa đề xuất (giỏ soạn / món gợi ý) – để "đặt luôn", "thêm hết vào giỏ". */
  lines: z.array(z.object({ product_id: z.string().max(14), options: z.record(z.string().max(60), z.string().max(80)), quantity: z.number().int().min(1).max(10) })).max(10).optional(),
});
export type Memory = z.infer<typeof Memory>;

export const AssistantRequest = z.object({
  buyer_key: z.string().regex(/^[a-f0-9]{32,64}$/i).optional(),
  message: z.string().trim().min(1).max(2000),
  history: z
    .array(z.object({ role: z.enum(["user", "assistant"]), text: z.string().max(1200) }))
    .max(8)
    .default([]),
  context: z
    .object({
      page: PageKind.default("other"),
      product_id: z.string().max(14).optional(),
      order_id: z.string().max(10).optional(),
      query: z.string().max(120).optional(),
      cat: z.string().max(40).optional(),
    })
    .default({ page: "other" }),
  cart: z.array(Line).max(40).default([]),
  profile: ProfileSchema.optional(),
  budget: BudgetSchema.optional(),
  memory: Memory.optional(),
});
export type AssistantRequest = z.infer<typeof AssistantRequest>;

/** Món gọn để vẽ thẻ trong khung chat. */
export type Mini = {
  id: string;
  name: string;
  img: string;
  price: number;
  list_price?: number;
  rating?: number;
  reviews: number;
  sold: number;
  cat: string;
  shop: string;
};

export type Pick = {
  product: Mini;
  /** Lý do ngắn: "4,8★ · bán 2,1k · hợp size của bạn". */
  why?: string;
  /** Phân loại TuTin chọn sẵn (size theo số đo, màu theo yêu cầu). */
  options: Record<string, string>;
  /** Phân loại chưa chọn được (người dùng chọn trong giỏ). */
  missing: string[];
  quantity: number;
};

export type CartItem = Pick & { slot: string; alternatives: Pick[] };

export type ComposedCart = {
  need: string;
  budget?: number;
  /** Ngân sách lấy từ đâu: người dùng nói / ngân sách tháng còn lại. */
  budget_source?: "message" | "monthly" | "none";
  items: CartItem[];
  total: number;
  missing: { slot: string; reason: string }[];
  recipient?: string;
  notes: string[];
};

export type OrderLite = {
  id: string;
  code: string;
  product: string;
  img?: string;
  total: number;
  status: string;
  status_label: string;
  can_cancel: boolean;
  returnable: boolean;
  return_label?: string;
  delivered_at: string;
  return_until: string;
};

export type ClientAction =
  | { kind: "add_to_cart"; lines: { product_id: string; options: Record<string, string>; quantity: number }[] }
  | { kind: "favorite"; product_id: string }
  | { kind: "go"; href: string }
  | { kind: "ask"; text: string }
  | { kind: "cancel_order"; order_id: string; reason: string }
  | { kind: "confirm_received"; order_id: string }
  | { kind: "cancel_return"; return_id: string }
  | { kind: "set_budget"; monthly: number }
  | { kind: "set_warn"; pct: number }
  | { kind: "set_cat_budget"; cat: string; limit: number }
  | { kind: "clear_budget"; cat?: string }
  | { kind: "save_profile"; patch: Record<string, unknown> }
  | { kind: "use_voucher"; code: string }
  /** Sửa giỏ thật: bỏ các món (theo mã món) và thêm món thay thế. `done` là câu báo sau khi làm. */
  | { kind: "edit_cart"; remove: string[]; add: { product_id: string; options: Record<string, string>; quantity: number }[]; done: string };

export type CheckoutLine = { product: Mini; options: Record<string, string>; quantity: number; option_values: Record<string, string[]> };

export type CheckHints = { task?: "thanh_toan" | "sau_mua"; cho_mau_order?: string; order_paid?: boolean };

export type Block =
  | { type: "text"; text: string }
  | { type: "products"; title?: string; items: Pick[]; more?: string }
  | { type: "cart"; cart: ComposedCart }
  | { type: "size"; product: Mini; option: string; advice: SizeAdvice; values: string[] }
  | { type: "profile_form"; product_id?: string; resend: string }
  | { type: "orders"; title?: string; orders: OrderLite[]; pick?: string }
  | { type: "check"; input: string; hints?: CheckHints; label: string }
  | { type: "budget"; state: BudgetState; tips: string[]; cats: { key: string; name: string; spent: number }[] }
  | { type: "compare"; items: Mini[]; rows: { label: string; values: string[]; best?: number }[]; verdict: string }
  | { type: "actions"; items: { label: string; action: ClientAction; tone?: "primary" | "danger" | "quiet" }[] }
  | { type: "suggest"; items: string[] }
  /** Phiếu đặt hàng TuTin soạn sẵn: người dùng xem lại, bấm một lần để đặt. */
  | {
      type: "checkout";
      title: string;
      lines: CheckoutLine[];
      shipping_method: "tieu_chuan" | "hoa_toc";
      payment_method: "vi_mo_phong" | "cod";
      voucher?: string;
      from_cart?: boolean;
      budget_note?: string;
    }
  /** Việc TuTin tự làm ngay (thêm giỏ, yêu thích, mở trang) – chỉ việc đảo ngược được. */
  | { type: "do"; action: ClientAction; done: string };

export type Usage = {
  /** Đường xử lý: "luat:tim_hang", "model:soan_gio", "cache:hoi_dap"… */
  route: string;
  llm_calls: number;
  tokens_in: number;
  tokens_out: number;
  ms: number;
  model?: string;
  cached?: boolean;
};

export type AssistantResponse = { blocks: Block[]; usage: Usage; memory?: Memory };
