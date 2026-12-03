import { PaymentSummary, type AnyResult, type CaseResult } from "@/lib/schema/check";
import type { CheckEvent, PlanStep, StepStatus } from "@/lib/schema/events";
import { planChanged } from "@/lib/ui/check-state";

// Kho lượt kiểm trong bộ nhớ (SAA-26). Đủ cho một instance Render free; SAA-13 thay bằng Postgres
// (bảng checks / check_steps) với cùng giao diện CheckStore.

export type CheckStatus = "running" | "ask" | "done" | "error";

export type StepView = { id: string; plan_step_id?: string; status: StepStatus; label: string; detail?: string };

export type CheckRecord = {
  id: string;
  /** Chữ người dùng gửi lần đầu (có link). */
  input: string;
  /** Câu trả lời khi được hỏi tên sản phẩm. */
  answer?: string;
  status: CheckStatus;
  events: CheckEvent[];
  created_at: number;
  updated_at: number;
};

export type CheckView = {
  id: string;
  status: CheckStatus;
  plan?: PlanStep[];
  steps: StepView[];
  question?: { question: string; quick_replies: string[] };
  result?: AnyResult;
  error?: { code: string; message: string };
};

type Listener = (e: CheckEvent) => void;

export class CheckStore {
  private records = new Map<string, CheckRecord>();
  private listeners = new Map<string, Set<Listener>>();

  constructor(
    private readonly ttlMs = 60 * 60 * 1000,
    private readonly max = 500,
    private readonly now: () => number = Date.now,
  ) {}

  create(input: string, id: string = crypto.randomUUID()): CheckRecord {
    this.sweep();
    const t = this.now();
    const r: CheckRecord = { id, input, status: "running", events: [], created_at: t, updated_at: t };
    this.records.set(id, r);
    return r;
  }

  get(id: string): CheckRecord | undefined {
    const r = this.records.get(id);
    if (r && this.now() - r.updated_at > this.ttlMs) {
      this.records.delete(id);
      return undefined;
    }
    return r;
  }

  /** Nạp lại bản ghi lấy từ DB (sau khi khởi động lại) vào kho. */
  hydrate(r: CheckRecord): CheckRecord {
    this.sweep();
    const copy = { ...r, events: [...r.events], updated_at: this.now() };
    this.records.set(r.id, copy);
    return copy;
  }

  /** Mở lại lượt đang chờ trả lời (status "ask") để chạy tiếp với câu trả lời. Tư vấn hỏi lại được 2 lần (F6):
   * các câu trả lời nối bằng xuống dòng (ô trả lời một dòng nên không lẫn). */
  resume(id: string, answer: string): CheckRecord | undefined {
    const r = this.get(id);
    if (!r || r.status !== "ask") return undefined;
    const a = answer.replace(/\s+/g, " ").trim();
    r.answer = r.answer ? `${r.answer}\n${a}` : a;
    r.status = "running";
    r.updated_at = this.now();
    return r;
  }

  append(id: string, e: CheckEvent): void {
    const r = this.records.get(id);
    if (!r) return;
    r.events.push(e);
    r.updated_at = this.now();
    if (e.event === "ask") r.status = "ask";
    else if (e.event === "error") r.status = "error";
    else if (e.event === "done" && r.status === "running") r.status = "done";
    for (const l of this.listeners.get(id) ?? []) l(e);
  }

  subscribe(id: string, l: Listener): () => void {
    let set = this.listeners.get(id);
    if (!set) this.listeners.set(id, (set = new Set()));
    set.add(l);
    return () => {
      set.delete(l);
      if (set.size === 0) this.listeners.delete(id);
    };
  }

  view(id: string): CheckView | undefined {
    const r = this.get(id);
    return r ? toView(r) : undefined;
  }

