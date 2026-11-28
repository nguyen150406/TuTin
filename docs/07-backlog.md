# 07 · Backlog – TuTin (bản đã đưa lên Jira SAA)

Project: TuTin · Loại: Scrum · Issue type: Epic + Task
Sprint 1: 26/11 – 29/11 (23 task, 61 SP) · Sprint 2: 30/11 – 03/12, nộp bài (18 task, 39 SP) · Sprint 3: 04/12 – 11/12, chỉ khi vào top 5 (3 task, 5 SP) · Backlog: 15 task, 35 SP
Đội 2 người (cập nhật 26/11): A làm E1–E9 + 10.0; B (đồng đội) làm E10. Task Medium và 7 task High (2.3, 2.4, 2.6, 3.2, 4.2, 4.5, 6.6) ở Backlog, chỉ làm khi dư thời gian. Cột Vai trò là loại việc, không phải người.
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
| 1.2 | Spike nguồn dữ liệu: thử 10 link thật (Shopee, TikTok Shop, Lazada, Tiki) | Bảng "mỗi nguồn lấy được gì / độ trễ / giới hạn" (đọc link, Tiki, web_search/web_fetch, affiliate nếu đã duyệt); chốt nguồn chính và dự phòng; link TikTok / Lazada có lấy được tên không | AI | Highest | 3 | 1 |
| 1.3 | Khởi tạo repo Next.js + TypeScript + Tailwind, lint, deploy staging ngay ngày đầu | Link staging chạy; mỗi lần push lên main tự deploy | BE | Highest | 2 | 1 |
| 1.4 | Cơ sở dữ liệu Postgres: bảng kết quả kiểm tra (cache), canh giá, nhật ký agent | Migration chạy được; có script reset | BE | High | 2 | 1 |
| 1.5 | Bộ đánh giá: 30 sản phẩm thật (điện tử, mỹ phẩm, thực phẩm chức năng, gia dụng) kèm kết quả kỳ vọng | File dữ liệu có nguồn; ≥ 5 món có dấu hiệu lừa đảo / review đáng ngờ, ≥ 8 món chính hãng; 20 món phát triển + 10 món giữ lại; có nhãn "cùng món / khác món". Bản tối thiểu 10 món xong 27/11 | PM | Highest | 3 | 1 |

## EPIC 2 – Công cụ của agent
| # | Task | Tiêu chí xong | Vai trò | Ưu tiên | SP | Sprint |
|---|---|---|---|---|---|---|
| 2.1 | Tool đọc link: nhận link Shopee / TikTok / Lazada / Tiki (cả link rút gọn) → sàn, mã sản phẩm, tên | Đúng với 10 link của spike 1.2 | BE | Highest | 2 | 1 |
| 2.2 | Tool Tiki: thông tin sản phẩm + review | Trả giá, điểm, danh sách review có ngày | BE | High | 2 | 1 |
| 2.3 | Tool Shopee (Affiliate API): tìm theo từ khóa / mã sản phẩm | Trả giá, điểm, số đã bán, shop Mall hay không. Thiếu key thì tự tắt. Phụ thuộc 1.1 | BE | High | 3 | Backlog |
| 2.4 | Tool TikTok Shop (Accesstrade): tìm theo từ khóa | Trả giá, số đã bán, link. Thiếu key thì tự tắt. Phụ thuộc 1.1 | BE | High | 3 | Backlog |
| 2.5 | Tool tìm kiếm và đọc trang web, ưu tiên danh sách web chính hãng (Điện Máy Xanh, FPT Shop, CellphoneS, Hasaki, Long Châu…) | Lấy được giá kèm link nguồn và thời điểm | AI | Highest | 2 | 1 |
| 2.6 | Tool tìm review độc lập: YouTube, Tinhte, VOZ, báo | Trả tối đa 5 nguồn kèm tóm tắt khen/chê; làm bằng `search_web` + `read_page` | AI | High | 3 | Backlog |
| 2.7 | So khớp "cùng một món" giữa các nơi bán (mẫu, phiên bản, dung tích, combo) | Đúng ≥ 80% trên bộ đánh giá 1.5 | AI | Highest | 5 | 1 |

