# 04 · Kế hoạch đánh giá – TuTin

> Phiên bản 1.2 · 26/11/2026 · Người giữ: A; mục 5: B
> Số liệu ở đây là số liệu đưa vào slide. Không có trong báo cáo đánh giá thì không ghi lên slide.

## 1. Bộ đánh giá (SAA-14)

30 món thật, lưu ở `/eval/products.json` (cách thêm món, trạng thái hiện tại: [eval/README.md](../eval/README.md)).

| Nhóm | Số món | Phải có |
|---|---|---|
| Điện tử (tai nghe, sạc, điện thoại) | 8 | ≥ 2 món có hàng nhái giá rẻ |
| Mỹ phẩm | 6 | ≥ 1 món nghi giả |
| Thực phẩm chức năng | 6 | ≥ 3 món quảng cáo chữa bệnh |
| Gia dụng | 6 | ≥ 2 món có nhà bán lẻ lớn bán rẻ hơn sàn |
| Câu hỏi tư vấn (chế độ B) | 4 | Có ngân sách, có món mơ hồ |

Tổng cộng ít nhất **5 món có dấu hiệu lừa đảo / review đáng ngờ** và ít nhất **8 món chính hãng rõ ràng** (để đo báo nhầm).

**Chia tập:** 20 món để phát triển (được xem, chỉnh prompt theo) + **10 món giữ lại** (không ai xem trong lúc chỉnh; chỉ chạy ở mốc 02/12 và trước khi khóa slide). Số liệu lên slide lấy từ 10 món giữ lại và ghi rõ n.

**Bản tối thiểu:** 10 món (gồm 3 món lừa đảo) xong trong 27/11 để người làm Agent có dữ liệu thử; đủ 30 món trước 29/11.

**So khớp (SAA-21):** mỗi món thẩm định có thêm 1–2 "bẫy": cùng tên nhưng khác phiên bản / dung tích / combo, gắn nhãn `same_item: false`.

Mỗi món ghi:
```json
{
  "id": "e07",
  "input": "https://…",
  "category": "tpcn",
  "kind": "lua_dao",
  "expected_verdict": "dung_mua",
  "accept_verdicts": [],
  "expected_scam_codes": ["hua_chua_benh"],
  "split": "dev",
  "known_cheaper": [{"seller": "…", "url": "…", "price_vnd": 0, "same_item": true}],
  "traps": [{"url": "…", "same_item": false, "why": "bản 128GB, món gốc 256GB"}],
  "notes": "Vì sao kỳ vọng như vậy, kèm link chứng minh",
  "labeled_by": "B",
  "labeled_at": "2026-11-27"
}
```
Hai người gán nhãn độc lập cho các món khó; không thống nhất thì bỏ món đó. `kind` (`chinh_hang` / `lua_dao` / `khac`) quyết định món tính vào chỉ số báo nhầm hay bắt lừa đảo; `accept_verdicts` liệt kê kết luận khác cũng chấp nhận được (vd hàng chính hãng nhưng giá cao hơn nơi uy tín: `can_nhac`); `needs_review: true` = nhãn nháp chưa duyệt.

## 2. Chỉ số

| Chỉ số | Cách tính | Ngưỡng |
|---|---|---|
| Kết luận đúng | `verdict == expected_verdict` trên 26 món thẩm định (4 câu tư vấn chấm riêng, không tính vào đây); `can_nhac` ↔ `chua_du_du_lieu` ghi là lệch nhẹ | ≥ 80% |
| Bắt lừa đảo (recall) | Món lừa đảo có ≥ 1 tín hiệu mức nặng/vừa đúng | Tất cả (≥ 5 món) |
| Báo nhầm | Món chính hãng bị `dung_mua` hoặc có tín hiệu mức nặng | 0 |
| Có nguồn | Giá / lý do có `url` hợp lệ trên tổng số | 100% |
| Link sống | Link trong `cheaper` mở được (HTTP 2xx/3xx; trang sàn chặn bot thì kiểm tay) | ≥ 95% |
| So khớp đúng | `match_product` đúng nhãn `same_item` trên các cặp thật + bẫy | ≥ 80%, và 0 bẫy lọt vào `cheaper` |
| Độ trễ | p50 / p90 thời gian tới `result` | ≤ 25 / ≤ 45 giây |
| Chi phí | USD mỗi lượt (từ `usage` trả về) và mỗi lần chạy cả bộ | Ghi lại; dùng để đặt hạn mức chi phí (SAA-46) |

## 3. Cách chạy (SAA-47)

- `pnpm eval` (mặc định tập dev) / `pnpm eval --split holdout` / `--only e01,e02` → chạy **lần lượt** (gói free Groq 8K token/phút; mặc định nghỉ 20 giây giữa các món, `--gap` để đổi), gọi thẳng runner (không cache), ghi `/eval/reports/<ngày-giờ>-<split>.json` + `.md` (không commit report, chỉ commit bản tóm tắt dùng cho slide). Link trong `cheaper` được mở thử; trang trả 403 / 429 tính là "cần kiểm tay".
- Chạy tập dev khi đổi prompt hoặc công cụ, và ở các mốc 29/11, 01/12. Chạy tập giữ lại ở mốc 02/12 và trước khi khóa slide.
- So với lần chạy trước: kết luận đúng giảm ≥ 2 món, hoặc có thêm 1 lần báo nhầm / 1 giá không nguồn → không merge thay đổi đó.
- Mỗi lần chạy cả bộ tốn tiền API: ghi chi phí vào báo cáo; không chạy tự động theo lịch.
- Giá thay đổi theo thời gian: `known_cheaper` chỉ dùng để kiểm "có tìm ra nơi đó không", không so giá chính xác.

## 4. Thử với người thật (nếu kịp, ngoài Jira)

5 người (ít nhất 2 người trên 50 tuổi), mỗi người tự dùng 1 món họ đang phân vân. Ghi: có hiểu kết luận không, có bấm hành động nào không, một câu nhận xét. Lấy 1–2 câu trích dẫn cho slide (xin phép trước).

## 5. Đánh giá module Thử đồ (E10, B làm)

| Bài kiểm | Cách làm | Ngưỡng |
|---|---|---|
| Sai số tỉ lệ | 3 người (chiều cao khác nhau) chụp ảnh cầm tờ A4 (29,7 cm) và thẻ ngân hàng (8,56 cm); so kích thước vật trên ảnh với kích thước TuTin tính | ≤ 10% |
| Trích kích thước | 10 sản phẩm thật (≥ 2 mỗi ngành hàng) đã gán nhãn kích thước tay, lưu ở `/eval/tryon-products.json` | ≥ 80% đúng, 0 số không có trong trang |
| Không có kích thước | 3 sản phẩm shop không ghi kích thước | 3/3 báo "không mô phỏng được" |
| Quyền riêng tư | Mở tab Network khi tạo hồ sơ và thử đồ | Không có request nào chứa ảnh |

Kết quả ghi vào báo cáo chung; đây là căn cứ quyết định bật / tắt `TRYON_ENABLED` lúc 12:00 ngày 02/12.
