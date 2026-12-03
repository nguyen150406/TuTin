import type { AnyResult, Platform, Verdict } from "@/lib/schema/check";
import type { CheckEvent, ErrorCode, PlanStep, StepStatus } from "@/lib/schema/events";

// Trạng thái màn hình một lượt kiểm (SAA-39/40/41), dựng từ sự kiện SSE hoặc từ GET /api/check/[id].
// Hàm thuần, không phụ thuộc React → test được bằng Vitest.

export type StepView = { id: string; plan_step_id?: string; status: StepStatus; label: string; detail?: string };

export type Phase = "idle" | "running" | "ask" | "result" | "error";

export type UiState = {
  phase: Phase;
  checkId?: string;
  /** Chữ người dùng đã gửi (để hiện ở đầu màn tiến trình và để "Kiểm tra lại"). */
  input?: string;
  plan: PlanStep[];
  steps: StepView[];
  question?: { question: string; quick_replies: string[]; kind?: "ten" | "ngan_sach" | "nhu_cau" };
  result?: AnyResult;
  error?: { code: ErrorCode | string; message: string };
};

export const INITIAL: UiState = { phase: "idle", plan: [], steps: [] };

export type Action = { type: "start"; input: string } | { type: "event"; event: CheckEvent } | { type: "view"; view: ViewLike } | { type: "reset" } | { type: "fail"; code: string; message: string };

/** Dạng trả về của GET /api/check/[id] (lib/check/store.ts CheckView). */
export type ViewLike = {
  id: string;
  status: "running" | "ask" | "done" | "error";
  plan?: PlanStep[];
  steps: StepView[];
  question?: { question: string; quick_replies: string[]; kind?: "ten" | "ngan_sach" | "nhu_cau" };
  result?: AnyResult;
  error?: { code: string; message: string };
};

export function reduce(s: UiState, a: Action): UiState {
  switch (a.type) {
    case "reset":
      return INITIAL;
    case "start":
      return { ...INITIAL, phase: "running", input: a.input };
    case "fail":
      return { ...s, phase: "error", error: { code: a.code, message: a.message } };
    case "view":
      return fromView(a.view, s.input);
    case "event":
      return applyEvent(s, a.event);
  }
}

function applyEvent(s: UiState, e: CheckEvent): UiState {
  switch (e.event) {
    case "accepted":
      // Trả lời câu hỏi: cùng check_id, giữ các bước cũ để màn không nháy.
      return { ...s, phase: "running", checkId: e.data.check_id, question: undefined, error: undefined };
    case "plan":
      // Kế hoạch khác (kiểm một món chuyển sang tư vấn giữa chừng): bước cũ không thuộc kế hoạch mới.
      return { ...s, plan: e.data.steps, steps: planChanged(s.plan, e.data.steps) ? [] : s.steps };
    case "step": {
      const i = s.steps.findIndex((x) => x.id === e.data.id);
      const steps = i < 0 ? [...s.steps, e.data] : s.steps.map((x, j) => (j === i ? { ...x, ...e.data } : x));
      return { ...s, steps };
    }
    case "ask":
      return { ...s, phase: "ask", question: e.data };
    case "result":
      return { ...s, phase: "result", result: e.data };
    case "error":
      return { ...s, phase: "error", error: e.data };
    case "done":
      // Luồng kết thúc mà chưa có kết quả / câu hỏi / lỗi → coi là lỗi hệ thống.
      return s.phase === "running" ? { ...s, phase: "error", error: { code: "loi_he_thong", message: "Luồng kết thúc sớm" } } : s;
  }
}

/** Hai kế hoạch khác nhau (lần đầu nhận kế hoạch thì không tính là đổi). Dùng chung cho kho trên máy chủ (store.ts). */
export function planChanged(prev: PlanStep[] | undefined, next: PlanStep[]): boolean {
  if (!prev?.length) return false;
  return prev.map((p) => `${p.id}:${p.label}`).join("|") !== next.map((p) => `${p.id}:${p.label}`).join("|");
}

