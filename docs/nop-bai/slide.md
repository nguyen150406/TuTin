<!--
NỘI DUNG SLIDE cho SAA-52 (≤ 10 trang, xuất PDF). Slide bị khóa sau khi nộp và dùng lại ở chung kết.
- Bản dựng sẵn (Artifact, xuất được PDF / PPTX): https://claude.ai/artifact/VNRNBDSu3nuRyevZ1nsbGs – file này là bản chữ để duyệt.
- Mỗi "## Trang N" là một trang. Chữ in đậm là tiêu đề trên slide; "Ghi chú người nói" không đưa lên slide.
- Số liệu vấn đề (trang 2) đã mở lại bài gốc ngày 30/11/2026, trích đúng câu trong bài.
- Số liệu trang 7 và 9 đo bằng `pnpm test:live scripts/live/tro-ly.live.ts` (42 câu, model thật) và `pnpm test` ngày 03/12/2026.
- Không dùng logo, màu nhận diện hay ảnh chụp giao diện MoMo. Ảnh chụp là Chợ Mẫu (sàn mô phỏng, shop hư cấu).
- Ô ⟨…⟩ phải thay trước khi khóa. Cả đội duyệt trước khi khóa (tiêu chí xong của SAA-52).
-->

# Slide TuTin – nội dung từng trang

## Trang 1 – Bìa

**TuTin – Trợ lý mua sắm làm trọn việc cho người mua**

Nói nhu cầu và ngân sách. TuTin tìm hàng, soạn cả giỏ, chọn size theo số đo, soạn phiếu đặt hàng, theo dõi đơn và lo đổi trả – bạn chỉ bấm xác nhận.

- Chủ đề: Trợ lý AI · Thương mại điện tử
- Dùng thử: https://tutin.onrender.com
- Tên đội, thành viên: ⟨…⟩
- Ảnh: trang chủ Chợ Mẫu trên điện thoại.

> Ghi chú người nói: "Trước khi trả tiền cho một món hàng online, bạn có ai đứng về phía mình không?"

## Trang 2 – Vấn đề

**Mua online, người mua vẫn tự xoay xở**

1. **Tự gom từng món** – đi cắm trại, con vào lớp 1, quà cho mẹ: tự nghĩ cần gì, tự tìm, tự so giá cho vừa túi tiền.
2. **Trợ lý trên sàn là của bên bán** – ví dụ Lazzie của Lazada (2024). Chưa có ai đứng về phía người mua từ lúc chọn tới lúc đổi trả.
3. **Giao sai, khó trả, bị lừa** – TMĐT dẫn đầu khiếu nại năm 2025: 191/896 vụ (21,3%). 49% người trên 55 tuổi từng gặp lừa đảo online.

Dải kết: TuTin lấp cả ba khoảng trống – một trợ lý đứng về phía người mua.

Nguồn (in nhỏ): Ủy ban Cạnh tranh Quốc gia qua báo Công Thương; khảo sát Google 2024 qua VietNamNet; The Star 29/10/2024.

## Trang 3 – Giải pháp

**Một câu nói. TuTin làm từ đầu đến cuối.**

Hiểu nhu cầu → Soạn giỏ trong ngân sách → Chọn size theo số đo → Phiếu đặt hàng, mã lợi nhất → Theo dõi đơn → Đổi trả, chặn chuyển khoản lạ.

- **Tự làm ngay:** tìm hàng, soạn giỏ, bỏ vào giỏ, mở trang – việc hoàn tác được thì làm luôn rồi báo.
- **Chờ bạn bấm:** đặt đơn, gửi yêu cầu trả hàng, chuyển tiền – TuTin soạn sẵn, bạn xác nhận.

Chạy trong Chợ Mẫu – sàn mô phỏng 781 món (ảnh, giá từ Tiki 03/12/2026), 27 danh mục, shop hư cấu, không thanh toán thật.

## Trang 4 – Soạn giỏ theo nhu cầu

**Một câu nhu cầu, cả giỏ vừa túi tiền**

"Soạn giỏ đi cắm trại 2 người dưới 1,5 triệu" → 6 món · 1.211.000đ, kèm phương án rẻ hơn và tốt hơn.

1. **Lên kế hoạch:** 23 mẫu nhu cầu và quà tặng chạy bằng luật; nhu cầu lạ mới gọi model, chỉ được chọn món sàn có thật.
2. **Lọc ứng viên:** 8 món mỗi chỗ trong giỏ, chấm độ khớp × chất lượng, loại phụ kiện lạc đề.
3. **Tối ưu bằng code:** bài toán cái túi, không vượt ngân sách, món "cần có" được ưu tiên.
4. **Nói thật:** món nào sàn chưa bán thì ghi "chưa có", không thay bừa.

Ảnh: giỏ cắm trại TuTin soạn.

> Ghi chú người nói: model không tự cộng tiền. Model chỉ lên danh sách "cần gì"; chọn món và cộng tiền do code làm.

## Trang 5 – Cá nhân hóa

