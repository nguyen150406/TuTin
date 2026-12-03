import { describe, expect, it } from "vitest";
import { SAMPLE_EVENTS, SAMPLE_NEN_MUA } from "@/lib/schema/fixtures";
import { ErrorCode, type CheckEvent } from "@/lib/schema/events";
import { detectPlatform, ERROR_TEXT, errorView, fromView, INITIAL, planStatus, reduce, sourcesSeen, type UiState } from "./check-state";

const PLAN = [
  { id: "p1", label: "Đọc thông tin sản phẩm" },
  { id: "p2", label: "Tìm giá ở nhà bán lẻ lớn" },
  { id: "p3", label: "Phân tích và kết luận" },
];

const feed = (events: CheckEvent[], s: UiState = reduce(INITIAL, { type: "start", input: "https://tiki.vn/x" })) =>
  events.reduce((acc, event) => reduce(acc, { type: "event", event }), s);

describe("reduce", () => {
  it("luồng mẫu → kết quả", () => {
    const s = feed(SAMPLE_EVENTS);
    expect(s.phase).toBe("result");
    expect(s.result?.mode).toBe("tham_dinh");
    expect(s.checkId).toBeTruthy();
  });

  it("gộp running → done theo id bước, giữ thứ tự xuất hiện", () => {
    const s = feed([
      { event: "step", data: { id: "t1", status: "running", label: "A" } },
      { event: "step", data: { id: "t2", status: "running", label: "B" } },
      { event: "step", data: { id: "t1", status: "done", label: "A", detail: "xong" } },
    ]);
    expect(s.steps.map((x) => [x.id, x.status])).toEqual([
      ["t1", "done"],
      ["t2", "running"],
    ]);
  });

  it("kiểm một món chuyển sang tư vấn giữa chừng (kế hoạch mới) → bỏ bước của kế hoạch cũ, vòng tiến độ không nhảy 100% khi tư vấn mới bắt đầu", () => {
    const ADVICE = [
      { id: "p1", label: "Hiểu nhu cầu" },
      { id: "p2", label: "Tìm các lựa chọn" },
      { id: "p3", label: "Thẩm định từng món" },
    ];
    const s = feed([
      { event: "accepted", data: { check_id: "c1", cached: false } },
      { event: "step", data: { id: "t1", plan_step_id: "p1", status: "done", label: "Đọc link sản phẩm", detail: "Tìm theo tên bạn gõ" } },
      { event: "plan", data: { steps: PLAN } },
      { event: "step", data: { id: "t2", plan_step_id: "p2", status: "done", label: "Tìm giá ở nhà bán lẻ lớn", detail: "Chưa thấy nhà bán lẻ lớn bán món này" } },
      { event: "step", data: { id: "t3", plan_step_id: "p3", status: "done", label: "Phân tích và kết luận" } },
      { event: "plan", data: { steps: ADVICE } },
      { event: "step", data: { id: "at1", plan_step_id: "p1", status: "running", label: "Đọc nhu cầu của bạn" } },
    ]);
    expect(s.steps.map((x) => x.id)).toEqual(["at1"]);
    expect(planStatus(s).map((r) => r.status)).toEqual(["running", "pending", "pending"]);
    // Cùng kế hoạch phát lại (trả lời câu hỏi rồi chạy tiếp) → giữ bước cũ, kể cả bước trước sự kiện plan.
    const again = feed([{ event: "plan", data: { steps: ADVICE } }], s);
    expect(again.steps.map((x) => x.id)).toEqual(["at1"]);
    const first = feed([
      { event: "step", data: { id: "t1", plan_step_id: "p1", status: "done", label: "Đọc link sản phẩm" } },
      { event: "plan", data: { steps: PLAN } },
    ]);
    expect(first.steps.map((x) => x.id)).toEqual(["t1"]);
  });

  it("hỏi lại → trả lời: accepted cùng id đưa về running, giữ bước cũ", () => {
    let s = feed([
      { event: "accepted", data: { check_id: "c1", cached: false } },
      { event: "step", data: { id: "t1", status: "done", label: "Đọc link sản phẩm" } },
      { event: "ask", data: { question: "Tên?", quick_replies: [] } },
      { event: "done", data: {} },
    ]);
    expect(s.phase).toBe("ask");
    s = feed([{ event: "accepted", data: { check_id: "c1", cached: false } }], s);
    expect(s.phase).toBe("running");
    expect(s.question).toBeUndefined();
    expect(s.steps).toHaveLength(1);
  });

  it("luồng kết thúc mà không có kết quả → lỗi hệ thống", () => {
    const s = feed([{ event: "accepted", data: { check_id: "c1", cached: false } }, { event: "done", data: {} }]);
    expect(s.phase).toBe("error");
    expect(s.error?.code).toBe("loi_he_thong");
  });

  it("fromView (GET khi mất kết nối)", () => {
    expect(fromView({ id: "c1", status: "running", steps: [] }).phase).toBe("running");
    expect(fromView({ id: "c1", status: "done", steps: [], result: SAMPLE_NEN_MUA }).phase).toBe("result");
    expect(fromView({ id: "c1", status: "done", steps: [] }).phase).toBe("error");
    expect(fromView({ id: "c1", status: "ask", steps: [], question: { question: "?", quick_replies: [] } }).phase).toBe("ask");
  });
});

