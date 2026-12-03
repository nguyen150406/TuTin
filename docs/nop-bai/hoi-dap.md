<!--
BỘ CÂU HỎI – TRẢ LỜI cho SAA-56 (chuẩn bị chung kết). Tiêu chí xong: ít nhất 15 câu.
Mỗi câu trả lời: 1 câu chốt trước, rồi tối đa 2–3 ý. Trả lời bằng sự thật trong mã nguồn; chỗ nào chưa làm thì nói chưa làm.
Số liệu đánh giá: chỉ đọc số trong báo cáo tập giữ lại (docs/04). Ô ⟨…⟩ cập nhật sau lần chạy cuối.
-->

# Hỏi đáp chuẩn bị chung kết

## A. Báo nhầm và độ tin cậy

**1. Nếu TuTin báo "Đừng mua" một món hàng thật thì sao?**
TuTin không kết tội. Thẻ kết quả ghi "dấu hiệu" và trích nguyên văn câu trên trang làm căn cứ.
- Dấu hiệu nặng chỉ sinh từ luật cụ thể, ví dụ hứa "chữa khỏi" một bệnh có tên, hay kéo sang chuyển khoản ngoài sàn. Luật đã được soi trên 48 món thật ở Tiki để bỏ những cách viết phổ biến trên hàng thật như "hỗ trợ điều trị".
- Bộ đánh giá đo riêng chỉ số báo nhầm trên món chính hãng, ngưỡng là 0. Kết quả: ⟨…⟩.
- Người dùng luôn là người quyết định: TuTin gợi ý, không chặn.

**2. Model AI hay bịa. Sao tin được giá và link TuTin đưa ra?**
Model không được tự đưa ra giá hay link. Code kiểm từng câu trước khi hiện.
- Mọi URL phải nằm trong "sổ bằng chứng", tức là do công cụ thật sự trả về trong lượt đó.
- Giá phải khớp dữ liệu đọc được từ API hoặc có trong chữ của trang.
- Câu nào không qua thì bị bỏ, model được viết lại một lần. Vẫn thiếu thì kết luận "Chưa đủ dữ liệu".

**3. Làm sao biết "rẻ hơn ở nơi khác" là đúng cùng một món?**
Code so khớp theo dung tích, phiên bản, dung lượng, combo trước khi gợi ý (`lib/agent/match.ts`).
- Chỉ gợi ý khi chắc chắn là cùng món. Bộ đánh giá có "bẫy" (cùng tên khác phiên bản, combo 2 chai) và đo số bẫy lọt vào danh sách rẻ hơn, ngưỡng 0.

**4. TuTin khác gì hỏi ChatGPT?**
ChatGPT trả lời từ trí nhớ và có thể bịa nguồn. TuTin đi đọc dữ liệu lúc bạn hỏi và chỉ nói những gì có nguồn.
- Dấu hiệu lừa đảo do luật bằng code bắt, model không bỏ được.
- TuTin làm tiếp thay người dùng: canh giá, gửi người thân, soạn câu hỏi gửi shop, soạn đơn báo cáo.

## B. Nguồn dữ liệu

**5. TuTin lấy dữ liệu từ đâu?**
Ba nguồn: API công khai của Tiki, tìm web (Tavily), và đọc trang của nhà bán lẻ lớn.
- Danh sách nhà bán lẻ uy tín được xếp hạng sẵn trong code (`lib/tools/retailers.ts`). "Uy tín" do server xếp, không lấy từ lời model.

**6. Shopee và TikTok Shop chặn đọc tự động, vậy TuTin làm thế nào?**
TuTin không vượt rào chắn của sàn. TuTin hỏi người dùng tên món một lần rồi tìm theo tên ở nơi khác.
- Khi có quyền dùng API affiliate của sàn, dữ liệu trên sàn (giá, đánh giá, đã bán) sẽ đầy đủ hơn. Đây là lộ trình, chưa có trong bản nộp.

**7. Trang bán lẻ chặn hoặc đổi giao diện thì sao?**
TuTin tạm bỏ qua trang đó và đọc nơi khác, không treo cả lượt.
- Trang chặn: tạm nghỉ 6 giờ. Trang quá chậm: nghỉ 15 phút. Mỗi lần đọc tối đa 7 giây.
- Không nơi nào đọc được giá thì tìm trên Tiki. Kết quả vẫn ra, với ít nguồn hơn và kết luận thận trọng hơn.

