import type { CheckResult } from "./check";
import type { CheckEvent } from "./events";

// Dữ liệu mẫu đúng schema cho giao diện và test (SAA-27). Không dùng làm kết quả thật.
// Giá / điểm của mẫu 1 lấy từ spike SAA-11 ngày 28/11/2026; mẫu 2 là sản phẩm giả lập, tên shop giả.

const T = "2026-11-28T09:00:00.000Z";

export const SAMPLE_NEN_MUA: CheckResult = {
  mode: "tham_dinh",
  partial: false,
  product: {
    name: "Tai nghe Bluetooth True Wireless Redmi Buds 6 Play",
    platform: "tiki",
    category: "khac",
    url: "https://tiki.vn/tai-nghe-bluetooth-true-wireless-redmi-buds-6-play-hang-chinh-hang-p279323604.html",
    price: { vnd: 302000 },
    rating: 4.8,
    rating_count: 5,
    sold: 33,
    seller_name: "Tiki Trading",
    seller_tier: 1,
  },
  verdict: "nen_mua",
  headline: "Hàng chính hãng, nhưng FPT Shop đang bán rẻ hơn 33.000 đ",
  reasons: [
    { text: "Người bán là Tiki Trading, có nhãn chính hãng và đổi trả.", source_ids: ["s1"] },
    { text: "5 đánh giá đều từ người đã mua, điểm 4,8★.", source_ids: ["s1"] },
    { text: "FPT Shop và CellphoneS bán cùng mẫu với giá 269.000 – 275.000 đ.", source_ids: ["s2", "s3"] },
  ],
  scam_signals: [],
  review_insight: {
    on_platform: "4,8★ / 5 đánh giá",
    checked: "Đọc 5 đánh giá trên Tiki · chưa thấy đánh giá đáng ngờ (4,8★)",
    read: 5,
    suspicious: 0,
    avg_all: 4.8,
    adjusted_rating: 4.8,
    source_ids: ["s1"],
  },
  shop: { type: "mall_chinh_hang", reason: "Tiki Trading tự bán, có nhãn chính hãng Tiki", source_ids: ["s1"] },
  cheaper: [
    {
      seller: "FPT Shop",
      tier: 2,
      price: { vnd: 269000 },
      url: "https://fptshop.com.vn/phu-kien/tai-nghe-bluetooth-tws-xiaomi-redmi-buds-6-play",
      trust_reason: "Nhà bán lẻ lớn, 4,9★ / 300 đánh giá",
      source_id: "s2",
    },
    {
      seller: "CellphoneS",
      tier: 2,
      price: { vnd: 275000 },
      url: "https://cellphones.com.vn/tai-nghe-bluetooth-xiaomi-redmi-buds-6-play.html",
      trust_reason: "Nhà bán lẻ lớn",
      source_id: "s3",
    },
  ],
  alternatives: [],
  sources: [
    { id: "s1", title: "Tiki – Redmi Buds 6 Play", url: "https://tiki.vn/tai-nghe-bluetooth-true-wireless-redmi-buds-6-play-hang-chinh-hang-p279323604.html", kind: "san", fetched_at: T },
    { id: "s2", title: "FPT Shop – Tai nghe TWS Xiaomi Redmi Buds 6 Play", url: "https://fptshop.com.vn/phu-kien/tai-nghe-bluetooth-tws-xiaomi-redmi-buds-6-play", kind: "nha_ban_le", fetched_at: T },
    { id: "s3", title: "CellphoneS – Tai nghe Xiaomi Redmi Buds 6 Play", url: "https://cellphones.com.vn/tai-nghe-bluetooth-xiaomi-redmi-buds-6-play.html", kind: "nha_ban_le", fetched_at: T },
  ],
  confidence: "cao",
};

export const SAMPLE_DUNG_MUA: CheckResult = {
  mode: "tham_dinh",
  partial: false,
  product: {
    name: "Viên uống thảo dược hỗ trợ xương khớp (sản phẩm mẫu)",
    platform: "shopee",
    category: "khac",
    url: "https://shopee.vn/Vien-uong-mau-i.100000001.200000002",
    price: { vnd: 159000 },
    seller_name: "Shop mẫu",
    seller_tier: 4,
  },
  verdict: "dung_mua",
  headline: "Quảng cáo “chữa khỏi” bệnh – dấu hiệu sai quy định",
  reasons: [
    { text: "Mô tả hứa “chữa dứt điểm thoái hóa khớp”, thực phẩm chức năng không được quảng cáo như thuốc.", source_ids: ["s1"] },
    { text: "Shop yêu cầu nhắn Zalo riêng để được “giá gốc”.", source_ids: ["s1"] },
  ],
  scam_signals: [
    { code: "hua_chua_benh", severity: "nang", evidence: "“chữa dứt điểm thoái hóa khớp sau 2 liệu trình”", source_ids: ["s1"] },
    { code: "chuyen_khoan_ngoai_san", severity: "nang", evidence: "“ib Zalo để lấy giá gốc, chuyển khoản trước”", source_ids: ["s1"] },
    { code: "thieu_thong_tin", severity: "nhe", evidence: "Không ghi số đăng ký, nơi sản xuất", source_ids: ["s1"] },
  ],
  cheaper: [],
  alternatives: [],
  sources: [
    { id: "s1", title: "Trang sản phẩm (mẫu)", url: "https://shopee.vn/Vien-uong-mau-i.100000001.200000002", kind: "san", fetched_at: T },
  ],
  confidence: "vua",
};

export const SAMPLE_CHUA_DU: CheckResult = {
  mode: "tham_dinh",
  partial: true,
  product: { name: "Sản phẩm từ link TikTok (người dùng gõ tên)", platform: "tiktok", category: "khac" },
  verdict: "chua_du_du_lieu",
  headline: "Chưa tìm được nguồn đáng tin để kết luận",
  reasons: [],
  scam_signals: [],
  cheaper: [],
  alternatives: [],
  sources: [],
  confidence: "thap",
};

/** Chuỗi sự kiện mẫu cho màn "TuTin đang làm" (SAA-40). */
export const SAMPLE_EVENTS: CheckEvent[] = [
  { event: "accepted", data: { check_id: "mau-1", cached: false } },
  {
    event: "plan",
    data: {
      steps: [
        { id: "p1", label: "Đọc thông tin sản phẩm" },
        { id: "p2", label: "Tìm giá ở nhà bán lẻ lớn" },
        { id: "p3", label: "So sánh và soi dấu hiệu lừa đảo" },
      ],
    },
  },
  { event: "step", data: { id: "t1", plan_step_id: "p1", status: "running", label: "Đọc trang Tiki" } },
  { event: "step", data: { id: "t1", plan_step_id: "p1", status: "done", label: "Đọc trang Tiki", detail: "302.000 đ · 4,8★" } },
  { event: "step", data: { id: "t2", plan_step_id: "p2", status: "running", label: "Tìm giá ở nhà bán lẻ lớn" } },
  { event: "step", data: { id: "t2", plan_step_id: "p2", status: "done", label: "Tìm giá ở nhà bán lẻ lớn", detail: "3 nơi bán" } },
  { event: "step", data: { id: "t3", plan_step_id: "p3", status: "done", label: "So sánh giá" } },
  { event: "result", data: SAMPLE_NEN_MUA },
  { event: "done", data: {} },
];