describe("planStatus", () => {
  it("bước có con đang chạy → running; chưa tới → pending; bị nhảy qua → skipped", () => {
    const rows = planStatus({
      phase: "running",
      plan: PLAN,
      steps: [
        { id: "t1", plan_step_id: "p1", status: "done", label: "Đọc link" },
        { id: "t3", plan_step_id: "p3", status: "running", label: "Phân tích" },
      ],
    });
    expect(rows.map((r) => r.status)).toEqual(["done", "skipped", "running"]);
    const early = planStatus({ phase: "running", plan: PLAN, steps: [{ id: "t1", plan_step_id: "p1", status: "running", label: "Đọc link" }] });
    expect(early.map((r) => r.status)).toEqual(["running", "pending", "pending"]);
  });

  it("mọi con lỗi → error; có con xong → done", () => {
    const rows = planStatus({
      phase: "result",
      plan: PLAN.slice(0, 2),
      steps: [
        { id: "a", plan_step_id: "p1", status: "error", label: "x" },
        { id: "b", plan_step_id: "p2", status: "error", label: "y" },
        { id: "c", plan_step_id: "p2", status: "done", label: "z" },
      ],
    });
    expect(rows.map((r) => r.status)).toEqual(["error", "done"]);
  });

  it("đếm nguồn đã đọc", () => {
    expect(
      sourcesSeen([
        { id: "1", status: "done", label: "Đọc thông tin trên Tiki" },
        { id: "2", status: "done", label: "Đọc trang FPT Shop" },
        { id: "3", status: "running", label: "Đọc trang CellphoneS" },
        { id: "4", status: "done", label: "Tìm giá ở nhà bán lẻ lớn" },
      ]),
    ).toBe(2);
  });
});

describe("detectPlatform", () => {
  it("nhận sàn từ chữ dán, kể cả link rút gọn và không có https", () => {
    expect(detectPlatform("Xem cái này https://s.shopee.vn/abc nè")).toBe("shopee");
    expect(detectPlatform("https://vt.tiktok.com/ZS123/")).toBe("tiktok");
    expect(detectPlatform("tiki.vn/abc-p123.html")).toBe("tiki");
    expect(detectPlatform("https://www.lazada.vn/products/x-i1.html")).toBe("lazada");
    expect(detectPlatform("https://fptshop.com.vn/x")).toBe("khac");
    expect(detectPlatform("nồi chiên không dầu")).toBeUndefined();
  });
});

describe("errorView (SAA-45)", () => {
  it("mọi mã lỗi server có lời nhắn + bước tiếp theo, câu ngắn", () => {
    for (const code of ErrorCode.options) expect(ERROR_TEXT[code], code).toBeDefined();
    for (const [k, t] of Object.entries(ERROR_TEXT)) {
      expect(t.title.split(/\s+/).length, k).toBeLessThanOrEqual(20);
      expect(t.next.length, k).toBeGreaterThan(0);
    }
  });

  it("mã lạ → lỗi hệ thống; chữ không có link → xin link; link sàn sai dạng → giữ link_khong_ho_tro", () => {
    expect(errorView("gi_do_la", "https://tiki.vn/x").key).toBe("loi_he_thong");
    expect(errorView(undefined, undefined).key).toBe("loi_he_thong");
    expect(errorView("link_khong_ho_tro", "tai nghe redmi").key).toBe("khong_co_link");
    expect(errorView("link_khong_ho_tro", "https://shopee.vn/danh-muc").key).toBe("link_khong_ho_tro");
  });

  it("lượt gửi ảnh (F4): lỗi nói về ảnh, không nói về link / tên; Thử lại được dù không gõ chữ", () => {
    expect(errorView("khong_tim_thay", "", true)).toMatchObject({ key: "anh_khong_ro", retry: false });
    expect(errorView("link_khong_ho_tro", "", true).key).toBe("anh_chua_doc_duoc");
    expect(errorView("qua_tai", "", true)).toMatchObject({ key: "qua_tai", retry: true });
    expect(ERROR_TEXT.anh_khong_ro.title).toContain("ảnh");
  });

  it("Thử lại chỉ khi lỗi tạm thời và còn chữ đã dán; hết lượt / quá tải hiện ví dụ; lỗi link xóa chữ cũ", () => {
    expect(errorView("qua_tai", "https://tiki.vn/x")).toMatchObject({ retry: true, examples: true });
    expect(errorView("het_luot", "https://tiki.vn/x")).toMatchObject({ retry: false, examples: true });
    expect(errorView("loi_he_thong", undefined).retry).toBe(false);
    expect(errorView("mat_mang", "https://tiki.vn/x").retry).toBe(true);
    expect(errorView("link_khong_ho_tro", "https://shopee.vn/danh-muc")).toMatchObject({ retry: false, clearInput: true });
    expect(errorView("khong_tim_thay_luot", "https://tiki.vn/x").retry).toBe(true);
  });
});
