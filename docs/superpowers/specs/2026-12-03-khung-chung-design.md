# Khung chung cho hai chế độ Người mua | Người bán

Ngày: 03/12/2026 · Người duyệt: chủ dự án (chọn phương án A, "gom 4 nhóm + chữ to hơn", "cả 5 vấn đề P0–P1").
Nguồn: bài đánh giá giao diện 03/12 (`.impeccable/critique/2026-12-03T10-35-36Z__app.md`, 25/40), góp ý của chủ dự án:
"cùng là người mua và bán trong một trang mà bên bán lại có đăng nhập bên kia thì không… phân bố lại đi".

## Vì sao

Hai chế độ đặt ngang hàng bằng một công tắc nên người xem coi là một app, nhưng hai bên khác nhau ở mọi thứ:
đầu trang (3 kiểu), đăng nhập (chỉ bên bán), nút Chữ lớn (chỉ bên mua), cỡ chữ (bên bán 12–14px), bộ icon.
Bên mua còn có hai thanh chọn kiểu viên thuốc chồng nhau; bên bán có 10 tab trên một hàng và lộ tên biến cấu hình.

## Mục tiêu

1. **Một đầu trang cho mọi trang** (`AppHeader`): Logo · công tắc Mua | Bán · Chữ lớn · nút tài khoản.
   Chữ lớn dùng chung một lựa chọn (localStorage `tutin:chu-lon`, phóng cỡ chữ gốc 125%) cho cả hai bên.
2. **Một tài khoản TuTin** (giữ bảng `ban_hang_accounts`, không đổi tên). Đăng ký chỉ cần email + mật khẩu,
   tên shop tùy chọn (mặc định lấy từ email). Cùng một khung đăng nhập ở cả hai bên.
   - Bên mua: không bắt đăng nhập. Đã đăng nhập thì món đã kiểm được gắn vào tài khoản (bảng mới `account_checks`),
     xem ở `/da-kiem`, xóa được. Ảnh chụp và câu hỏi tiếp vẫn không lưu.
   - Bên bán: cần đăng nhập hoặc "Dùng thử shop mẫu".
3. **Bên mua**: ba việc Mua hàng / Chuyển tiền / Đổi trả thành tab gắn ở đầu thẻ nhập (khác kiểu công tắc chế độ).
4. **Bên bán**: 10 mục gom thành Hôm nay · Bán hàng · Tiền · Kho · Trợ lý. Điện thoại: thanh dưới; máy tính: thanh trái.
   Mặc định mở Hôm nay. Mục con là chip trong nhóm. Bỏ thẻ tên shop to (3 tầng đầu trang còn 1).
   Chữ tăng một bậc (12→14px, 14→16px). Bảng so sánh sàn thành thẻ trên điện thoại.
5. **Không lộ cấu hình, không lối cụt**: không in tên biến môi trường (MoMo); ẩn lối vào Người thân khi máy chủ chưa bật email.

## Không làm lần này

- Canh giá gắn theo tài khoản (vẫn theo email như cũ).
- Các mục lặt vặt P2/P3 (nút Kiểm tra xuống dòng, chữ "AI", chân trang, PRODUCT.md).
- Đổi tên "Thu tiền MoMo" (chờ chủ dự án quyết).

## Tuyệt đối tránh

- Bắt người mua đăng nhập mới kiểm được.
- Lưu ảnh chụp, câu hỏi tiếp hay chữ người dùng vào log.
- Đổi tên bảng DB hay định danh `momo`.

## Cách làm (đã chọn A)

Phương án đã cân nhắc: A một tài khoản, hai không gian, chung khung (chọn); B tách hẳn hai sản phẩm (giám khảo khó thấy
một sản phẩm); C hỏi vai trò lần đầu (thêm bước trước khi kiểm, hỏng lời hứa 10 giây).

## Quyết định của người làm

- Trợ lý là mục thứ 5 trên thanh điều hướng (không làm nút nổi) vì là tính năng chính của bên bán; các nhóm vẫn có ô hỏi
  dẫn sang Trợ lý.
- Món đã kiểm chỉ gắn khi đã đăng nhập lúc bấm Kiểm tra; không gắn ngược các lượt trước đó.
