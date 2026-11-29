<!--
KỊCH BẢN DEMO cho SAA-55 (demo trực tiếp ở chung kết + video dự phòng). Cũng dùng làm khung cho video ≤ 3 phút (SAA-53).
Tiêu chí xong: tập 3 lần, mỗi lần trong thời gian quy định. Ghi thời gian từng lần tập vào bảng cuối file.
Thời lượng demo ở chung kết chưa rõ: bản chính 3 phút, có phần mở rộng 2 phút nếu được thêm giờ.
-->

# Kịch bản demo TuTin

## 1. Chuẩn bị (trước giờ lên 15 phút)

| Việc | Cách làm | Vì sao |
|---|---|---|
| Đánh thức server | Mở https://tutin.onrender.com trên điện thoại demo, đợi trang chủ hiện | Gói free của Render ngủ khi không ai dùng, lần đầu mất khoảng 30 giây |
| Làm nóng cache | Bấm lần lượt 3 ví dụ Thử nhanh trên trang chủ, đợi mỗi cái ra kết quả | Lúc demo bấm lại sẽ ra trong khoảng 1 giây |
| Kiểm món đáng ngờ | Chạy trước link món hứa chữa bệnh ⟨link⟩ một lần | Kết quả nằm trong cache 24 giờ, demo không phụ thuộc mạng |
| Xem lượt và lỗi | Mở `/quan-tri` (mật khẩu `ADMIN_SECRET`), xem các lượt vừa chạy có lỗi không | Phát hiện sớm Groq quá tải hoặc trang bán lẻ chặn |
| Mở sẵn tab dự phòng | Tab 2: video demo (file MP4 trên máy). Tab 3: link `/r/<id>` của kết quả món đáng ngờ đã chạy | Mất mạng hoặc server lỗi thì chuyển ngay |
| Màn hình | Điện thoại phản chiếu lên máy chiếu, độ sáng tối đa, tắt thông báo, bật chữ lớn trong TuTin | Giám khảo ngồi xa đọc được |

Không dùng link Shopee thật của một shop cụ thể trên màn hình chiếu nếu chưa che tên shop.

## 2. Bản chính – 3 phút

| Thời gian | Màn hình | Lời nói (gợi ý) |
|---|---|---|
| 0:00–0:20 | Trang chủ | "Cô Lan, 58 tuổi, thấy quảng cáo viên uống hạ đường huyết 1,2 triệu trên TikTok. Trước khi trả tiền, cô hỏi TuTin." |
| 0:20–1:05 | Dán link món hứa chữa bệnh → màn "TuTin đang làm" → thẻ "Đừng mua" | "TuTin tự đọc trang, tự đi tìm ở nhà bán lẻ lớn. Màn hình hiện từng bước. Đây: kết luận Đừng mua. Dấu hiệu là câu 'chữa khỏi tiểu đường', trích nguyên văn từ trang. Luật này chạy bằng code, model không bỏ được." |
| 1:05–1:30 | Kéo xuống: nguồn, nút "Soạn sẵn báo cáo shop này" → mở đơn | "Mỗi câu đều có nguồn bấm được. TuTin soạn sẵn đơn báo cáo, chỉ chỗ gửi. Cô Lan chỉ cần chép và dán." |
| 1:30–1:50 | Bấm "Gửi người thân xem" → dán vào Zalo (ảnh xem trước hiện) | "Cô gửi cho con trai một link. Dán vào Zalo là thấy ngay kết luận." |
| 1:50–2:35 | Về trang chủ, bấm ví dụ "Tai nghe không dây khoảng 300 nghìn" → thẻ kết quả | "Với hàng thật, TuTin chỉ chỗ mua rẻ hơn ở nơi uy tín, kèm giá và giờ đọc giá. Không chắc cùng phiên bản thì không gợi ý." Bấm "Canh giá giúp tôi" nếu kết luận là Cân nhắc. |
| 2:35–3:00 | Bấm ví dụ "Hỏi tư vấn: máy lọc không khí khoảng 3 triệu" → 3 lựa chọn | "Chưa có món cụ thể thì hỏi như hỏi người quen. Ba lựa chọn đúng tầm tiền, mỗi món đã kiểm người bán và giá ở nơi khác. TuTin là agent đứng về phía người mua." |

## 3. Phần mở rộng – thêm 2 phút (nếu được)

1. **Link Shopee** (30 giây): trong app Shopee bấm Chia sẻ → TuTin (đã cài như app trên Android). TuTin hỏi tên món một lần vì Shopee chặn đọc tự động. Gõ "Redmi Buds 6 Play".
2. **Nói thay gõ** (20 giây): bấm Nói, đọc "nồi chiên không dầu Philips 4 lít 2".
3. **Câu hỏi gửi shop** (20 giây): trên thẻ kết quả, chép 3 câu hỏi theo loại hàng.
4. **Trang quản trị** (30 giây): mở một lượt trong `/quan-tri`, cho xem từng vòng agent gọi công cụ gì và câu nào bị bước kiểm chứng loại.
5. **Món rẻ** (20 giây): gõ một món khoảng 50 nghìn, cho thấy TuTin kiểm nhanh hơn món đắt.

## 4. Khi có sự cố

| Sự cố | Dấu hiệu | Làm ngay |
|---|---|---|
| Server đang ngủ | Trang trắng quá 10 giây | Nói tiếp phần giới thiệu, đợi tối đa 30 giây. Quá thì chuyển video |
| Model quá tải (Groq 429) | Màn tiến trình đứng lâu ở bước viết kết luận | TuTin tự chuyển model dự phòng. Quá 45 giây thì bấm ví dụ đã có cache |
| Hết lượt hoặc chạm trần chi phí | Thông báo hết lượt | Dùng link có `?code=` của đội; món đã kiểm trong 24 giờ vẫn ra kết quả |
| Trang bán lẻ chặn | Kết quả ít nguồn hơn lúc tập | Nói thật: "trang này chặn đọc lúc này, TuTin bỏ qua và đọc nơi khác" |
| Mất mạng hội trường | Không tải được trang | Bật 4G điện thoại; vẫn không được thì chuyển video |

## 5. Video dự phòng / video nộp bài (≤ 3 phút, có phụ đề)

Quay đúng thứ tự bản chính ở mục 2 trên điện thoại thật (quay màn hình), không cắt ghép kết quả.

- Phụ đề tiếng Việt cho mọi lời nói, chữ cỡ lớn ở giữa dưới.
- Che tên shop thật và mọi thông tin cá nhân (email canh giá, số điện thoại).
- Không dùng logo, nhạc hay giao diện của MoMo.
- Màn đầu (3 giây): "TuTin – Hỏi trước khi mua". Màn cuối (5 giây): link https://tutin.onrender.com và mã QR.
- Kiểm thời lượng file ≤ 3:00 trước khi nộp.

## 6. Nhật ký tập

| Lần | Ngày | Người demo | Thời gian bản chính | Sự cố | Sửa gì |
|---|---|---|---|---|---|
| 1 | | | | | |
| 2 | | | | | |
| 3 | | | | | |
