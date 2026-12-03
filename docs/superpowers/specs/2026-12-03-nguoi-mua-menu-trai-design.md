# Người mua: menu trái như Kênh người bán + ảnh sản phẩm trong gợi ý

Ngày 03/12/2026 · Chủ dự án duyệt phương án A trong hội thoại ("cái kia tôi chọn A") và thêm yêu cầu ảnh sản phẩm.

## Vì sao

Chủ dự án thấy Kênh người bán (menu dọc chia nhóm, mỗi mục một trang có tiêu đề + mô tả) cho người dùng biết ngay app có
những tính năng gì, trực quan và đẹp. Trang Người mua hiện chỉ có một dải tiêu đề lớn và ô nhập với 3 tab (Mua hàng ·
Chuyển tiền · Đổi trả); Hồ sơ, Ngân sách, Người thân, Lịch sử kiểm nằm ở trang riêng nên khó thấy. Phần gợi ý sản phẩm
(tư vấn) chỉ có chữ, khó hình dung món hàng.

## Mục tiêu

1. Mọi trang Người mua dùng một khung: đầu trang chung (AppHeader, có công tắc Người mua | Người bán) + menu trái chia nhóm
   + vùng nội dung. Mỗi mục có tiêu đề và một dòng mô tả như bên bán.
   - **Mua hàng:** Kiểm một món · Tư vấn mua sắm (nhãn AI)
   - **An toàn:** Trước khi chuyển tiền · Đổi trả, khiếu nại · Người thân (chỉ khi máy chủ gửi được email)
   - **Của tôi:** Hồ sơ · Ngân sách · Đã kiểm (trang Tài khoản)
2. Tiến trình, câu hỏi lại, thẻ kết quả, màn lỗi hiện trong vùng nội dung; menu trái vẫn còn.
3. Điện thoại / máy tính bảng: menu thành dải nút cuộn ngang dính dưới đầu trang (như bên bán). Kiểm ở 390px và khi bật
   Chữ lớn.
4. Ảnh sản phẩm: mỗi lựa chọn trong kết quả tư vấn có ảnh món hàng; thẻ kết quả kiểm một món có ảnh khi đã có
   (`product.image_urls`). Không có ảnh thì không chừa ô trống.

## Không làm

- Không thêm khung chat Trợ lý AI bên phải (phương án B).
- Không đổi logic kiểm / tư vấn / bảo vệ, không thêm tính năng mới. "Canh giá" không thành mục menu vì chưa có trang danh
  sách món đang canh; vẫn nằm trong thẻ kết quả.
- Không đổi Kênh người bán.

## Ràng buộc

- Giữ bảng màu xanh hiện có (DESIGN.md), chữ to cho người lớn tuổi, vùng chạm ≥ 48px, không thương hiệu MoMo.
- Link cũ vẫn chạy: `/`, `/?q=…`, `/ho-so`, `/ngan-sach`, `/nguoi-than`, `/tai-khoan`, `/r/[id]`. Nút quay lại của trình
  duyệt đưa về mục trước.
- Ảnh chỉ lấy URL do công cụ trả về (Tiki API, trang đã đọc), không lấy URL model viết; chỉ `https`. Hiển thị bằng
  `<img>` thường, `referrerPolicy="no-referrer"`, `loading="lazy"`, có `alt` là tên món; ảnh lỗi thì ẩn. Không lưu ảnh.
- Lời báo gửi nội dung cho Google Gemini giữ nguyên ở các form.

## Phương án đã cân nhắc

- **A (chọn):** menu trái + vùng nội dung, ô hỏi AI ở giữa. Một chỗ để gõ, ít rối cho người lớn tuổi; chủ yếu sắp xếp
  lại thành phần đang chạy nên ít rủi ro lỗi trước ngày chấm.
- **B:** giống hệt bên bán, thêm khung chat bên phải. Đồng bộ hơn nhưng hai chỗ để gõ và khung chat là code mới.

## Để người dựng tự quyết

Cách chọn mục trên `/` (tham số URL hay đường dẫn riêng), cấu trúc component, icon cho từng mục, bố cục ảnh trên thẻ.