**8. Đọc trang người khác như vậy có hợp pháp không?**
TuTin chỉ đọc trang công khai, đúng một lần khi người dùng hỏi, giống một người mở trình duyệt.
- Không đăng nhập, không vượt chặn, không thu thập hàng loạt. Chữ trang đã đọc chỉ giữ 24 giờ để làm bằng chứng rồi xóa.

## C. Kiếm tiền và chi phí

**9. TuTin kiếm tiền bằng cách nào?**
Hoa hồng affiliate khi người dùng mua qua link TuTin gợi ý. Sau này có gói gia đình.
- Thứ tự gợi ý không dùng dữ liệu hoa hồng, và điều này ghi rõ trên giao diện.

**10. Có hoa hồng thì TuTin còn đứng về phía người mua không?**
Có, vì xếp hạng không nhìn hoa hồng. Nơi nào rẻ nhất trong nhóm uy tín thì đứng đầu, dù không có hoa hồng.
- Nếu người mua thấy TuTin thiên vị một lần, họ sẽ không quay lại. Niềm tin là thứ duy nhất TuTin bán.

**11. Mỗi lượt kiểm tốn bao nhiêu? Lên nhiều người dùng có nổi không?**
Báo cáo đánh giá ghi khoảng ⟨0,013⟩ USD mỗi lượt theo giá trả phí của model.
- Món đã có người kiểm trong 24 giờ lấy từ cache, gần như không tốn.
- Món rẻ kiểm nhanh, ít vòng hơn món đắt.
- Có giới hạn lượt mỗi IP và trần chi phí mỗi ngày. Chạm trần thì vẫn trả kết quả đã có trong cache.
- Đổi nhà cung cấp model chỉ cần đổi biến môi trường (Groq hoặc Claude).

**12. TuTin hợp với một ví điện tử như thế nào?**
"Hỏi trước khi mua" có thể chạy ngay trước bước thanh toán, đúng lúc người dùng sắp trả tiền.
- Đây là lộ trình, không có trong bản nộp. Bản nộp không dùng logo hay giao diện của ban tổ chức.

## D. Mở rộng

**13. Bước tiếp theo là gì?**
Dữ liệu sàn qua affiliate, lịch sử giá, thử đồ lên ảnh đúng kích thước, rồi bong bóng nổi trên Android, tiện ích trình duyệt và cảnh báo cộng đồng về shop đáng ngờ.

**14. Mở rộng sang ngành hàng khác hay nước khác có khó không?**
Phần lõi không gắn với ngành hàng: đọc link, gom bằng chứng, kiểm chứng.
- Ngành hàng mới cần thêm luật dấu hiệu và bộ câu hỏi gửi shop. Nước mới cần danh sách nhà bán lẻ uy tín và luật bằng ngôn ngữ đó.

**15. Đã có websosanh, BeeCost so giá rồi, TuTin khác gì?**
Các công cụ đó tập trung vào giá. TuTin trả lời câu "có nên mua không": giá, nơi uy tín và dấu hiệu lừa đảo trong một lần hỏi, có nguồn.

## E. Người dùng và quyền riêng tư

**16. Người lớn tuổi có dùng được không?**
Một ô nhập, một nút, không đăng nhập. Có nút chữ lớn (125%), nút Nói thay vì gõ, kết luận bằng một từ có màu và biểu tượng.
- Con cháu nhận link kết quả qua Zalo, có ảnh xem trước tóm tắt kết luận.

**17. TuTin lưu gì về người dùng?**
Rất ít.
- Không ghi chữ người dùng dán vào log. IP chỉ lưu dạng băm, để đếm lượt.
- Trang chia sẻ không hiện link gốc người dùng đã dán.
- Email chỉ có khi người dùng tự bật canh giá.
- Giọng nói do trình duyệt nhận dạng, TuTin chỉ nhận chữ. Ảnh thử đồ xử lý trên máy, không gửi lên server.

**18. TuTin có an toàn khi đi đọc link người dùng dán vào không?**
Có. Công cụ đọc trang chặn mọi địa chỉ nội bộ (localhost, mạng LAN, metadata đám mây) trước khi kết nối, giới hạn kích thước và thời gian đọc.

