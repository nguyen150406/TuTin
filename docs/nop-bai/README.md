# Hồ sơ nộp bài

Ban tổ chức yêu cầu 5 mục. Thư mục này giữ phần nguồn của các mục do đội viết.

| Mục | Yêu cầu | Ở đâu |
|---|---|---|
| Vấn đề & giải pháp | Tóm tắt tối đa 500 ký tự | Đoạn dưới đây (491 ký tự) |
| Tài liệu hướng dẫn sử dụng | 1 tệp PDF, 1 trang A4, tối đa 1 MB, ghi link sản phẩm và tài khoản dùng thử | [huong-dan-1-trang.html](huong-dan-1-trang.html), in ra PDF khổ A4 |
| Slide trình bày | 1 tệp PDF, tối đa 10 trang | Đội làm riêng, không nằm trong repo |
| Mã nguồn | 1 tệp .zip tối đa 100 MB, có README | `git archive --format=zip -o TuTin.zip HEAD` (xem [README](../../README.md)) |
| Video demo | MP4, link Drive chia sẻ "Bất kỳ ai có đường liên kết" | Đội làm riêng |

Bản HTML của hướng dẫn để chỗ mã giám khảo là `⟨MÃ⟩` và chừa ô mã QR. Bản PDF nộp thay `⟨MÃ⟩` bằng mã trong biến
`JUDGE_CODES` và chèn mã QR của link đó. Không commit mã giám khảo.

[hoi-dap.md](hoi-dap.md) là câu hỏi dự kiến cho vòng chung kết.

## Vấn đề & giải pháp

Mua bán online đầy hàng giả, đánh giá ảo và tin nhắn lừa chuyển khoản; người bán nhỏ phải mở 4 trang quản lý sàn rồi chép số ra Excel. TuTin là trợ lý AI dạng agent cho cả hai phía. Người mua dán link, tên món, ảnh chụp hoặc tin nhắn: agent tự so giá ở nơi uy tín, lọc đánh giá ảo, soi dấu hiệu lừa đảo, chọn món hợp túi tiền, soạn sẵn khiếu nại; câu nào cũng có nguồn. Người bán: trợ lý gom số liệu Shopee, TikTok Shop, Lazada, Tiki, tính lãi thật, báo việc cần làm và tự làm khi được giao.