## EPIC 3 – Bộ não agent
| # | Task | Tiêu chí xong | Vai trò | Ưu tiên | SP | Sprint |
|---|---|---|---|---|---|---|
| 3.1 | Vòng lặp agent: tool use qua lớp LLM chung (Groq / Claude), lập kế hoạch trước khi hành động, giới hạn số bước và thời gian | Chạy hết bộ đánh giá không treo; mỗi lượt ≤ 45 giây | AI | Highest | 5 | 1 |
| 3.2 | Hỏi lại khi thiếu thông tin (tối đa 1 câu, kèm gợi ý trả lời nhanh) | Đầu vào mơ hồ (tên chung chung, link không đọc được tên) → hỏi đúng 1 câu + nút Bỏ qua; đủ ý → không hỏi | AI | High | 2 | Backlog |
| 3.3 | Bước tự kiểm chứng: loại giá/nhận định không có nguồn; giá rẻ hơn phải đối chiếu được | Kiểm bằng code: URL phải do công cụ trả về; giá phải có trong dữ liệu công cụ / trang đã đọc; 0 giá không có nguồn hợp lệ trên bộ đánh giá | BE | Highest | 3 | 1 |
| 3.4 | Tự chọn độ sâu theo giá trị món (món rẻ kiểm tra nhanh, món đắt kiểm tra sâu) | Món < 200k xong ≤ 15 giây | AI | Medium | 2 | Backlog |
| 3.5 | Phát tiến trình theo thời gian thực (SSE): mỗi bước agent thành một sự kiện cho giao diện | Giao diện nhận được kế hoạch và từng bước | BE | Highest | 3 | 1 |
| 3.6 | Đầu ra có cấu trúc: kết luận, lý do, nguồn, chỗ rẻ hơn, món thay thế, dấu hiệu lừa đảo | Schema Zod dùng chung; giao diện chỉ hiển thị dữ liệu từ schema; có dữ liệu mẫu cho FE từ 27/11 | BE | Highest | 2 | 1 |

## EPIC 4 – Phân tích & kết luận
| # | Task | Tiêu chí xong | Vai trò | Ưu tiên | SP | Sprint |
|---|---|---|---|---|---|---|
| 4.1 | Kết luận Nên mua / Cân nhắc / Đừng mua + 3 lý do ngắn | Khớp kết quả kỳ vọng ≥ 80% trên bộ đánh giá | AI | Highest | 2 | 1 |
| 4.2 | Soi review: Tiki soi chi tiết (review dồn ngày, chung chung, lặp lại); sàn khác so điểm trên sàn với review độc lập | Có "điểm sau khi bỏ review đáng ngờ" (Tiki) hoặc "review ngoài sàn nói gì" | AI | High | 5 | Backlog |
| 4.3 | Dấu hiệu lừa đảo: luật + LLM (hứa chữa khỏi bệnh, giá thấp bất thường, shop mới / ít đánh giá, đòi chuyển khoản ngoài sàn) | Bắt được 5/5 món lừa đảo trong bộ đánh giá; không báo nhầm món chính hãng | AI | Highest | 3 | 1 |
| 4.4 | Chỗ mua rẻ hơn mà uy tín: xếp hạng theo giá và độ tin cậy (Mall, chính hãng, điểm) | Mỗi gợi ý có link, giá, thời điểm, lý do uy tín | AI | Highest | 3 | 1 |
| 4.5 | Gợi ý 2–3 món thay thế tốt hơn (chất lượng hoặc giá) | Mỗi món có lý do so sánh rõ ràng | AI | High | 3 | Backlog |
| 4.6 | Chế độ tư vấn "tôi cần mua X, khoảng Y tiền" → 3 lựa chọn đã thẩm định | 5 câu mẫu ra kết quả hợp lý | AI | Medium | 3 | Backlog |

## EPIC 5 – Hành động thay người dùng
| # | Task | Tiêu chí xong | Vai trò | Ưu tiên | SP | Sprint |
|---|---|---|---|---|---|---|
| 5.1 | Canh giá: "báo tôi khi có giá ≤ X ở nơi uy tín" → agent tự kiểm tra định kỳ và gửi email | Đặt canh giá → nhận email khi điều kiện đúng (thử bằng ngưỡng cao) | BE + AI | High | 5 | 2 |
| 5.2 | Soạn sẵn câu hỏi gửi shop (bảo hành, chính hãng, hóa đơn) theo từng loại hàng, sao chép 1 chạm | Câu hỏi khác nhau theo ngành hàng | AI | Medium | 2 | Backlog |
| 5.3 | Trang kết quả có link riêng + nút gửi người thân qua Zalo (ảnh xem trước tóm tắt) | Gửi link qua Zalo hiện ảnh xem trước và kết luận | FE | High | 2 | 2 |
| 5.4 | Dẫn thẳng tới nơi mua tốt nhất (link affiliate nếu có), ghi rõ hoa hồng không ảnh hưởng xếp hạng | Có dòng công khai; thứ hạng không dùng dữ liệu hoa hồng | BE | Medium | 1 | Backlog |
| 5.5 | Soạn đơn báo cáo shop đáng ngờ gửi sàn / tinnhiemmang.vn | Bản soạn sẵn có bằng chứng và link | AI | Low | 2 | Backlog |