export function fromView(v: ViewLike, input?: string): UiState {
  const phase: Phase = v.status === "running" ? "running" : v.status === "ask" ? "ask" : v.status === "error" ? "error" : v.result ? "result" : "error";
  return {
    phase,
    checkId: v.id,
    input,
    plan: v.plan ?? [],
    steps: v.steps,
    question: v.question,
    result: v.result,
    error: v.error ?? (phase === "error" && !v.error ? { code: "loi_he_thong", message: "Không có kết quả" } : undefined),
  };
}

export type PlanItemStatus = "pending" | StepStatus;

/** Trạng thái từng bước kế hoạch, gộp từ các bước công cụ con (plan_step_id). */
export function planStatus(s: Pick<UiState, "plan" | "steps" | "phase">): { step: PlanStep; status: PlanItemStatus; children: StepView[] }[] {
  const rows = s.plan.map((p) => ({ step: p, children: s.steps.filter((x) => x.plan_step_id === p.id) }));
  return rows.map((r, i) => {
    const laterStarted = rows.slice(i + 1).some((x) => x.children.length > 0);
    let status: PlanItemStatus;
    if (r.children.length === 0) status = laterStarted || s.phase !== "running" ? "skipped" : "pending";
    else if (r.children.some((c) => c.status === "running")) status = "running";
    else if (r.children.every((c) => c.status === "error")) status = "error";
    else status = "done";
    return { ...r, status };
  });
}

/** Số trang / nguồn đã đọc xong (dòng "Đã xem N nguồn"). */
export function sourcesSeen(steps: StepView[]): number {
  return steps.filter((x) => x.status === "done" && /^Đọc (trang|thông tin)/.test(x.label)).length;
}

/** Lời nhắn lỗi theo docs/03 mục 4. */
export type ErrorText = {
  title: string;
  next: string;
  /** Hiện nút "Thử lại" (chạy lại cùng chữ đã dán). */
  retry?: boolean;
  /** Hiện 3 ví dụ Thử nhanh (món đã kiểm sẵn, xem được kể cả khi hết lượt / quá tải). */
  examples?: boolean;
  /** "Nhập link khác" xóa chữ cũ (chữ cũ chắc chắn không dùng được). */
  clearInput?: boolean;
};

// Mỗi lỗi có lời nhắn + bước tiếp theo (SAA-45, docs/03 mục 4). Câu ≤ 20 chữ, không đổ lỗi cho người dùng.
export const ERROR_TEXT: Record<string, ErrorText> = {
  link_khong_ho_tro: { title: "TuTin chưa đọc được link này.", next: "Bạn thử dán link trang sản phẩm (Shopee, Lazada, Tiki, TikTok Shop) hoặc link nhà bán lẻ.", clearInput: true },
  khong_tim_thay: { title: "Không tìm thấy món này ở đâu khác.", next: "Bạn thử tên ngắn hơn nhé.", retry: true },
  // Tư vấn "cần mua X dưới Y" không có món hợp (máy chủ gửi kèm lý do cụ thể, vd mức giá quá thấp – check-app hiện lý do đó).
  khong_co_lua_chon: { title: "TuTin chưa tìm được món hợp nhu cầu này.", next: "Bạn thử ghi rõ loại hàng hơn, hoặc nới ngân sách nhé." },
  het_luot: { title: "Bạn đã dùng hết lượt kiểm hôm nay.", next: "Món đã có người kiểm trong 24 giờ qua vẫn xem được ngay, như các ví dụ dưới đây. Món mới thì bạn quay lại vào ngày mai nhé.", examples: true },
  qua_tai: { title: "TuTin đang quá tải.", next: "Bạn thử lại sau ít phút. Trong lúc chờ, các món đã kiểm tra vẫn xem được ngay.", retry: true, examples: true },
  loi_he_thong: { title: "Có lỗi phía TuTin, không phải do bạn.", next: "Bạn thử lại nhé.", retry: true },
  // Chữ không có link và quá ngắn để tìm theo tên (vd "abc"): xin link hoặc tên đầy đủ hơn.
  khong_co_link: { title: "TuTin chưa biết bạn muốn kiểm tra món nào.", next: "Bạn dán link sản phẩm, hoặc gõ tên đủ hãng và mẫu (vd: Redmi Buds 6 Play).", clearInput: true },
  khong_tim_thay_luot: { title: "Lượt kiểm này đã hết hạn.", next: "Bấm Thử lại để TuTin kiểm tra lại từ đầu nhé.", retry: true },
  loi_dau_vao: { title: "TuTin chưa hiểu nội dung này.", next: "Bạn dán link sản phẩm vào ô bên trên nhé.", clearInput: true },
  mat_mang: { title: "Điện thoại đang mất mạng.", next: "Bạn kiểm tra Wi-Fi hoặc 4G rồi bấm Thử lại nhé.", retry: true },
  lau_qua: { title: "TuTin làm lâu hơn bình thường.", next: "Bạn bấm Thử lại nhé. Nếu món vừa kiểm xong, kết quả sẽ có ngay.", retry: true },
  // F4 gửi ảnh chụp màn hình.
  anh_khong_ro: { title: "TuTin chưa đọc ra tên sản phẩm trên ảnh.", next: "Bạn chụp rõ phần tên và giá, hoặc gõ tên sản phẩm nhé." },
  anh_chua_doc_duoc: { title: "TuTin chưa đọc được ảnh lúc này.", next: "Bạn gõ tên sản phẩm hoặc dán link nhé." },
};

