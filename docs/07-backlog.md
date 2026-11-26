# 07 · Backlog – TuTin (bản đã đưa lên Jira SAA)

Project: TuTin · Loại: Scrum · Issue type: Epic + Task
Sprint 1: 26/11 – 29/11 · Sprint 2: 30/11 – 03/12 (nộp bài) · Sprint 3: 04/12 – 11/12 (chỉ khi vào top 5)
Vai trò: [AI] agent & phân tích · [BE] backend & dữ liệu · [FE] giao diện · [PM] sản phẩm & hồ sơ
Ưu tiên: Highest = bắt buộc cho demo · High = nên có · Medium = làm nếu kịp · Low = để backlog
SP = story point (1, 2, 3, 5)

## Tính "agent" của TuTin
Vòng lặp: Hiểu nhu cầu → Lập kế hoạch → Gọi công cụ → Tự kiểm chứng → Kết luận → Hành động thay người dùng
1. Tự lập kế hoạch và tự chọn công cụ (sàn nào, tìm gì, đọc trang nào), không theo kịch bản cố định
2. Hỏi lại khi thiếu thông tin (mua cho ai, ngân sách, dùng làm gì)
3. Tự kiểm chứng: loại mọi giá/nhận định không có nguồn
4. Tự chọn độ sâu kiểm tra theo giá trị món hàng
5. Hành động thay người dùng: canh giá và báo khi có giá tốt, soạn sẵn câu hỏi cho shop, gửi kết quả cho người thân, dẫn thẳng tới nơi mua tốt nhất
6. Minh bạch: người dùng thấy agent đang làm bước nào, dựa trên nguồn nào

---

## EPIC 1 – Nền tảng & nguồn dữ liệu
| # | Task | Tiêu chí xong | Vai trò | Ưu tiên | SP | Sprint |
|---|---|---|---|---|---|---|
| 1.1 | Đăng ký Shopee Affiliate và Accesstrade publisher | Đã nộp đơn; key lưu trong trình quản lý mật khẩu chung | PM | Highest | 1 | 1 |
| 1.2 | Spike nguồn dữ liệu: thử 10 link thật (Shopee, TikTok Shop, Lazada, Tiki) và Google Shopping VN | Bảng "mỗi nguồn lấy được gì / độ trễ / giới hạn"; chốt nguồn chính và dự phòng | AI | Highest | 3 | 1 |
| 1.3 | Khởi tạo repo Next.js + TypeScript + Tailwind, lint, deploy staging ngay ngày đầu | Link staging chạy; mỗi lần push lên main tự deploy | BE | Highest | 2 | 1 |
| 1.4 | Cơ sở dữ liệu Postgres: bảng kết quả kiểm tra (cache), canh giá, nhật ký agent | Migration chạy được; có script reset | BE | High | 2 | 1 |
| 1.5 | Bộ đánh giá: 30 sản phẩm thật (điện tử, mỹ phẩm, thực phẩm chức năng, gia dụng) kèm kết quả kỳ vọng | File dữ liệu có nguồn; có ít nhất 5 món có dấu hiệu lừa đảo / review ảo | PM | High | 3 | 1 |

## EPIC 2 – Công cụ của agent
| # | Task | Tiêu chí xong | Vai trò | Ưu tiên | SP | Sprint |
|---|---|---|---|---|---|---|
| 2.1 | Tool đọc link: nhận link Shopee / TikTok / Lazada / Tiki (cả link rút gọn) → sàn, mã sản phẩm, tên | Đúng với 10 link của spike 1.2 | BE | Highest | 2 | 1 |
| 2.2 | Tool Tiki: thông tin sản phẩm + review | Trả giá, điểm, danh sách review có ngày | BE | High | 2 | 1 |
| 2.3 | Tool Shopee (Affiliate API): tìm theo từ khóa / mã sản phẩm | Trả giá, điểm, số đã bán, shop Mall hay không. Phụ thuộc 1.1 | BE | High | 3 | 1 |
| 2.4 | Tool TikTok Shop (Accesstrade): tìm theo từ khóa | Trả giá, số đã bán, link. Phụ thuộc 1.1 | BE | High | 3 | 1 |
| 2.5 | Tool tìm kiếm và đọc trang web, ưu tiên danh sách web chính hãng (Điện Máy Xanh, FPT Shop, CellphoneS, Hasaki, Long Châu…) | Lấy được giá kèm link nguồn và thời điểm | AI | Highest | 2 | 1 |
| 2.6 | Tool tìm review độc lập: YouTube, Tinhte, VOZ, báo | Trả tối đa 5 nguồn kèm tóm tắt khen/chê | AI | High | 3 | 1 |
| 2.7 | So khớp "cùng một món" giữa các nơi bán (mẫu, phiên bản, dung tích, combo) | Đúng ≥ 80% trên bộ đánh giá 1.5 | AI | Highest | 5 | 1 |

