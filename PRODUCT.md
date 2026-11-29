# Product

<!-- impeccable:product-schema 1 -->

<!-- Viết 30/11/2026 từ docs/01, docs/03 và yêu cầu của chủ dự án ("giao diện đẹp, chuyên nghiệp"), không qua phỏng vấn riêng. Mục nào chưa xác nhận ghi rõ "(suy ra)". -->

## Platform

web

## Users

Người mua hàng online ở Việt Nam đang phân vân một món trên Shopee, TikTok Shop, Lazada, Tiki hoặc trang bán lẻ. Thường mở trên điện thoại, ngay lúc đang xem món hàng. Một nhóm quan trọng là người lớn tuổi và con cháu kiểm giúp họ (nút "Gửi người thân xem"). Ban giám khảo MoMo Tech Contest 2026 dùng thử qua link có mã riêng.

## Product Purpose

Dán link hoặc gõ tên món, TuTin trả lời trong khoảng 10–20 giây: nên mua, cân nhắc, đừng mua hay chưa đủ dữ liệu, kèm tối đa 3 lý do có nguồn, chỗ mua uy tín rẻ hơn và dấu hiệu lừa đảo. Thành công là người dùng quyết định nhanh hơn và không mua phải hàng lừa.

## Positioning

Agent đứng về phía người mua, không phải người bán: tự đọc trang, so giá ở nhà bán lẻ lớn, soi dấu hiệu lừa đảo bằng luật cố định, rồi kiểm lại từng câu bằng code. Câu nào không có nguồn thì bỏ. Thiếu bằng chứng thì nói "chưa đủ dữ liệu", không đoán.

## Capabilities and Constraints

- Kiểm tra một món (link hoặc tên), hỏi tên khi link không lộ tên, trang chia sẻ `/r/[id]` có ảnh xem trước, canh giá qua email.
- Không đọc trang Shopee / TikTok (D30). Chỉ gợi ý người bán mức 1–3.
- Module Thử đồ (TryOn) do thành viên B làm, gắn vào thẻ kết quả qua `TryOnEntry`.

## Brand Commitments

- Tên: TuTin. Giọng văn: tiếng Việt thường ngày, ngắn, không thuật ngữ kỹ thuật, gọi "dấu hiệu" chứ không kết tội shop.
- Không dùng thương hiệu hay màu của MoMo.

## Evidence on Hand

Kết quả bộ đánh giá trong `eval/` (nhãn còn nháp). Chưa có lời chứng thực, khách hàng hay số liệu người dùng; không được bịa.

## Product Principles

1. Có nguồn hoặc không nói.
2. Kết luận trước, chi tiết sau.
3. Dễ đọc cho người lớn tuổi: chữ to, tương phản cao, nút lớn (suy ra từ docs/03).
4. Mọi lỗi đều có bước tiếp theo.

## Accessibility & Inclusion

Chữ thân bài ≥ 18px, nút ≥ 48px, tương phản ≥ 4,5:1, nút "Chữ lớn" 125%, màu kết luận luôn có chữ và biểu tượng đi kèm (docs/03 mục 6).
