# Product

<!-- impeccable:product-schema 1 -->

## Platform

web (mobile-first daylight consumer web app + desktop editorial desk, installable PWA)

## Users

- **Người mua hàng phổ thông tại Việt Nam:** đang cân nhắc mua một món trên Shopee, TikTok Shop, Lazada, Tiki hoặc nhà bán lẻ trước khi bấm đặt hàng, hoặc vừa nhận tin nhắn / mã QR đòi chuyển khoản cọc ngoài sàn.
- **Người lớn tuổi & người thân hỗ trợ:** cần cỡ chữ lớn (`≥ 18px`, có nút phóng 125%), tương phản cao ngoài trời nắng, nút bấm tối thiểu `48px`, tiếng Việt thường ngày không thuật ngữ kỹ thuật, và cơ chế gửi / báo người thân đã đồng ý (`Family Guardian`).
- **Người gặp sự cố sau mua:** nhận hàng giao sai, bị lỗi hoặc thiếu hàng, cần đối chiếu khác biệt, danh sách bằng chứng, tính hạn đổi trả và bản nháp khiếu nại.
- **Ban giám khảo MoMo Tech Contest 2026:** đánh giá tính hoàn thiện sản phẩm, trải nghiệm người dùng và độ tin cậy của kết luận có nguồn kiểm chứng.

## Product Purpose

Giúp người tiêu dùng Việt Nam ra quyết định mua sắm và chuyển tiền an toàn hơn trong 10–20 giây:
1. **Mua hàng:** dán link hoặc gõ tên món → trả lời `Nên mua`, `Cân nhắc`, `Đừng mua` hay `Chưa đủ dữ liệu` kèm tối đa 3 lý do có nguồn bấm mở được, nơi bán uy tín rẻ hơn, soi review và canh giá.
2. **Chuyển tiền:** dán tin nhắn hoặc ảnh mã QR (giải mã ngay trên máy người dùng) → phát hiện dấu hiệu lừa đảo, kiểm tra tên miền lạ, đối chiếu VietQR và hiện nút báo người thân khi rủi ro cao/vừa.
3. **Đổi trả:** kể hàng đặt vs hàng nhận → lập bảng khác biệt, checklist bằng chứng, tính hạn theo ngày nhận + số ngày trên app (kèm file lịch `.ics`) và soạn sẵn bản nháp khiếu nại.

## Positioning

Trợ lý kiểm chứng độc lập đứng về phía người mua, hoạt động như một **tòa soạn kiểm chứng tiêu dùng ("Báo Tiêu Dùng")**: chỉ khẳng định khi có bằng chứng đối chiếu được (nguồn web chính thức, dữ liệu nhà bán lẻ, trích dẫn nguyên văn từ tin nhắn đã che thông tin nhạy cảm). Câu nào không có nguồn thì bỏ; thiếu dữ liệu thì nói rõ chưa đủ dữ liệu, không suy đoán.

## Capabilities and Constraints

- Không tự chuyển tiền, không chặn giao dịch ngân hàng, không truy cập tài khoản người dùng, không tự gửi khiếu nại hay báo người thân nếu người dùng chưa bấm.
- Che số tài khoản, số điện thoại, mã OTP, CCCD, số thẻ, email trước khi xử lý và lưu trữ; ảnh mã QR giải mã ngay trên trình duyệt, không tải ảnh lên máy chủ.
- Tuân thủ D30: không thu thập tự động trang Shopee / TikTok Shop; chỉ đối chiếu giá ở nhà bán lẻ mức 1–2 và Tiki.
- Nguồn cảnh báo số tài khoản đối tác hoặc tra tên chủ tài khoản mặc định tắt (`NOT_AUTHORIZED`) khi chưa có cấp phép; luôn ghi rõ phần chưa xác minh được, không bao giờ coi "không thấy cảnh báo" là "an toàn".
- Module Thử đồ (`TryOnEntry`) gắn vào thẻ kết quả khi `TRYON_ENABLED` bật và ngành hàng phù hợp.

## Brand Commitments

- **Tên gọi:** TuTin.
- **Giọng văn:** tiếng Việt đời thường, thẳng thắn, ngắn gọn, không dùng từ kỹ thuật (`PII`, `LLM`, `API`, `AI`, `offline`), gọi là "dấu hiệu" chứ không kết tội.
- **Nhận diện riêng:** tuyệt đối không dùng màu thương hiệu MoMo, không dùng gradient tím-xanh mặc định, không dùng điểm tin cậy giả.

## Product Principles

1. **Có nguồn mới nói:** mọi lý do và dấu hiệu đều có số nguồn `[1]`, `[2]` bấm xem được chứng cứ gốc.
2. **Kết luận trước, chứng cứ ngay dưới:** tình huống `Rủi ro cao` phải dừng chuyển tiền và đưa 3 việc làm ngay lên đầu màn hình.
3. **Sáng rõ giữa ban ngày & dễ đọc cho người lớn tuổi:** nền giấy sáng ấm dịu mắt, chữ thân bài `≥ 18px`, vùng chạm `≥ 48px`, nút `Chữ lớn 125%`.
4. **Con người làm chủ:** gửi cảnh báo người thân, chép khiếu nại hay thêm lịch nhắc đều do người dùng tự bấm.