## EPIC 3 – Bộ não agent
| # | Task | Tiêu chí xong | Vai trò | Ưu tiên | SP | Sprint |
|---|---|---|---|---|---|---|
| 3.1 | Vòng lặp agent: Claude tool use, lập kế hoạch trước khi hành động, giới hạn số bước và thời gian | Chạy hết bộ đánh giá không treo; mỗi lượt ≤ 45 giây | AI | Highest | 5 | 1 |
| 3.2 | Hỏi lại khi thiếu thông tin (tối đa 1 câu, kèm gợi ý trả lời nhanh) | Câu mơ hồ → hỏi đúng 1 câu; câu đủ ý → không hỏi | AI | High | 2 | 1 |
| 3.3 | Bước tự kiểm chứng: loại giá/nhận định không có nguồn; giá rẻ hơn phải đối chiếu được | 0 giá không có link trên bộ đánh giá | AI | Highest | 3 | 1 |
| 3.4 | Tự chọn độ sâu theo giá trị món (món rẻ kiểm tra nhanh, món đắt kiểm tra sâu) | Món < 200k xong ≤ 15 giây | AI | Medium | 2 | 2 |
| 3.5 | Phát tiến trình theo thời gian thực (SSE): mỗi bước agent thành một sự kiện cho giao diện | Giao diện nhận được kế hoạch và từng bước | BE | Highest | 3 | 1 |
| 3.6 | Đầu ra có cấu trúc: kết luận, lý do, nguồn, chỗ rẻ hơn, món thay thế, dấu hiệu lừa đảo | Kiểm tra schema; giao diện chỉ hiển thị dữ liệu từ schema | AI | Highest | 2 | 1 |

## EPIC 4 – Phân tích & kết luận
| # | Task | Tiêu chí xong | Vai trò | Ưu tiên | SP | Sprint |
|---|---|---|---|---|---|---|
| 4.1 | Kết luận Nên mua / Cân nhắc / Đừng mua + 3 lý do ngắn | Khớp kết quả kỳ vọng ≥ 80% trên bộ đánh giá | AI | Highest | 2 | 1 |
| 4.2 | Soi review: Tiki soi chi tiết (review dồn ngày, chung chung, lặp lại); sàn khác so điểm trên sàn với review độc lập | Có "điểm sau khi bỏ review đáng ngờ" (Tiki) hoặc "review ngoài sàn nói gì" | AI | High | 5 | 2 |
| 4.3 | Dấu hiệu lừa đảo: luật + LLM (hứa chữa khỏi bệnh, giá thấp bất thường, shop mới / ít đánh giá, đòi chuyển khoản ngoài sàn) | Bắt được 5/5 món lừa đảo trong bộ đánh giá; không báo nhầm món chính hãng | AI | Highest | 3 | 1 |
| 4.4 | Chỗ mua rẻ hơn mà uy tín: xếp hạng theo giá và độ tin cậy (Mall, chính hãng, điểm) | Mỗi gợi ý có link, giá, thời điểm, lý do uy tín | AI | Highest | 3 | 1 |
| 4.5 | Gợi ý 2–3 món thay thế tốt hơn (chất lượng hoặc giá) | Mỗi món có lý do so sánh rõ ràng | AI | High | 3 | 2 |
| 4.6 | Chế độ tư vấn "tôi cần mua X, khoảng Y tiền" → 3 lựa chọn đã thẩm định | 5 câu mẫu ra kết quả hợp lý | AI | Medium | 3 | 2 |

## EPIC 5 – Hành động thay người dùng
| # | Task | Tiêu chí xong | Vai trò | Ưu tiên | SP | Sprint |
|---|---|---|---|---|---|---|
| 5.1 | Canh giá: "báo tôi khi có giá ≤ X ở nơi uy tín" → agent tự kiểm tra định kỳ và gửi email | Đặt canh giá → nhận email khi điều kiện đúng (thử bằng ngưỡng cao) | BE + AI | High | 5 | 2 |
| 5.2 | Soạn sẵn câu hỏi gửi shop (bảo hành, chính hãng, hóa đơn) theo từng loại hàng, sao chép 1 chạm | Câu hỏi khác nhau theo ngành hàng | AI | Medium | 2 | 2 |
| 5.3 | Trang kết quả có link riêng + nút gửi người thân qua Zalo (ảnh xem trước tóm tắt) | Gửi link qua Zalo hiện ảnh xem trước và kết luận | FE | High | 2 | 2 |
| 5.4 | Dẫn thẳng tới nơi mua tốt nhất (link affiliate nếu có), ghi rõ hoa hồng không ảnh hưởng xếp hạng | Có dòng công khai; thứ hạng không dùng dữ liệu hoa hồng | BE | Medium | 1 | 2 |
| 5.5 | Soạn đơn báo cáo shop đáng ngờ gửi sàn / tinnhiemmang.vn | Bản soạn sẵn có bằng chứng và link | AI | Low | 2 | Backlog |