## EPIC 6 – Giao diện web
| # | Task | Tiêu chí xong | Vai trò | Ưu tiên | SP | Sprint |
|---|---|---|---|---|---|---|
| 6.1 | Trang chủ: một ô nhập duy nhất (link hoặc câu hỏi), tự nhận link khi dán | Dán link → bấm 1 lần là chạy | FE | Highest | 2 | 1 |
| 6.2 | Màn "TuTin đang làm": hiện kế hoạch và từng bước theo thời gian thực | Thấy từng bước đổi trạng thái | FE | Highest | 3 | 1 |
| 6.3 | Thẻ kết quả: kết luận, 3 lý do, mở rộng chi tiết, danh sách nguồn | Đúng thiết kế; xem tốt trên điện thoại 360px | FE | Highest | 3 | 1 |
| 6.4 | Nhập bằng giọng nói (tiếng Việt) | Chạy trên Chrome; trình duyệt khác ẩn nút | FE | Medium | 1 | Backlog |
| 6.5 | PWA + nút "Chia sẻ" từ app khác trên Android | Từ Shopee bấm Chia sẻ → mở TuTin với link | FE | Medium | 2 | Backlog |
| 6.6 | Ưu tiên điện thoại, tùy chọn chữ lớn, tương phản tốt | Lighthouse Accessibility ≥ 90 | FE | High | 2 | Backlog |
| 6.7 | Trạng thái lỗi / không tìm thấy / hết lượt dùng, lời nhắn dễ hiểu | Mỗi lỗi có hướng dẫn bước tiếp theo | FE | High | 1 | 2 |

## EPIC 7 – Vận hành & chất lượng
| # | Task | Tiêu chí xong | Vai trò | Ưu tiên | SP | Sprint |
|---|---|---|---|---|---|---|
| 7.1 | Lưu kết quả 24 giờ + giới hạn lượt mỗi ngày / IP | Lần thứ hai cùng món ≤ 1 giây; lượt cache không tính; mã mời cho giám khảo; hạn mức chi phí mỗi ngày | BE | Highest | 2 | 2 |
| 7.2 | Chạy bộ đánh giá: độ đúng kết luận, tỉ lệ có nguồn, độ trễ p50/p90 → báo cáo | Có báo cáo và script chạy lại được; số liệu trên 10 món giữ lại (ghi n); dùng cho slide | AI | Highest | 3 | 2 |
| 7.3 | Production + tên miền + theo dõi uptime, giữ chạy tới 11/12 | Người ngoài đội mở được bằng 4G | BE | Highest | 2 | 2 |
| 7.4 | Lưu nhật ký từng bước của agent để gỡ lỗi | Xem lại được mọi lượt chạy | BE | Medium | 1 | Backlog |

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

## EPIC 10 – Thử đồ đúng kích thước (TryOn) · B làm, trừ 10.0
Hợp đồng: [02-kien-truc.md](02-kien-truc.md) mục 14. Không nằm trên đường găng; bật / tắt bằng `TRYON_ENABLED`.
| # | Task | Tiêu chí xong | Vai trò | Ưu tiên | SP | Sprint |
|---|---|---|---|---|---|---|
| 10.0 | [A] Điểm nối cho TryOn: `product.category`, `product.image_urls`, lưu bằng chứng 24h + `getCheckEvidence()`, chỗ gắn `<TryOnEntry>`, công tắc `TRYON_ENABLED` | Đúng mục 14.3; B gọi được với dữ liệu thật | BE | High | 2 | 1 |
| 10.1 | Spike nhận dạng tư thế trên trình duyệt + hiệu chỉnh tỉ lệ theo chiều cao | Đo sai số trên 3 người; chọn cách làm | FE | High | 2 | 1 |
| 10.2 | API `POST /api/tryon/size-info` → `SizeInfo` | Mọi con số có trong bằng chứng; thiếu thì `khong_co_kich_thuoc` | AI | High | 3 | 1 |
| 10.3 | Tạo hồ sơ cơ thể: chụp / tải ảnh, chiều cao, chỉnh 2 chấm, lưu qua `LocalProfileStore` | Chạy trên Safari iOS + Chrome Android | FE | High | 3 | 1 |
| 10.4 | Tách nền ảnh sản phẩm | Ảnh nền trắng tách sạch; có chỉnh tay; đã kiểm giấy phép thư viện | FE | High | 2 | 2 |
| 10.5 | Đặt đồng hồ, kính, túi đúng tỉ lệ (neo cổ tay / mắt / vai) | Sai số ≤ 10% theo bài kiểm ở 04 mục 5 | FE | High | 3 | 2 |
| 10.6 | Đặt quần áo đúng tỉ lệ (neo vai – hông), đổi size | Chiều dài / rộng đúng bảng size; ghi "không mô phỏng độ ôm" | FE | High | 3 | 2 |
| 10.7 | Đặt giày đúng tỉ lệ (neo bàn chân) | Chiều dài bàn chân đúng size | FE | Medium | 1 | 2 |
| 10.8 | Trang thử đồ + nút từ thẻ kết quả + trạng thái lỗi | Đúng 03 mục 3.7 | FE | High | 2 | 2 |
| 10.9 | Quyền riêng tư: lời nhắc, nút xóa dữ liệu, ảnh không rời máy | Tab Network không có request chứa ảnh | FE | High | 1 | 2 |
| 10.10 | Kiểm độ chính xác + báo cáo bật / tắt | Đủ 4 bài kiểm ở 04 mục 5; kết luận bật / tắt trước 12:00 02/12 | AI | High | 2 | 2 |
