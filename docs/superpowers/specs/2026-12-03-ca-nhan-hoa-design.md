# Cá nhân hóa bên người mua: Hồ sơ, Ngân sách, tư vấn theo nhu cầu (F6)

Ngày: 03/12/2026 · Người duyệt: chủ dự án ("Cá nhân hóa trước", "Nút Tôi đã mua + tự thêm").

## Vì sao

Ở giai đoạn 1, trang Hồ sơ (`/ho-so`) và Ngân sách (`/ngan-sach`) bị gỡ cùng Chợ Mẫu, vì chi tiêu khi đó tính từ đơn
hàng giả lập. Chủ dự án hỏi "chức năng cá nhân hóa đâu", "ngân sách đâu": hai phần này là điểm khác biệt của bên mua,
phải có lại, và phải gắn vào luồng kiểm hàng thật (không còn đơn giả).

## Mục tiêu

1. **Hồ sơ của tôi** (`/ho-so`): giới tính, năm sinh, số đo (cao, nặng, chân, ngực, eo, mông), kiểu mặc, sở thích.
   Xem trước "áo size L, giày size 41". Công tắc "Dùng hồ sơ khi tư vấn" (mặc định bật, ghi rõ gửi gì).
2. **Ngân sách** (`/ngan-sach`): hạn mức tháng, ngưỡng nhắc (mặc định 80%), đã chi / còn lại / mỗi ngày còn chi được /
   dự đoán cả tháng, nhận xét ngắn, danh sách khoản đã mua (xóa được), ô tự thêm khoản mua ở chỗ khác, các tháng trước.
3. **Trang kết quả** (thẩm định): thẻ "Cho bạn":
   - Ngân sách: "Món này 297.000 đ · tháng 12 còn 1.250.000 đ", báo khi mua sẽ vượt / chạm ngưỡng nhắc.
   - Nút **"Tôi đã mua món này"** (giá điền sẵn, sửa được) ghi vào chi tiêu; đã ghi thì hiện "Đã ghi · Bỏ ghi".
   - Quần áo / giày: size gợi ý từ hồ sơ, nói rõ căn cứ, nhắc so với bảng size của shop. Chưa có số đo → mời thêm.
4. **F6 tư vấn theo nhu cầu** (nâng chế độ `tu_van`):
   - Chưa nói ngân sách → hỏi "Bạn định chi khoảng bao nhiêu?" với 3 mức giá lấy từ giá thật trên Tiki của loại hàng đó;
     trình duyệt thêm lựa chọn "Trong ngân sách tháng còn lại" nếu đã đặt ngân sách.
   - Nhu cầu quá chung → hỏi thêm một câu dùng để làm gì (model gợi ý 3 lựa chọn). Tối đa 2 câu hỏi.
   - Hồ sơ (nếu bật) gửi kèm, chỉ dùng ở bước chọn món; mỗi lựa chọn hiện "vừa / vượt ngân sách tháng".
5. **Lối vào**: thẻ "Của bạn" ở trang chủ (Ngân sách, Hồ sơ), và mục "Trên máy này" ở trang Tài khoản (cả khi chưa đăng nhập).

## Tuyệt đối tránh

- Lưu hồ sơ / ngân sách / khoản đã mua lên máy chủ. Tất cả nằm trong localStorage.
- Đưa hồ sơ vào kết quả được lưu hoặc chia sẻ (`/r/[id]`), hay vào log. Hồ sơ chỉ vào lời nhắc của bước chọn món,
  dựng từ dữ liệu đã kiểm (số và lựa chọn cố định), không phải chữ tự do.
- Bắt đăng nhập để dùng Hồ sơ hay Ngân sách.

## Cách làm (đã chọn)

- Chi tiêu: nút "Tôi đã mua" trên kết quả + tự thêm trên trang Ngân sách (đã chọn). Phương án khác: chỉ nhập tay
  (thiếu liền mạch); lưu theo tài khoản (trái quy tắc không lưu hồ sơ trên máy chủ).
- Thứ tự: đợt này Hồ sơ + Ngân sách + F6; sau đó F5 + F8; rồi F3.

## Quyết định của người làm

- Bỏ hạn mức theo danh mục của bản cũ: danh mục của kết quả kiểm chỉ có 6 nhóm (quần áo, giày…), không đủ dùng.
- Mỗi khoản mua: tên, giá, ngày, (id lượt kiểm, link nếu có). Giữ tối đa 300 khoản, 13 tháng.
- Size trên kết quả dùng bảng size phổ biến (dữ liệu kiểm chưa có bảng size của shop); giới tính theo tên món nếu có.
- Hồ sơ gửi kèm chỉ khi câu nhập là câu tư vấn (trình duyệt dùng cùng hàm nhận diện với máy chủ).
