# Tài liệu dự án TuTin

Đọc theo thứ tự. Phân quyền quyết định:
- **PRD (01)** quyết định tính năng nào có, tính năng nào không.
- **Jira / 07-backlog** quyết định ưu tiên, sprint, ai làm.
- **Kiến trúc (02)** quyết định hợp đồng dữ liệu (schema, sự kiện SSE, công cụ).

| File | Trả lời câu hỏi | Người giữ |
|---|---|---|
| [01-PRD-MVP-scope.md](01-PRD-MVP-scope.md) | Làm gì, cho ai, vì sao; cái gì **không** làm | A; mục TryOn: B |
| [02-kien-truc.md](02-kien-truc.md) | Làm thế nào: agent, công cụ, schema, SSE, dữ liệu; hợp đồng TryOn (mục 14) | A; mục 14: cả hai |
| [03-ux.md](03-ux.md) | Màn hình, trạng thái, câu chữ | A; mục 3.7: B |
| [04-danh-gia.md](04-danh-gia.md) | Đo đúng/sai thế nào; số liệu nào được lên slide | Cả hai |
| [05-ke-hoach.md](05-ke-hoach.md) | Mốc, sprint, đường găng, định nghĩa "Xong", thứ tự cắt | A |
| [06-quyet-dinh.md](06-quyet-dinh.md) | Đã chọn gì, vì sao, bỏ phương án nào | Cả đội |
| [07-backlog.md](07-backlog.md) | 10 epic, 59 task, tiêu chí xong (bản gốc của Jira SAA) | A |
| [08-van-hanh.md](08-van-hanh.md) | Nhánh → CI → Render (gói free, một môi trường); Jira tự chuyển trạng thái; bí mật; giám sát; xử lý sự cố | A |
| [09-spike-nguon-du-lieu.md](09-spike-nguon-du-lieu.md) | Kết quả SAA-11: mỗi nguồn (Tiki, Shopee, Lazada, TikTok, nhà bán lẻ) lấy được gì, nguồn chính / dự phòng | A |
| [10-multi-agent.md](10-multi-agent.md) | Chế độ bảo vệ multi-agent: Orchestrator + 4 agent, services (PII, VietQR, URL, search gateway D30), người thân nhận cảnh báo, việc còn thiếu | A |
| [nop-bai/](nop-bai/) | Bản nháp hồ sơ nộp thi: hướng dẫn 1 trang (SAA-50), nội dung slide (SAA-52), kịch bản demo + video (SAA-55, SAA-53), hỏi đáp (SAA-56) | A |

## Quy tắc giữ tài liệu thống nhất

1. **Đổi phạm vi** → sửa PRD mục 7 + thêm dòng vào 06 + sửa Jira và 07-backlog. Làm cùng lúc.
2. **Đổi hợp đồng** (schema kết quả, sự kiện SSE, công cụ) → sửa 02 trong cùng PR với code.
3. **Số liệu trên slide** chỉ lấy từ báo cáo đánh giá (04) hoặc nguồn có link trong PRD.
4. Không ghi key, mật khẩu, thông tin cá nhân vào tài liệu.