/**
 * Chọn lời nhắn cho một lỗi. Link sàn không nhận ra dạng → link_khong_ho_tro; chữ không có link nào → khong_co_link.
 * Thử lại chỉ có khi còn chữ đã dán.
 */
export function errorView(code: string | undefined, input: string | undefined, image = false): ErrorText & { key: string } {
  let key = code && ERROR_TEXT[code] ? code : "loi_he_thong";
  // Lượt gửi ảnh (F4): lỗi "không tìm thấy" / "không hỗ trợ" là do ảnh, không phải do link hay tên.
  if (image && key === "khong_tim_thay") key = "anh_khong_ro";
  else if (image && key === "link_khong_ho_tro") key = "anh_chua_doc_duoc";
  else if (key === "link_khong_ho_tro" && input && !detectPlatform(input)) key = "khong_co_link";
  const t = ERROR_TEXT[key];
  return { ...t, key, retry: Boolean(t.retry && (input?.trim() || image)) };
}

const PLATFORM_HOSTS: [RegExp, Platform][] = [
  [/(^|\.)(shopee\.vn|shp\.ee|shope\.ee)$/i, "shopee"],
  [/(^|\.)tiktok\.com$/i, "tiktok"],
  [/(^|\.)lazada\.vn$/i, "lazada"],
  [/(^|\.)(tiki\.vn|ti\.ki)$/i, "tiki"],
];

export const VERDICT_LABEL: Record<Verdict, string> = { nen_mua: "Nên mua", can_nhac: "Cân nhắc", dung_mua: "Đừng mua", chua_du_du_lieu: "Chưa đủ dữ liệu" };

export const PLATFORM_LABEL: Record<Platform, string> = { shopee: "Shopee", tiktok: "TikTok Shop", lazada: "Lazada", tiki: "Tiki", khac: "Trang bán hàng" };

/** Nhận diện sàn từ chữ người dùng dán (chỉ để hiện chip, server mới là nơi đọc link thật). */
export function detectPlatform(text: string): Platform | undefined {
  const m = text.match(/https?:\/\/[^\s<>"']+/i) ?? text.match(/\b((?:[a-z0-9-]+\.)+[a-z]{2,})\/\S*/i);
  if (!m) return undefined;
  try {
    const host = new URL(m[0].startsWith("http") ? m[0] : `https://${m[0]}`).hostname;
    return PLATFORM_HOSTS.find(([re]) => re.test(host))?.[1] ?? "khac";
  } catch {
    return undefined;
  }
}

export const vnd = (n: number) => `${n.toLocaleString("de-DE")}đ`;