**Hiểu người mua, giữ ví giúp người mua**

- **Size theo số đo:** lưu chiều cao, cân nặng, số đo một lần; TuTin đọc bảng size của shop như "L (60–70kg)", chọn sẵn và nói vì sao.
- **Hợp tuổi, giới tính:** hồ sơ nam không bị gợi ý áo nữ; mua cho bé, cho mèo con thì lọc đúng lứa tuổi; mục "Dành cho bạn" theo hồ sơ.
- **Ngân sách cá nhân:** hạn mức tháng và từng danh mục; giỏ và trang thanh toán báo trước nếu đơn làm vượt mức.

Hồ sơ và ngân sách ở trên máy người dùng; máy chủ không lưu. Ảnh: gợi ý size, trang ngân sách.

## Trang 6 – Làm trọn việc

**Ra lệnh một câu, TuTin làm tới bước cuối**

| Bạn nói | TuTin làm | Bạn chỉ cần |
|---|---|---|
| "mua ngay tai nghe rẻ nhất dưới 300k" | Tìm, chọn món khớp nhất, soạn phiếu đặt hàng kèm mã giảm lợi nhất | Bấm đặt hàng |
| "đặt luôn giỏ này" | Biến cả giỏ vừa soạn thành phiếu đặt hàng | Bấm đặt hàng |
| "bỏ món đắt nhất trong giỏ", "đổi áo trong giỏ sang size L" | Sửa giỏ ngay, báo lại giỏ mới | Không cần gì |
| "đơn của tôi tới đâu rồi" | Báo trạng thái từng đơn, mở trang theo dõi | Không cần gì |
| "CM24051 giao sai màu" | Kiểm tra còn hạn trả, điền sẵn lý do và cách hoàn tiền | Bấm gửi yêu cầu |
| "shop bảo chuyển khoản trước" | Cảnh báo dấu hiệu lừa, chỉ cách trả tiền trong sàn – không cần model | Không chuyển |

Ảnh: phiếu trả hàng TuTin điền sẵn.

## Trang 7 – Kiến trúc tiết kiệm

**Luật trước, model sau: chỉ tốn token khi cần**

| Tầng | Tỉ lệ câu (42 câu thử) | Chi phí | Thời gian |
|---|---|---|---|
| Luật | 98% | 0 token | trung vị ≈50 ms |
| Model nhỏ (gpt-oss-20b) | ≈2% | ≈800 token | ≈0,6 giây |
| Model lớn (gpt-oss-120b) | 0/42 (chỉ khi nhu cầu chưa có mẫu) | ≈3.300 token | ≈3,2 giây, thêm một vòng sửa bằng tên món thật |

Model không viết con số: giá, tổng tiền, phí giao do code tính. Bộ nhớ đệm 6 giờ, model dự phòng khi quá tải, trần chi phí mỗi ngày.

## Trang 8 – An toàn và minh bạch

**Làm hộ mọi việc, trừ quyết định trả tiền**

Không tự trả tiền · Không bịa con số · Nói thật khi thiếu · Soi chuyển khoản (không cần model) · Đổi trả có căn cứ (hạn trả của đơn, chính sách sàn, Luật Bảo vệ quyền lợi người tiêu dùng 19/2023/QH15) · Dữ liệu ở trên máy.

## Trang 9 – Kết quả đo được

**Thử trên 42 câu thật, 9 loại việc**

| Chỉ số | Kết quả |
|---|---|
| Câu xử lý bằng luật, 0 token | 98% (41/42) |
| Token trung bình mỗi câu | ≈19 |
| Giỏ soạn ra nằm trong ngân sách | 14/14 |
| Thời gian trung vị | ≈50 ms (luật), 0,6–3,2 giây (khi cần model) |
| Kiểm thử tự động | 521, tất cả đạt |
| Bước thử như người dùng thật (điện thoại + máy tính) | 44/44, 0 lỗi JS |

9 loại việc: tìm hàng, soạn giỏ, hỏi đáp, đơn hàng, ngân sách, size, chuyển tiền, ra lệnh, trò chuyện.

## Trang 10 – Mô hình và lộ trình

**Trợ lý đứng ngay trước bước trả tiền**

- **Hoa hồng từ sàn đối tác** qua chương trình liên kết; xếp hạng món không dùng dữ liệu hoa hồng.
- **Chi phí chạy thấp:** 98% câu không tốn token, bộ nhớ đệm, trần chi phí mỗi ngày.
- **Hợp với ví điện tử:** TuTin chạy ngay trước bước thanh toán.

| Đã có | Tiếp theo | Sau đó |
|---|---|---|
| Chợ Mẫu, soạn giỏ, size theo số đo, ngân sách, đơn và đổi trả qua chat | Liên kết sàn thật, lịch sử giá, nhắc mua lại đồ dùng hết | Gói gia đình, tiện ích trình duyệt, cảnh báo lừa đảo từ cộng đồng |

Cảm ơn! Dùng thử: https://tutin.onrender.com