  /** Bỏ bản ghi quá hạn; vượt số lượng thì bỏ bản cũ nhất đã xong. */
  private sweep(): void {
    const t = this.now();
    for (const [id, r] of this.records) if (t - r.updated_at > this.ttlMs) this.records.delete(id);
    if (this.records.size < this.max) return;
    const finished = [...this.records.values()].filter((r) => r.status !== "running").sort((a, b) => a.updated_at - b.updated_at);
    for (const r of finished.slice(0, this.records.size - this.max + 1)) this.records.delete(r.id);
  }
}

const LEGACY_QR_LABEL = "Mã QR bạn tải lên (giải mã trên máy bạn)";
const redactLegacyAccountTail = (text: string) => text.replace(/•••• \d{1,4}(?!\d)/g, "••••");

function redactOldQrDetails(result: CaseResult, legacyQr: boolean): CaseResult {
  const payment = result.payment && PaymentSummary.parse(result.payment);
  if (legacyQr && payment?.account_masked) payment.account_masked = redactLegacyAccountTail(payment.account_masked);
  const evidence = result.evidence.map((item) => {
    if (item.source_type === "user_qr" && item.excerpt) {
      const excerpt = item.excerpt.split(" · tên in trong mã: ", 1)[0];
      return { ...item, excerpt: item.label === LEGACY_QR_LABEL ? redactLegacyAccountTail(excerpt) : excerpt };
    }
    if (item.source_type === "user_text" && item.label === "Tên người nhận bạn được báo" && item.excerpt) {
      return { ...item, excerpt: undefined };
    }
    return item;
  });
  return { ...result, payment, evidence };
}

export function toView(r: CheckRecord): CheckView {
  const steps = new Map<string, StepView>();
  const view: CheckView = { id: r.id, status: r.status, steps: [] };
  let legacyQr = false;
  for (const e of r.events) {
    if (e.event === "plan") {
      // Kiểm một món chuyển sang tư vấn giữa chừng: bước của kế hoạch cũ không thuộc kế hoạch mới.
      if (planChanged(view.plan, e.data.steps)) steps.clear();
      view.plan = e.data.steps;
    } else if (e.event === "step") steps.set(e.data.id, { ...steps.get(e.data.id), ...e.data });
    else if (e.event === "ask") view.question = e.data;
    else if (e.event === "result") {
      if (e.data.mode === "bao_ve") {
        legacyQr = e.data.evidence.some((item) => item.source_type === "user_qr" && item.label === LEGACY_QR_LABEL);
        view.result = redactOldQrDetails(e.data, legacyQr);
      } else view.result = e.data;
    }
    else if (e.event === "error") view.error = e.data;
  }
  view.steps = [...steps.values()].map((step) => legacyQr && step.label === "Đọc mã QR" && step.detail
    ? { ...step, detail: redactLegacyAccountTail(step.detail) }
    : step);
  return view;
}

/** Không lượt nào chạy quá chừng này: runner tự dừng ~90 giây, Vercel cắt hàm sau 300 giây. */
export const STALE_RUNNING_MS = 6 * 60_000;

/**
 * View cho client hỏi lại (GET /api/check/[id]). Bản "đang chạy" lâu không cập nhật nghĩa là máy chủ chạy nó đã bị cắt /
 * khởi động lại giữa chừng → báo "lâu quá" (có nút Thử lại) thay vì để màn tiến trình quay mãi.
 */
export function pollView(r: CheckRecord, now = Date.now()): CheckView {
  const view = toView(r);
  if (view.status !== "running" || now - r.updated_at <= STALE_RUNNING_MS) return view;
  return { ...view, status: "error", error: { code: "lau_qua", message: "Lượt kiểm bị gián đoạn" } };
}

/** Một kho cho cả tiến trình (giữ qua hot reload khi chạy dev). */
const g = globalThis as unknown as { __tutinCheckStore?: CheckStore };
export const checkStore: CheckStore = (g.__tutinCheckStore ??= new CheckStore());
