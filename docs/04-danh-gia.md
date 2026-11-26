# 04 · Kế hoạch đánh giá – TuTin

> Phiên bản 1.0 · 26/11/2026 · Người giữ: PM (dữ liệu) + AI (script)
> Số liệu ở đây là số liệu đưa vào slide. Không có trong báo cáo đánh giá thì không ghi lên slide.

## 1. Bộ đánh giá (SAA-14)

30 món thật, lưu ở `/eval/products.json`.

| Nhóm | Số món | Phải có |
|---|---|---|
| Điện tử (tai nghe, sạc, điện thoại) | 8 | ≥ 2 món có hàng nhái giá rẻ |
| Mỹ phẩm | 6 | ≥ 1 món nghi giả |
| Thực phẩm chức năng | 6 | ≥ 3 món quảng cáo chữa bệnh |
| Gia dụng | 6 | ≥ 2 món có web chính hãng rẻ hơn sàn |
| Câu hỏi tư vấn (chế độ B) | 4 | Có ngân sách, có món mơ hồ |

Tổng cộng ít nhất **5 món có dấu hiệu lừa đảo / review ảo** và ít nhất **8 món chính hãng rõ ràng** (để đo báo nhầm).

Mỗi món ghi:
```json
{
  "id": "e07",
  "input": "https://…",
  "category": "tpcn",
  "expected_verdict": "dung_mua",
  "expected_scam_codes": ["hua_chua_benh"],
  "known_cheaper": [{"seller": "…", "url": "…", "price_vnd": 0}],
  "notes": "Vì sao kỳ vọng như vậy, kèm link chứng minh",
  "labeled_by": "PM",
  "labeled_at": "2026-11-27"
}
```
Hai người gán nhãn độc lập cho các món khó; không thống nhất thì bỏ món đó.

## 2. Chỉ số

| Chỉ số | Cách tính | Ngưỡng |
|---|---|---|
| Kết luận đúng | `verdict == expected_verdict` (coi `can_nhac` ↔ `chua_du_du_lieu` là lệch nhẹ, tính riêng) | ≥ 80% |
| Bắt lừa đảo (recall) | Món lừa đảo có ≥ 1 tín hiệu mức nặng/vừa đúng | 5/5 |
| Báo nhầm | Món chính hãng bị `dung_mua` hoặc có tín hiệu mức nặng | 0 |
| Có nguồn | Giá / lý do có `url` hợp lệ trên tổng số | 100% |
| Link sống | Link trong `cheaper` trả HTTP 200 | ≥ 95% |
| So khớp đúng | Gợi ý `cheaper` đúng mẫu/phiên bản (người kiểm tay) | ≥ 80% |
| Độ trễ | p50 / p90 thời gian tới `result` | ≤ 25 / ≤ 45 giây |
| Chi phí | USD mỗi lượt (từ `usage` trả về) | Ghi lại, không có ngưỡng |

## 3. Cách chạy (SAA-47)

- `npm run eval` → chạy cả 30 món (song song tối đa 3), ghi `/eval/reports/<ngày-giờ>.json` + bảng tóm tắt markdown.
- Chạy mỗi khi đổi prompt, đổi công cụ, hoặc trước mỗi mốc (29/11, 02/12, trước khi quay video).
- So sánh với lần chạy trước; chỉ số giảm thì không merge thay đổi đó.
- Giá thay đổi theo thời gian: `known_cheaper` chỉ dùng để kiểm "có tìm ra nơi đó không", không so giá chính xác.

## 4. Thử với người thật (nếu kịp, ngoài Jira)

5 người (ít nhất 2 người trên 50 tuổi), mỗi người tự dùng 1 món họ đang phân vân. Ghi: có hiểu kết luận không, có bấm hành động nào không, một câu nhận xét. Lấy 1–2 câu trích dẫn cho slide (xin phép trước).
