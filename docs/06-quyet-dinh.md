# 06 · Nhật ký quyết định – TuTin

> Mỗi quyết định quan trọng ghi một dòng: đã chọn gì, vì sao, bỏ phương án nào. Muốn đổi thì thêm dòng mới, không xóa dòng cũ.

| # | Ngày | Quyết định | Lý do | Phương án đã loại |
|---|---|---|---|---|
| D1 | 26/11 | Làm lại từ đầu thay vì tiếp tục "Cháu Ngoan" | Bản cũ chưa lên mạng, AI chủ yếu chạy offline bằng luật; muốn agent thật | Sửa tiếp repo MOMO- |
| D2 | 26/11 | Sản phẩm là **web app**, mobile-first | Chạy trên mọi máy, giám khảo mở link là dùng | Extension, app di động, bot Zalo, chặn ở màn thanh toán ví |
| D3 | 26/11 | Đầu vào: dán link hoặc gõ câu hỏi (giọng nói là phụ) | Nhanh nhất cho người dùng | Chụp màn hình (chậm), chỉ dán link (hạn chế) |
| D4 | 26/11 | Tên tạm: **TuTin** | Đội chọn | Soi, Khoan Đã, Đáng Mua?, Hỏi Đã, Mua Khôn |
| D5 | 26/11 | Nguồn dữ liệu: Shopee Affiliate, Accesstrade (TikTok Shop), endpoint công khai (không chính thức) của Tiki, nhà bán lẻ lớn qua tìm kiếm web | Cách hợp lệ duy nhất để có dữ liệu Shopee / TikTok | Cào trang sàn (vi phạm điều khoản, dễ bị chặn) |
| D6 | 26/11 | Tự viết vòng lặp agent trên Claude Messages API, chạy trong Next.js | Kiểm soát độ trễ và SSE; key affiliate ở server mình; ít phần beta | Managed Agents (thêm phí runtime, khó tối ưu độ trễ), Python riêng (thêm 1 dịch vụ để deploy) |
| D7 | 26/11 | Model `claude-opus-5-5`, chỉnh độ sâu bằng `effort` | Model mặc định hiện tại, tool use tốt; chỉnh chi phí/độ trễ bằng effort trước khi đổi model | — (đổi model chỉ khi đo thấy cần) |
| D8 | 26/11 | Soi review: Tiki soi chi tiết; Shopee/TikTok so điểm trên sàn với review độc lập | API affiliate không trả nội dung review | Cào review |
| D9 | 26/11 | Thêm kết luận thứ tư **"Chưa đủ dữ liệu"** | Không đoán khi thiếu nguồn (nguyên tắc 1) | Ép mọi món vào 3 kết luận |
| D10 | 26/11 | Luật cứng sau LLM: có tín hiệu lừa đảo mức nặng thì không được "Nên mua"; nguồn không hợp lệ thì bị loại | Tiền bạc và an toàn không giao hoàn toàn cho LLM | Tin hoàn toàn đầu ra LLM |
| D11 | 26/11 | Kiếm tiền bằng affiliate, xếp hạng không dùng dữ liệu hoa hồng, ghi rõ trên giao diện | Có mô hình kinh doanh mà vẫn đứng về phía người mua | Quảng cáo, thu phí người dùng |
| D12 | 26/11 | Không đăng nhập; email chỉ xin khi đặt canh giá | Giám khảo dùng ngay; ít dữ liệu cá nhân | Tài khoản người dùng |
| D13 | 26/11 | Tài liệu dự án để trong repo (`/docs`); Jira giữ backlog và có epic E0 trỏ tới tài liệu | Một nguồn sự thật đi cùng code; đồng đội theo dõi được trên Jira | Chỉ Confluence |
| D14 | 26/11 | "Có nguồn" được kiểm bằng code: chỉ giữ URL mà công cụ thật sự trả về; thời điểm do server ghi; giá phải có trong dữ liệu công cụ hoặc trang đã đọc | LLM có thể bịa URL; con số trên slide phải đúng | Chỉ kiểm có trường `url` |
| D15 | 26/11 | Đường găng chỉ dùng đọc link + Tiki + web_search / web_fetch; affiliate là phần bổ sung, thiếu key thì tự tắt | Duyệt affiliate có thể không kịp; demo không được phụ thuộc | Đặt Shopee / TikTok affiliate trên đường găng |
| D16 | 26/11 | Đội 2 người: chuyển 2.3, 2.4, 2.6, 3.2 sang Sprint 2; 6.3 lên Sprint 1; nâng 1.5, 7.1, 7.2 lên Highest; 3.3, 3.6 sang BE; mọi task Medium sang Backlog | Sprint 1 cũ 59 SP, quá tải; vai AI gánh 28 SP | Giữ kế hoạch cũ |
| D17 | 26/11 | Tech stack: Next.js + TS + Tailwind + shadcn/ui, Zod, Drizzle + Postgres, Railway (app + DB + cron), Resend, Vitest, pnpm | Ít thành phần nhất cho 2 người / 8 ngày; Railway chạy liên tục, có cron | Vercel (giới hạn thời gian hàm / cron tùy gói), Prisma, Redis, LangChain |
| D18 | 26/11 | Gọi người bán tier 2 là "nhà bán lẻ lớn", không gọi "chính hãng"; đổi `review_ao` thành `review_dang_ngo` (Tiki) và `review_lech` (sàn khác); bỏ "shop mới" | Không khẳng định điều không chứng minh được; tránh rủi ro pháp lý | Câu chữ cũ |
| D19 | 26/11 | Ưu tiên và sprint do Jira / 07-backlog quyết định; PRD quyết định tính năng nào có / không | Tránh hai nơi cùng quyết một việc | PRD giữ cả ưu tiên |
| D20 | 26/11 | Giám khảo dùng link có `?code=` (bỏ giới hạn theo IP); có hạn mức chi phí mỗi ngày | Nhiều giám khảo có thể dùng chung mạng; tránh hết tiền API khi chấm | Chỉ giới hạn theo IP |
| D21 | 26/11 | Thêm module **Thử đồ đúng kích thước** dạng 2D: ảnh người + chiều cao → đặt ảnh sản phẩm đúng tỉ lệ theo kích thước shop ghi; cho cả đồng hồ, kính, túi, quần áo, giày | Đồng đội đề xuất; "có vừa người không" là một phần của "có nên mua không" | Tư vấn size bằng số đo (không có hình), ảnh AI mặc thử (không đúng kích thước), AR / 3D (quá sức) |
| D22 | 26/11 | Đồng đội làm riêng TryOn trong ranh giới code và hợp đồng ở 02 mục 14; có công tắc `TRYON_ENABLED`; bản nộp không phụ thuộc TryOn | Hai người làm song song không giẫm chân; phần lõi an toàn | Trộn TryOn vào agent / thẻ kết quả |
| D23 | 26/11 | MVP xử lý và lưu ảnh, số đo **trên máy người dùng**; lưu server chưa chốt (Q7), đặt sau lớp `ProfileStore` | Ít rủi ro pháp lý, không cần đăng nhập; đổi sau không vỡ hợp đồng | Lưu server ngay |
| D24 | 26/11 | Shop không ghi kích thước → không mô phỏng; mọi kích thước phải có trong trang đã đọc | Không đoán (nguyên tắc 1, D14) | Ước lượng kích thước bằng AI |
| D25 | 26/11 | Một người làm phần lõi: chuyển SAA-17, 18, 20, 23, 29, 32, 44 sang Backlog; thêm task 10.0 (điểm nối) cho A | Phần lõi còn khoảng 78 SP cho một người | Giữ nguyên và chấp nhận trễ |
| D26 | 26/11 | Jira tự chuyển trạng thái bằng GitHub Actions gọi Jira API: tạo nhánh → In Progress, mở PR → In Review, merge → Done; cài thêm app GitHub for Jira để hiện nhánh / PR trong task | Nằm trong repo, xem lại được; không tốn lượt Jira Automation của gói Free | Jira Automation (giới hạn lượt chạy); "commit → In Review" (cột In Progress mất ý nghĩa) |
| D27 | 26/11 | CI bằng GitHub Actions (lint, typecheck, Vitest, build); eval chạy bằng tay; Railway: `main` → staging tự động sau CI, nhánh `production` → production; migration chỉ thêm | Ít thành phần; quay lại bản cũ trong 1 phút; không tốn tiền API mỗi PR | Deploy production thẳng từ `main`; chạy eval mỗi PR |
| D28 | 28/11 | Đổi hosting sang **Render gói free** (`render.yaml`): một web service + một Postgres free ở Singapore, **chỉ một môi trường**, `main` tự deploy khi CI xanh; cron canh giá chạy bằng GitHub Actions theo lịch; uptime monitor 5 phút giữ app thức. Thay phần Railway của D17 và D27 | Tài khoản Railway đã hết dùng thử, đội không muốn trả gói Hobby; Render free đủ dùng tới 11/12 (Postgres free hết hạn sau 30 ngày, tức khoảng 28/12) | Railway Hobby 5 USD/tháng; Render Starter 7 USD/tháng (để dành nếu app ngủ gây rủi ro lúc chấm) |
