# 06 · Nhật ký quyết định – TuTin

> Mỗi quyết định quan trọng ghi một dòng: đã chọn gì, vì sao, bỏ phương án nào. Muốn đổi thì thêm dòng mới, không xóa dòng cũ.

| # | Ngày | Quyết định | Lý do | Phương án đã loại |
|---|---|---|---|---|
| D1 | 26/11 | Làm lại từ đầu thay vì tiếp tục "Cháu Ngoan" | Bản cũ chưa lên mạng, AI chủ yếu chạy offline bằng luật; muốn agent thật | Sửa tiếp repo MOMO- |
| D2 | 26/11 | Sản phẩm là **web app**, mobile-first | Chạy trên mọi máy, giám khảo mở link là dùng | Extension, app di động, bot Zalo, chặn ở màn thanh toán ví |
| D3 | 26/11 | Đầu vào: dán link hoặc gõ câu hỏi (giọng nói là phụ) | Nhanh nhất cho người dùng | Chụp màn hình (chậm), chỉ dán link (hạn chế) |
| D4 | 26/11 | Tên tạm: **TuTin** | Đội chọn | Soi, Khoan Đã, Đáng Mua?, Hỏi Đã, Mua Khôn |
| D5 | 26/11 | Nguồn dữ liệu: Shopee Affiliate, Accesstrade (TikTok Shop), Tiki API công khai, web chính hãng qua tìm kiếm web | Cách hợp lệ duy nhất để có dữ liệu Shopee / TikTok | Cào trang sàn (vi phạm điều khoản, dễ bị chặn) |
| D6 | 26/11 | Tự viết vòng lặp agent trên Claude Messages API, chạy trong Next.js | Kiểm soát độ trễ và SSE; key affiliate ở server mình; ít phần beta | Managed Agents (thêm phí runtime, khó tối ưu độ trễ), Python riêng (thêm 1 dịch vụ để deploy) |
| D7 | 26/11 | Model `claude-opus-5-5`, chỉnh độ sâu bằng `effort` | Model mặc định hiện tại, tool use tốt; chỉnh chi phí/độ trễ bằng effort trước khi đổi model | — (đổi model chỉ khi đo thấy cần) |
| D8 | 26/11 | Soi review: Tiki soi chi tiết; Shopee/TikTok so điểm trên sàn với review độc lập | API affiliate không trả nội dung review | Cào review |
| D9 | 26/11 | Thêm kết luận thứ tư **"Chưa đủ dữ liệu"** | Không đoán khi thiếu nguồn (nguyên tắc 1) | Ép mọi món vào 3 kết luận |
| D10 | 26/11 | Luật cứng sau LLM: có tín hiệu lừa đảo mức nặng thì không được "Nên mua"; nguồn không hợp lệ thì bị loại | Tiền bạc và an toàn không giao hoàn toàn cho LLM | Tin hoàn toàn đầu ra LLM |
| D11 | 26/11 | Kiếm tiền bằng affiliate, xếp hạng không dùng dữ liệu hoa hồng, ghi rõ trên giao diện | Có mô hình kinh doanh mà vẫn đứng về phía người mua | Quảng cáo, thu phí người dùng |
| D12 | 26/11 | Không đăng nhập; email chỉ xin khi đặt canh giá | Giám khảo dùng ngay; ít dữ liệu cá nhân | Tài khoản người dùng |
| D13 | 26/11 | Tài liệu dự án để trong repo (`/docs`), Jira giữ backlog | Một nguồn sự thật đi cùng code | Chỉ Confluence |
