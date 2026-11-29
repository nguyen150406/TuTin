// Ví dụ "Thử nhanh" (SAA-39, docs/03 mục 3.1): bấm một lần là thấy kết quả. Nhãn chỉ mô tả chung, không ghi thương hiệu.
// Server làm nóng cache cho các ví dụ không cần hỏi tên (POST /api/cron/warm, workflow dinh-ky.yml) để bấm là có ngay,
// kể cả khi hết lượt / quá tải (màn lỗi chỉ hiện ví dụ đã làm nóng được).
// TODO(SAA-14): đổi sang 3 món trong bộ đánh giá (1 có dấu hiệu lừa đảo, 1 có chỗ rẻ hơn, 1 nên mua) khi có link lừa đảo thật.

export type Example = {
  label: string;
  url: string;
  /** Link Shopee / TikTok: TuTin phải hỏi tên món → không làm nóng cache được. */
  needsName?: boolean;
  /** Câu tư vấn (SAA-33): `url` là câu hỏi, không có cache → không làm nóng. */
  advice?: boolean;
};

export const EXAMPLES: Example[] = [
  { label: "Tai nghe không dây khoảng 300 nghìn", url: "https://tiki.vn/tai-nghe-bluetooth-true-wireless-redmi-buds-6-play-hang-chinh-hang-p279323604.html" },
  { label: "Nồi chiên không dầu 4,2 lít", url: "https://www.lazada.vn/products/noi-chien-khong-dau-tefal-42-lit-ey401d15-i983004230.html" },
  { label: "Tai nghe không dây trên Shopee", url: "https://shopee.vn/Tai-nghe-True-Wireless-Earbuds-SoundPEATS-Freedots-Bluetooth-5.0-H%C3%A0ng-ch%C3%ADnh-h%C3%A3ng-i.313873802.9156825570", needsName: true },
  { label: "Hỏi tư vấn: máy lọc không khí khoảng 3 triệu", url: "Cần mua máy lọc không khí cho phòng 20m², khoảng 3 triệu", advice: true },
];

/** Ví dụ trả kết quả ngay từ cache (không cần hỏi tên). */
export const WARM_EXAMPLES = EXAMPLES.filter((e) => !e.needsName && !e.advice);