## EPIC 6 – Giao diện web
| # | Task | Tiêu chí xong | Vai trò | Ưu tiên | SP | Sprint |
|---|---|---|---|---|---|---|
| 6.1 | Trang chủ: một ô nhập duy nhất (link hoặc câu hỏi), tự nhận link khi dán | Dán link → bấm 1 lần là chạy | FE | Highest | 2 | 1 |
| 6.2 | Màn "TuTin đang làm": hiện kế hoạch và từng bước theo thời gian thực | Thấy từng bước đổi trạng thái | FE | Highest | 3 | 1 |
| 6.3 | Thẻ kết quả: kết luận, 3 lý do, mở rộng chi tiết, danh sách nguồn | Đúng thiết kế; xem tốt trên điện thoại 360px | FE | Highest | 3 | 2 |
| 6.4 | Nhập bằng giọng nói (tiếng Việt) | Chạy trên Chrome; trình duyệt khác ẩn nút | FE | Medium | 1 | 2 |
| 6.5 | PWA + nút "Chia sẻ" từ app khác trên Android | Từ Shopee bấm Chia sẻ → mở TuTin với link | FE | Medium | 2 | 2 |
| 6.6 | Ưu tiên điện thoại, tùy chọn chữ lớn, tương phản tốt | Lighthouse Accessibility ≥ 90 | FE | High | 2 | 2 |
| 6.7 | Trạng thái lỗi / không tìm thấy / hết lượt dùng, lời nhắn dễ hiểu | Mỗi lỗi có hướng dẫn bước tiếp theo | FE | High | 1 | 2 |

## EPIC 7 – Vận hành & chất lượng
| # | Task | Tiêu chí xong | Vai trò | Ưu tiên | SP | Sprint |
|---|---|---|---|---|---|---|
| 7.1 | Lưu kết quả 24 giờ + giới hạn lượt mỗi ngày / IP | Lần kiểm tra thứ hai cùng món trả về ≤ 1 giây | BE | High | 2 | 2 |
| 7.2 | Chạy bộ đánh giá: độ đúng kết luận, tỉ lệ có nguồn, độ trễ p50/p90 → báo cáo | Có báo cáo và script chạy lại được; số liệu dùng cho slide | AI | High | 3 | 2 |
| 7.3 | Production + tên miền + theo dõi uptime, giữ chạy tới 11/12 | Người ngoài đội mở được bằng 4G | BE | Highest | 2 | 2 |
| 7.4 | Lưu nhật ký từng bước của agent để gỡ lỗi | Xem lại được mọi lượt chạy | BE | Medium | 1 | 2 |

## EPIC 8 – Hồ sơ nộp thi
| # | Task | Tiêu chí xong | Vai trò | Ưu tiên | SP | Sprint |
|---|---|---|---|---|---|---|
| 8.1 | Hướng dẫn sử dụng 1 trang A4 (PDF): link, 3 kịch bản thử nhanh | Người ngoài đội làm theo được | PM | Highest | 1 | 2 |
| 8.2 | README + file zip mã nguồn: cách chạy, công nghệ, tài sản có sẵn, thư viện, công cụ AI đã dùng | Giải nén trên máy sạch chạy được | BE | Highest | 2 | 2 |
| 8.3 | Slide ≤ 10 trang (PDF): vấn đề có nguồn, cách agent làm việc, demo, kết quả đánh giá, mô hình kinh doanh, lộ trình | Duyệt cả đội trước khi khóa | PM | Highest | 3 | 2 |
| 8.4 | Video ≤ 3 phút (MP4) quay sản phẩm chạy thật | Thời lượng ≤ 3:00, có phụ đề | PM + FE | Highest | 3 | 2 |
| 8.5 | Kiểm tra cuối và nộp trước hạn ít nhất 6 giờ | Chụp màn hình xác nhận nộp | PM | Highest | 1 | 2 |

## EPIC 9 – Chuẩn bị chung kết (chỉ khi vào top 5)
| # | Task | Tiêu chí xong | Vai trò | Ưu tiên | SP | Sprint |
|---|---|---|---|---|---|---|
| 9.1 | Kịch bản demo trực tiếp + video dự phòng | Tập 3 lần, mỗi lần ≤ thời gian quy định | PM | High | 2 | 3 |
| 9.2 | Bộ câu hỏi và trả lời (báo nhầm, nguồn dữ liệu, kiếm tiền, mở rộng) | Ít nhất 15 câu | PM | High | 2 | 3 |
| 9.3 | Theo dõi uptime và reset dữ liệu trong thời gian chấm | Có lịch trực | BE | High | 1 | 3 |
