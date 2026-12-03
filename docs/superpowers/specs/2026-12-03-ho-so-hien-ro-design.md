# Cho thấy hồ sơ được dùng khi tư vấn

Ngày 03/12/2026 · Thay đổi nhỏ. Chủ dự án hỏi "cập nhật hồ sơ rồi làm sao biết nó kiếm sản phẩm theo đó" và duyệt đề xuất ("làm đi").

## Vì sao

Hồ sơ đã được dùng khi tư vấn: giới tính thêm vào câu tìm hàng mặc, phần tóm tắt hồ sơ đưa cho AI ở bước chọn món. Nhưng
người dùng chỉ thấy một dòng chung "Đã chọn theo hồ sơ của bạn", không biết TuTin dùng gì. Họ không tự kiểm chứng được.

## Làm

1. **Trên ô hỏi của mục Tư vấn** có một dòng trạng thái hồ sơ:
   - Đang dùng: "Đang dùng hồ sơ: nữ · cao 1m58 · thích mặc rộng", kèm link Sửa (/ho-so).
   - Chưa có hồ sơ: "Chưa có hồ sơ. Thêm vài số đo để TuTin chọn đúng size, đúng gu", kèm link Thêm hồ sơ.
   - Công tắc "Dùng hồ sơ khi tư vấn" đang tắt: "Đang tắt dùng hồ sơ khi tư vấn", kèm nút Bật lại.
2. **Kết quả tư vấn:** dòng chung đổi thành "Đã chọn theo hồ sơ: <tóm tắt ngắn>" (vẫn ghi "gửi kèm câu hỏi, không lưu").
3. **Mỗi lựa chọn là quần áo / giày:** thêm "Size gợi ý cho bạn: M". Tính trên máy bằng `sizeForProduct`, giống thẻ kiểm một món.

Tóm tắt ngắn gồm: giới tính · tuổi · chiều cao · "có số đo" (khi có cân nặng hoặc số đo) · kiểu mặc · tối đa 2 sở thích.
Không liệt kê từng số đo trên màn hình.

## Không làm

Không đổi cách tìm, cách chọn món, hay dữ liệu gửi máy chủ.

## Ràng buộc

- Size và tóm tắt dùng đúng hồ sơ đã gửi kèm lượt tư vấn đó. Công tắc tắt thì không có dòng "Đã chọn theo", cũng không có size.
- Chữ to, vùng chạm ≥ 48px.
- Dòng trạng thái chỉ hiện sau khi trang chạy JS (hồ sơ nằm trong localStorage), để không nháy sai trạng thái.

## Phương án đã cân nhắc

- **Chọn:** chỉ sửa giao diện, dùng các hàm có sẵn (`profileSummary`, `sizeForProduct`, `usePersonalize`).
- **Bỏ:** thêm lý do "hợp hồ sơ vì…" cho từng món. Việc này cần AI viết lý do, tức là đổi logic tư vấn, và có rủi ro bịa.
