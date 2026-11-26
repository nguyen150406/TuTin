# Tài liệu dự án TuTin

Đọc theo thứ tự. Khi tài liệu và Jira lệch nhau, **PRD quyết định phạm vi**, Jira quyết định ai làm gì và khi nào.

| File | Trả lời câu hỏi | Người giữ |
|---|---|---|
| [01-PRD-MVP-scope.md](01-PRD-MVP-scope.md) | Làm gì, cho ai, vì sao; cái gì **không** làm | PM |
| [02-kien-truc.md](02-kien-truc.md) | Làm thế nào: agent, công cụ, schema, SSE, dữ liệu | AI + BE |
| [03-ux.md](03-ux.md) | Màn hình, trạng thái, câu chữ | FE |
| [04-danh-gia.md](04-danh-gia.md) | Đo đúng/sai thế nào; số liệu nào được lên slide | PM + AI |
| [05-ke-hoach.md](05-ke-hoach.md) | Mốc, sprint, đường găng, định nghĩa "Xong", thứ tự cắt | PM |
| [06-quyet-dinh.md](06-quyet-dinh.md) | Đã chọn gì, vì sao, bỏ phương án nào | Cả đội |
| [07-backlog.md](07-backlog.md) | 9 epic, 48 task, tiêu chí xong (bản gốc của Jira SAA) | PM |

## Quy tắc giữ tài liệu thống nhất

1. **Đổi phạm vi** → sửa PRD mục 7 + thêm dòng vào 06 + sửa task Jira. Cả ba trong cùng một PR.
2. **Đổi hợp đồng** (schema kết quả, sự kiện SSE, công cụ) → sửa 02 trong cùng PR với code.
3. **Số liệu trên slide** chỉ lấy từ báo cáo đánh giá (04) hoặc nguồn có link trong PRD.
4. Không ghi key, mật khẩu, thông tin cá nhân vào tài liệu.
