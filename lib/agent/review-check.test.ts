import { describe, expect, it } from "vitest";
import type { TikiReview } from "@/lib/tools/tiki";
import { reviewCheck, reviewCheckText } from "./review-check";

const rv = (rating: number, content: string, purchased = true, date = "2026-11-01T08:00:00.000Z"): TikiReview => ({ rating, content, purchased, date });
const days = (n: number) => `2026-10-${String(n).padStart(2, "0")}T08:00:00.000Z`;

describe("reviewCheck (SAA-29)", () => {
  it("dưới 5 đánh giá → không đủ để nói gì", () => {
    expect(reviewCheck([rv(5, "Tốt lắm, giao nhanh, đóng gói kỹ"), rv(4, "Âm thanh ổn so với giá")])).toBeUndefined();
  });

  it("đánh giá thật, khác nhau, đã mua → không có đánh giá đáng ngờ", () => {
    const rs = [5, 4, 5, 3, 4].map((r, i) => rv(r, `Đánh giá số ${i} nói về pin, âm thanh và cách đóng gói khá chi tiết`, true, days(i + 1)));
    const c = reviewCheck(rs)!;
    expect(c.suspicious).toBe(0);
    expect(c.avg_all).toBe(4.2);
    expect(reviewCheckText(c)).toBe("Trong 5 đánh giá TuTin đọc trên Tiki, chưa thấy đánh giá đáng ngờ (điểm trung bình 4,2★).");
  });

  it("lặp lại nguyên văn, 5★ chung chung, chưa mua → bỏ đi rồi tính lại điểm", () => {
    const rs = [
      rv(5, "Sản phẩm tuyệt vời, rất đáng tiền nhé mọi người", true, days(1)),
      rv(5, "Sản phẩm tuyệt vời, rất đáng tiền nhé mọi người!", true, days(2)),
      rv(5, "ok", true, days(3)),
      rv(5, "Nghe hay, kết nối nhanh với điện thoại", false, days(4)),
      rv(3, "Pin tụt nhanh hơn quảng cáo, đeo lâu hơi đau tai", true, days(5)),
      rv(4, "Âm bass ổn, mic gọi điện hơi nhỏ", true, days(6)),
      rv(2, "Một bên tai nghe bị rè sau hai tuần dùng", true, days(7)),
    ];
    const c = reviewCheck(rs)!;
    expect(c).toMatchObject({ read: 7, suspicious: 4, kinds: { lap_lai: 2, chung_chung: 1, chua_mua: 1 }, avg_clean: 3 });
    expect(c.avg_all).toBe(4.1);
    expect(reviewCheckText(c)).toBe(
      "Trong 7 đánh giá TuTin đọc trên Tiki, 4 đánh giá đáng ngờ (2 lặp lại nguyên văn, 1 chỉ vài chữ chung chung, 1 chưa xác nhận đã mua). Bỏ đi thì điểm còn 3,0★ (cả 7: 4,1★).",
    );
  });

  it("dồn vào một ngày: ≥ 5 đánh giá và ≥ 30% số đã đọc", () => {
    const same = Array.from({ length: 5 }, (_, i) => rv(5, `Hàng chuẩn, shop tư vấn nhiệt tình lần ${i} cảm ơn shop`, true, "2026-11-11T09:00:00.000Z"));
    const other = [rv(3, "Dùng được, không có gì đặc biệt so với giá", true, days(1)), rv(4, "Đóng gói cẩn thận, giao hơi chậm một chút", true, days(2)), rv(4, "Chất lượng tạm ổn, sẽ theo dõi thêm", true, days(3))];
    const c = reviewCheck([...same, ...other])!;
    expect(c.kinds).toEqual({ don_ngay: 5 });
    expect(c.avg_clean).toBe(3.7);
  });

  it("còn dưới 3 đánh giá sạch → không tính điểm mới", () => {
    const rs = [rv(5, "ok"), rv(5, "tốt"), rv(5, "đẹp"), rv(5, "Nghe hay, kết nối nhanh", false), rv(4, "Âm bass ổn, mic hơi nhỏ khi gọi")];
    const c = reviewCheck(rs)!;
    expect(c.avg_clean).toBeUndefined();
    expect(reviewCheckText(c)).not.toContain("Bỏ đi");
  });
});