## F. Kỹ thuật và đánh giá

**19. Đánh giá được đo thế nào?**
⟨n⟩ món thật có nhãn kỳ vọng, chia tập phát triển và tập giữ lại. Tập giữ lại không ai xem trong lúc chỉnh prompt.
- Đo: kết luận đúng, bắt lừa đảo, báo nhầm, câu có nguồn, link sống, bẫy so khớp, độ trễ, chi phí.
- Ai cũng chạy lại được bằng `pnpm eval --split holdout`.

**20. Vì sao agent lại có nhiều bước làm bằng code mà không để model tự làm hết?**
Những bước cần đúng tuyệt đối (giá, link, dấu hiệu lừa đảo, xếp hạng uy tín) làm bằng code thì kiểm được và lặp lại được.
- Model làm phần cần hiểu ngôn ngữ: chọn công cụ khi thiếu dữ liệu, viết lý do dễ hiểu. Kết quả nhanh hơn, rẻ hơn và không bịa.

**21. Hệ thống có chịu được giám khảo dùng cùng lúc không?**
Mỗi lượt chạy nền trên server. Đóng tab hay mất mạng thì lượt vẫn chạy và kết quả hiện khi mở lại.
- Model quá tải thì tự chuyển model dự phòng. Món giống nhau dùng chung cache.
- Giới hạn của gói free: server ngủ khi không ai dùng (lần đầu mất khoảng 30 giây) và hạn mức token của model. Đội trực uptime trong thời gian chấm.

## G. Trợ lý trong sàn (Chợ Mẫu)

**22. Chợ Mẫu là sàn thật hay giả? Sao không làm thẳng trên sàn thật?**
Sàn mô phỏng, ghi rõ trên mọi trang: hàng là dữ liệu thật lấy từ Tiki (781 món, có ghi nguồn), shop hư cấu, không trừ tiền, không giao hàng. Sàn thật không cho bên thứ ba đặt đơn hay gửi trả hàng thay người mua, nên Chợ Mẫu có API riêng để giám khảo thấy trọn luồng: soạn giỏ → đặt → theo dõi → trả hàng. Khi có đối tác, TuTin nối vào API của sàn đó.

**23. Soạn giỏ có tốn nhiều token không? Model có làm sai tổng tiền không?**
23 mẫu nhu cầu thường gặp (cắm trại, vào lớp 1, nuôi mèo, đau lưng, chống muỗi, đi đám cưới…) và quà tặng theo người nhận chạy bằng luật, 0 token. Nhu cầu chưa có mẫu mới gọi model lớn (≈3.300 token) và model chỉ lập danh sách "cần gì". Chọn món, cộng tiền, tối ưu cho vừa ngân sách đều do code (quy hoạch động), nên tổng không bao giờ sai và không vượt ngân sách. Trên 42 câu thử: 98% câu 0 token, trung bình ≈19 token mỗi câu. Bộ 42 câu là bộ cố định dùng khi phát triển, nên câu lạ ngoài đời sẽ gọi model nhiều hơn; chi phí vẫn bị chặn bởi bộ nhớ đệm và trần chi phí mỗi ngày.

**24. TuTin có tự đặt hàng, tự chuyển tiền không?**
Không. Việc hoàn tác được (tìm, bỏ vào giỏ, mở trang) TuTin làm luôn. Đặt đơn, gửi trả hàng, chuyển tiền luôn dừng ở một phiếu soạn sẵn để người dùng bấm.

**25. Chọn size theo số đo có chính xác không? Số đo lưu ở đâu?**
TuTin ưu tiên bảng size chính shop ghi trong phân loại ("L (60–70kg)"), không có thì dùng bảng chuẩn theo giới tính, và luôn nói lý do để người dùng tự kiểm. Hồ sơ, số đo, ngân sách chỉ lưu trong trình duyệt, gửi kèm từng câu hỏi; server không lưu.

**26. Sàn không có món người dùng cần thì sao?**
TuTin nói thật: "Chợ Mẫu chưa bán đồ chơi cho mèo", trong giỏ thì ghi "chưa có" cho chỗ đó, không thay bằng món lạc đề.
