<!--
KỊCH BẢN DEMO cho SAA-55 (demo trực tiếp ở chung kết + video dự phòng). Cũng dùng làm khung cho video ≤ 3 phút (SAA-53).
Tiêu chí xong: tập 3 lần, mỗi lần trong thời gian quy định. Ghi thời gian từng lần tập vào bảng cuối file.
Thời lượng demo ở chung kết chưa rõ: bản chính 3 phút, có phần mở rộng 2 phút nếu được thêm giờ.
-->

# Kịch bản demo TuTin

## 1. Chuẩn bị (trước giờ lên 15 phút)

| Việc | Cách làm | Vì sao |
|---|---|---|
| Đánh thức server | Mở https://tutin.onrender.com trên điện thoại demo, đợi trang chủ Chợ Mẫu hiện | Gói free của Render ngủ khi không ai dùng, lần đầu mất khoảng 30 giây |
| Hồ sơ và ngân sách | Vào Tôi → Hồ sơ: lưu chiều cao, cân nặng, giới tính. Vào Ngân sách: đặt 3 triệu | Câu hỏi size và cảnh báo vượt ngân sách cần sẵn dữ liệu |
| Thử một lượt | Gõ "soạn giỏ đi cắm trại 2 người dưới 1,5 triệu" một lần, xóa cuộc trò chuyện | Kiểm server và dữ liệu, câu soạn giỏ này chạy bằng luật (0 token) |
| Xem lỗi | Mở `/quan-tri` (mật khẩu `ADMIN_SECRET`) nếu cần xem lượt kiểm ngoài sàn | Phát hiện sớm Groq quá tải |
| Mở sẵn tab dự phòng | Tab 2: video demo (file MP4 trên máy) | Mất mạng hoặc server lỗi thì chuyển ngay |
| Màn hình | Điện thoại phản chiếu lên máy chiếu, độ sáng tối đa, tắt thông báo, phóng to trình duyệt nếu cần | Giám khảo ngồi xa đọc được |

## 2. Bản chính – 3 phút

| Thời gian | Màn hình | Lời nói (gợi ý) |
|---|---|---|
| 0:00–0:20 | Trang chủ Chợ Mẫu | "Đây là Chợ Mẫu, một sàn mô phỏng với 781 món thật. TuTin là trợ lý của người mua, nằm ngay trong sàn." |
| 0:20–1:00 | Gõ "soạn giỏ đi cắm trại 2 người dưới 1,5 triệu" → giỏ 6 món → "đặt luôn giỏ này" → phiếu đặt hàng → bấm Đặt hàng | "Một câu nhu cầu, TuTin soạn cả giỏ vừa túi tiền. Model không cộng tiền, code tối ưu để không vượt ngân sách. Tôi chỉ bấm xác nhận." |
| 1:00–1:25 | Mở một áo thun → hỏi "mình nên lấy size nào" | "TuTin đọc bảng size của shop, so với số đo tôi lưu trên máy, chọn sẵn và nói vì sao." |
| 1:25–1:55 | Gõ "mua ngay tai nghe rẻ nhất dưới 300k" → phiếu đặt hàng, dòng báo ngân sách | "Lệnh mua cũng làm trọn: chọn món, áp mã giảm tốt nhất, và báo trước đơn này ảnh hưởng ngân sách tháng thế nào." |
| 1:55–2:35 | Gõ "CM24051 giao sai màu" → phiếu trả hàng điền sẵn → bấm Gửi → trang đơn có "Gửi qua TuTin" | "Sau khi mua, TuTin kiểm hạn trả, soạn sẵn yêu cầu có căn cứ. Gửi hay không vẫn là tôi quyết." |
| 2:35–3:00 | Gõ "shop bảo chuyển khoản trước mới giữ hàng, có sao không?" → cảnh báo | "Bị dụ chuyển khoản thì TuTin cảnh báo ngay, không cần AI. 95% câu hỏi xử lý bằng luật, không tốn token. TuTin làm hộ mọi việc, trừ quyết định trả tiền." |

## 3. Phần mở rộng – thêm 2 phút (nếu được)

1. **Ngân sách** (30 giây): "tháng này tôi tiêu bao nhiêu" → tổng chi, theo danh mục, còn lại.
2. **Nhu cầu lạ** (30 giây): "nhà nhiều muỗi quá, có cách nào không, khoảng 400k" → model lập kế hoạch, code chọn món thật.
3. **Theo dõi đơn** (20 giây): "đơn của tôi tới đâu rồi" → trạng thái từng đơn.
4. **So sánh** (20 giây): sau khi tìm tai nghe, "so sánh món 1 và 2".
5. **Kiểm món ngoài sàn** (20 giây): trang Kiểm tra, dán một link Tiki.

## 4. Khi có sự cố

| Sự cố | Dấu hiệu | Làm ngay |
|---|---|---|
| Server đang ngủ | Trang trắng quá 10 giây | Nói tiếp phần giới thiệu, đợi tối đa 30 giây. Quá thì chuyển video |
| Model quá tải (Groq 429) | Câu nhu cầu lạ trả về "các món liên quan" thay vì giỏ | Dùng các câu ở bản chính: đều chạy bằng luật, không cần model |
| Hết lượt hoặc chạm trần chi phí | Thông báo hết lượt | Dùng link có `?code=` của đội; câu chạy bằng luật không tính lượt |
| Mất mạng hội trường | Không tải được trang | Bật 4G điện thoại; vẫn không được thì chuyển video |

## 5. Video dự phòng / video nộp bài (≤ 3 phút, có phụ đề)

Quay đúng thứ tự bản chính ở mục 2 trên điện thoại thật (quay màn hình), không cắt ghép kết quả.

- Phụ đề tiếng Việt cho mọi lời nói, chữ cỡ lớn ở giữa dưới.
- Không lộ thông tin cá nhân (địa chỉ giao hàng mẫu nên là địa chỉ giả).
- Không dùng logo, nhạc hay giao diện của MoMo.
- Màn đầu (3 giây): "TuTin – trợ lý mua sắm làm trọn việc". Màn cuối (5 giây): link https://tutin.onrender.com và mã QR.
- Kiểm thời lượng file ≤ 3:00 trước khi nộp.

## 6. Nhật ký tập

| Lần | Ngày | Người demo | Thời gian bản chính | Sự cố | Sửa gì |
|---|---|---|---|---|---|
| 1 | | | | | |
| 2 | | | | | |
| 3 | | | | | |
