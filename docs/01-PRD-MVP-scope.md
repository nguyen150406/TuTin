# 01 · PRD & phạm vi MVP – TuTin

> Phiên bản 1.2 · 26/11/2026 · Người giữ: A (phần lõi); mục TryOn: B
> File này quyết định **tính năng nào có, tính năng nào không** (mục 7). **Ưu tiên và sprint** của từng task do Jira / [07-backlog.md](07-backlog.md) quyết định. Muốn đổi phạm vi: sửa file này, ghi vào [06-quyet-dinh.md](06-quyet-dinh.md), sửa Jira, trong cùng một PR.

## 1. Một câu mô tả

**TuTin là agent đứng về phía người mua: dán link hoặc gõ tên món, TuTin tự đi tìm trên các sàn và nhà bán lẻ lớn, đọc review, rồi trả lời "có nên mua không, mua ở đâu rẻ mà uy tín, có món nào tốt hơn không", cho bạn **thử món đó lên ảnh của mình đúng kích thước**, và tiếp tục canh giá giúp bạn.**

**Chủ đề dự thi:** Trợ lý AI (agent hiểu nhu cầu và hành động thay người dùng) + Chống lừa đảo (phát hiện dấu hiệu lừa đảo khi mua online).
**Đối tượng:** người mua online ở Việt Nam, đặc biệt người lớn tuổi dễ tin quảng cáo và con cháu của họ (mục 3).

## 2. Vấn đề

| Vấn đề | Bằng chứng | Nguồn |
|---|---|---|
| Mua online gần như chỉ diễn ra trên 2 sàn | Nửa đầu 2026: Shopee 54,5%, TikTok Shop 43,4%; các sàn còn lại khoảng 2% | VnBusiness |
| Người lớn tuổi tin nhầm quảng cáo, KOL | 49% người trên 55 tuổi đã từng bị lừa online (khảo sát Google 2024); ca "sữa ngũ cốc chữa tiểu đường" 8 triệu | VietNamNet (cả hai con số), VnExpress, Tuổi Trẻ |
| Hàng giả, kém chất lượng; TMĐT bị khiếu nại nhiều nhất | Năm 2025, Ủy ban Cạnh tranh Quốc gia nhận 896 đơn phản ánh của người tiêu dùng, TMĐT đứng đầu với 191 đơn (21,3%) | Công Thương |
| Review không tin được | Review ảo được mua bán với giá vài nghìn đồng một cái | Dân trí |
| Giá "giảm" không thật | Nâng giá trước khi sale | VietNamNet |
| Trợ lý có sẵn đứng về phía sàn | Lazada ra mắt trợ lý AI Lazzie (2024, bài viết từ Singapore, không nói riêng Việt Nam): trợ lý của sàn, giúp sàn bán hàng | The Star |

> Đã mở lại bài gốc ngày 30/11/2026 (SAA-52). 54,5% / 43,4%, 49%, ca 8 triệu và "review ảo vài nghìn đồng" có đúng trong bài. Con số 68% không có trong bài Công Thương nên đã thay bằng số của Ủy ban Cạnh tranh Quốc gia trong chính bài đó. Bài về Lazzie viết từ Singapore, không khẳng định có ở Việt Nam.

**Khoảnh khắc TuTin giải quyết:** người dùng **đang phân vân một món hàng** (thấy trên Shopee, TikTok, nhóm Zalo, livestream) và chưa biết: món này có thật không, giá này có hời không, có chỗ nào uy tín hơn không, có món nào đáng tiền hơn không. Hiện họ phải tự mở 5–10 tab, đọc review không biết thật giả, hoặc hỏi con cháu.

## 3. Người dùng

| Nhóm | Mô tả | Họ cần gì từ TuTin |
|---|---|---|
| **Người mua nói chung** (chính) | 18–45 tuổi, mua trên Shopee / TikTok hằng tháng, xem trên điện thoại | Câu trả lời nhanh, có nguồn, tiết kiệm tiền |
| **Người lớn tuổi** (câu chuyện) | 55+, mua theo quảng cáo / livestream, dễ tin lời hứa "chữa khỏi" | Kết luận rõ ràng, chữ to, không thuật ngữ |
| **Con cháu** (lan tỏa) | Hay bị bố mẹ hỏi "món này mua được không" | Gửi bố mẹ một link kết quả, hoặc nhận link bố mẹ gửi |

**Nhân vật cho demo và slide (hư cấu):** Cô Lan, 58 tuổi, thấy quảng cáo một loại viên uống "hạ đường huyết" giá 1,2 triệu trên TikTok, gõ tên sản phẩm vào TuTin. Con trai là Minh, 27 tuổi. **Kịch bản demo chỉ dùng nguồn không cần affiliate** (gõ tên → tìm web → dấu hiệu lừa đảo), để không phụ thuộc việc duyệt tài khoản.

## 4. Giá trị cốt lõi

- **Đứng về phía người mua, dùng được với mọi sàn.** Sàn có trợ lý riêng nhưng phục vụ việc bán hàng. Các công cụ so giá / lịch sử giá đang có (vd websosanh, BeeCost) tập trung vào giá. TuTin khác ở chỗ đưa ra **kết luận có nên mua**, kèm dấu hiệu lừa đảo, review ngoài sàn và nơi mua uy tín, trong một lần hỏi.
- **Agent thật sự, không phải chatbot:** tự lập kế hoạch, tự đi tìm, tự kiểm chứng, rồi **hành động tiếp** (canh giá, gửi người thân).
- **Mọi con số đều có nguồn và thời điểm, kiểm bằng code.** URL nào công cụ không thật sự trả về thì không được hiển thị ([02](02-kien-truc.md) mục 6).

## 5. Mục tiêu và chỉ số

| Mục tiêu | Chỉ số | Ngưỡng MVP | Đo bằng |
|---|---|---|---|
| Kết luận đúng | Khớp kết quả kỳ vọng (26 món thẩm định) | ≥ 80% | Bộ đánh giá ([04](04-danh-gia.md)), báo cáo trên 10 món giữ lại |
| Bắt lừa đảo | Món lừa đảo bắt được / món chính hãng bị báo nhầm | Tất cả (≥ 5 món) · 0 | Bộ đánh giá |
| Trung thực | Giá hoặc nhận định không có nguồn hợp lệ | 0 | Bộ đánh giá |
| Nhanh | p90 tới kết quả · sự kiện đầu tiên · món đã có cache | ≤ 45 giây · ≤ 2 giây · ≤ 1 giây | Báo cáo đánh giá (SAA-47) |
| Giám khảo dùng được | Mở bằng 4G trên iPhone (Safari) và Android (Chrome), không cần tài khoản | Đạt | Thử tay trước khi nộp |

## 6. Cách dùng

**A. Thẩm định một món** (luồng chính, phải hoàn hảo)
- Dán link **Shopee / TikTok Shop / Lazada / Tiki** (cả link rút gọn), hoặc gõ tên món → TuTin chạy → thẻ kết quả.
- Link Tiki: có đủ giá + review. Link Shopee / TikTok / Lazada: TuTin lấy tên sản phẩm từ link hoặc trang, rồi tìm theo tên. Dữ liệu trên sàn (giá, điểm, đã bán) chỉ đầy đủ khi đã có key affiliate. Không đọc được tên thì TuTin hỏi người dùng gõ tên.

**C. Thử lên người đúng kích thước** (module TryOn, đồng đội làm – epic E10)
Từ thẻ kết quả của đồng hồ, kính, túi, quần áo, giày → bấm "Thử lên người" → lần đầu chụp / tải ảnh toàn thân + nhập chiều cao → TuTin đặt ảnh sản phẩm lên người đúng tỉ lệ theo kích thước shop ghi, đổi size để so. Shop không ghi kích thước thì báo không mô phỏng được. Ảnh không rời máy người dùng (MVP). Hợp đồng: [02](02-kien-truc.md) mục 14.

**B. Tư vấn mua** (Backlog, chỉ làm nếu dư thời gian – SAA-33)
"Mình cần máy lọc không khí cho phòng 20m², khoảng 3 triệu" → hỏi lại tối đa 1 câu → 3 lựa chọn đã thẩm định.

Đã làm (SAA-33, 30/11): `lib/agent/advice.ts`. Không có link + có ngân sách bằng tiền hoặc câu kiểu "nên mua loại nào / tư vấn" → chế độ tư vấn. Model chỉ viết câu tìm + tóm tắt nhu cầu và chọn tối đa 3 món trong danh sách Tiki do code lọc (đúng ngân sách, bỏ phụ kiện, xếp theo điểm × số đánh giá). Người bán, giá, điểm, nơi bán rẻ hơn (1 nhà bán lẻ lớn mỗi món), kết luận từng món đều do code lấy rồi qua `verify()`. Không hỏi lại: thiếu thông tin thì ghi "TuTin đã tự giả định". Model lỗi thì code tự làm thay. Chưa có trang chia sẻ cho kết quả tư vấn.

## 7. Phạm vi MVP

Nhóm dưới đây khớp với ưu tiên trên Jira (cập nhật 26/11: đội 2 người, đồng đội làm riêng module TryOn). Nếu trễ, cắt theo [05-ke-hoach.md](05-ke-hoach.md) mục 6. Không bao giờ cắt **Must**.

### Must (Highest) – thiếu là không nộp
- Đăng ký affiliate (SAA-10); spike nguồn dữ liệu (SAA-11); repo + staging từ ngày đầu (SAA-12); bộ đánh giá (SAA-14)
- Đọc link 4 sàn, kể cả link rút gọn (SAA-15); tìm và đọc nhà bán lẻ lớn (SAA-19); so khớp "cùng một món" (SAA-21)
- Vòng lặp agent có giới hạn bước và thời gian (SAA-22); kiểm chứng nguồn bằng code (SAA-24); tiến trình thời gian thực (SAA-26); đầu ra có cấu trúc (SAA-27)
- Kết luận + lý do (SAA-28); dấu hiệu lừa đảo (SAA-30); chỗ rẻ hơn mà uy tín (SAA-31)
- Một ô nhập (SAA-39); màn "TuTin đang làm" (SAA-40); thẻ kết quả trên điện thoại 360px (SAA-41)
- Cache + giới hạn lượt + mã mời giám khảo + hạn mức chi phí (SAA-46); chạy bộ đánh giá ra số liệu (SAA-47)
- Production chạy liên tục ít nhất tới hết 11/12 (SAA-48); đủ 4 hồ sơ nộp (SAA-50..54)

### Should (High)
- Database (SAA-13); Tiki (SAA-16)
- **Canh giá + email** (SAA-34): hành động thay người dùng rõ nhất, nên ưu tiên đầu trong nhóm này
- Link kết quả gửi qua Zalo (SAA-36); trạng thái lỗi (SAA-45)
- **Thử lên người đúng kích thước** (epic E10, đồng đội làm): đồng hồ, kính, túi, quần áo; giày là Medium. Chỉ bật trong bản nộp khi đạt tiêu chí [02](02-kien-truc.md) mục 14.7, không thì tắt bằng `TRYON_ENABLED`

### Could – Backlog, chỉ làm khi Must + Should xong
- Shopee Affiliate, TikTok qua Accesstrade (SAA-17, 18); review độc lập (SAA-20); hỏi lại (SAA-23); soi review (SAA-29); món thay thế (SAA-32); chữ lớn (SAA-44). Các task này vốn là High, chuyển Backlog vì chỉ còn một người làm phần lõi
- Tự chọn độ sâu (SAA-25); chế độ tư vấn (SAA-33); câu hỏi gửi shop (SAA-35); link affiliate (SAA-37)
- Giọng nói (SAA-42); PWA + nút Chia sẻ (SAA-43); trang xem nhật ký agent (SAA-49)

### Won't (không làm trong cuộc thi)
| Không làm | Lý do |
|---|---|
| Thanh toán, ví, tích hợp MoMo thật | Không có quyền truy cập; dễ bị hiểu là giả mạo thương hiệu |
| Đăng nhập, tài khoản | Giám khảo phải dùng được ngay; email chỉ xin khi đặt canh giá |
| Extension trình duyệt, app di động, bot Zalo | Đã cân nhắc và loại; web chạy được trên mọi máy |
| Lịch sử giá dài hạn | Cần dữ liệu tích lũy nhiều tháng |
| Đọc nội dung review trên Shopee / TikTok | API affiliate không cho; dùng review độc lập thay thế |
| Cào dữ liệu trang sàn, Google Shopping | Vi phạm điều khoản, dễ bị chặn |
| Báo cáo shop lừa đảo tới sàn (SAA-38) | Low, Backlog |
| Người thân duyệt đơn | Ý tưởng của bản cũ; không khớp luồng "phân vân trước khi mua" |
| Ảnh AI "mặc thử", AR / 3D qua camera trực tiếp | AI không đúng kích thước thực; AR / 3D quá sức trong 8 ngày |
| Mô phỏng độ ôm, co giãn, form dáng | Ảnh 2D theo chiều cao không đo được vòng ngực / eo; chỉ hiện chiều dài, chiều rộng |
| Lưu ảnh / số đo trên server | Chưa chốt (Q7); MVP chỉ lưu trên máy người dùng |

## 8. TuTin "hành động thay người dùng" ở đâu

Đề thi định nghĩa trợ lý AI là *hiểu nhu cầu và hành động thay người dùng*. Demo phải cho thấy các dòng **Must / Should**; dòng Could chỉ đưa vào nếu đã làm.

| Nguyên tắc | Người dùng thấy gì | Task |
|---|---|---|
| Tự lập kế hoạch, tự chọn công cụ | Màn "TuTin đang làm" hiện kế hoạch trước; mỗi món ra kế hoạch khác nhau | SAA-22, 40 (Must) |
| Tự kiểm chứng | Bước "Đối chiếu nguồn", dòng "đã loại 2 giá không có nguồn" | SAA-24 (Must) |
| Minh bạch | Mọi giá có link + thời điểm; danh sách nguồn ở cuối thẻ | SAA-41 (Must) |
| Hỏi lại khi thiếu | Một câu hỏi kèm nút trả lời nhanh, không phải form. Đã làm (30/11): link sàn không đọc được tên → hỏi tên; gõ tên chung chung ("tai nghe bluetooth") → hỏi mẫu, gợi ý 3 mẫu trên Tiki, Bỏ qua = kiểm theo tên đã gõ (`lib/agent/vague.ts`) | SAA-23 (Could) |
| Hành động tiếp | Canh giá và báo qua email; gửi người thân; mở nơi mua tốt nhất | SAA-34, 36 (Should) |
| Thử giúp | Đặt món lên ảnh người dùng đúng kích thước, đổi size để so | E10 (Should, có công tắc tắt) |
| Tự chọn độ sâu | Món 50k xong nhanh, món 15 triệu kiểm tra kỹ hơn | SAA-25 (Could) |
| Soạn câu hỏi cho shop | 3 câu hỏi theo loại hàng, sao chép 1 chạm | SAA-35 (Could) |

## 9. Nguyên tắc sản phẩm (dùng để giải quyết tranh cãi)

1. **Không chắc thì nói không chắc.** Có kết luận "Chưa đủ dữ liệu", không đoán.
2. **Gợi ý, không chặn.** Người dùng luôn là người quyết định.
3. **Một ô nhập, một nút.** Không form, không đăng nhập.
4. **Nguồn trước, lời sau.** Không có nguồn hợp lệ thì không hiển thị.
5. **Nói "dấu hiệu", không kết tội.** Không khẳng định shop lừa đảo hay vi phạm pháp luật.
6. **Hoa hồng không ảnh hưởng xếp hạng.** Ghi rõ trên giao diện.
7. **Không dùng logo, tên hay giao diện MoMo** khi chưa được ban tổ chức cho phép. Che tên shop thật trong video và slide.
8. **Ảnh và số đo cơ thể không rời máy người dùng** (MVP). Người dùng xóa được bất cứ lúc nào.

## 10. Kiếm tiền và lộ trình (để trả lời giám khảo)

- **Kiếm tiền:** hoa hồng affiliate khi người dùng mua qua link gợi ý (xếp hạng độc lập với hoa hồng). Sau này: gói gia đình (canh giá, nhận cảnh báo cho bố mẹ).
- **Hợp với MoMo:** TuTin có thể thành tính năng "Hỏi trước khi mua" trong ví, gọi trước khi người dùng trả tiền cho một đơn hàng. Đây là **lộ trình**, không phải MVP.
- **Lộ trình:** bong bóng nổi trên Android, extension, lịch sử giá, cảnh báo cộng đồng về shop đáng ngờ.

## 11. Rủi ro

| Rủi ro | Mức | Cách giảm |
|---|---|---|
| Shopee Affiliate / Accesstrade duyệt chậm hoặc từ chối | Cao | Đường găng không dùng affiliate ([02](02-kien-truc.md) mục 7.1); spike ngày 27/11 |
| Hạn nộp chưa xác nhận (có thể 03/12) | Cao | Lập kế hoạch theo 03/12; xác nhận trên trang chính thức |
| Một người làm toàn bộ phần lõi (đồng đội làm TryOn) | Cao | Chuyển thêm 7 task Should sang Backlog; thứ tự cắt ở [05](05-ke-hoach.md) mục 6; TryOn có công tắc tắt |
| TryOn sai kích thước (góc chụp, khoảng cách) hoặc shop không ghi kích thước | Cao | Hiệu chỉnh theo chiều cao + chỉnh tay; tiêu chí sai số ≤ 10%; thiếu kích thước thì không mô phỏng; ghi rõ "gần đúng" |
| Dữ liệu cá nhân (ảnh toàn thân) | Trung bình | Xử lý trên trình duyệt, không gửi server; có nút xóa; chốt Q7 trước khi lưu lên server |
| Agent chậm hơn 45 giây | Trung bình | Giới hạn 5 vòng, dừng tìm ở giây 28, chạy song song, cache, fast mode khi chấm |
| Báo nhầm "lừa đảo" món chính hãng | Trung bình | Luật cứng; kiểm trên bộ đánh giá; câu chữ "dấu hiệu" |
| So khớp sai mẫu / phiên bản → "rẻ hơn" sai | Trung bình | Chỉ gợi ý khi `match_product = chac_chan`; hiện rõ tên mẫu và phân loại |
| Endpoint Tiki đổi | Trung bình | Cache; dự phòng bằng `read_page` trang sản phẩm |
| Hết tiền API / hết giới hạn tốc độ khi giám khảo chấm | Trung bình | Chốt model + gói trước 01/12 (D29); hạn mức chi phí mỗi ngày, cache, hạn mức trên tài khoản nhà cung cấp |

## 12. Câu hỏi còn mở

| # | Câu hỏi | Ai trả lời | Hạn |
|---|---|---|---|
| Q1 | Hạn nộp chính thức là ngày nào? | A | 27/11 |
| Q2 | Ban tổ chức có cấp AWS / Bedrock không? | A | 27/11 |
| Q3 | Ai giữ vai trò nào ([05](05-ke-hoach.md) mục 2)? | Cả đội | 26/11 |
| Q4 | Nhà cung cấp LLM + gói cho bản nộp (Groq trả theo dùng hay Claude), ngân sách, hạn mức chi | Trưởng nhóm | 01/12 (D29) |
| Q5 | Shopee Affiliate VN có cho dùng Open API không? | Kết quả SAA-10, SAA-11 | 28/11 |
| Q6 | Tên miền cho production + email | A | 30/11 |
| Q7 | Có lưu ảnh / số đo trên server không? (kéo theo: màn đồng ý, xóa dữ liệu, định danh người dùng, pháp lý) | Cả đội | 29/11 |

## Nguồn
- [Gần 98% thị trường TMĐT nằm trong tay hai nền tảng – VnBusiness](https://vnbusiness.vn/gan-98-thi-truong-tmdt-nam-trong-tay-hai-nen-tang-nguoi-thu-ba-con-cho.html)
- [Cha mẹ già "săn sale" – VnExpress](https://vnexpress.net/cha-me-gia-san-sale-4990719.html)
- [Many elderly face hardships trusting health-cure scams – VietNamNet](https://vietnamnet.vn/en/many-elderly-face-hardships-trusting-health-cure-scams-advertised-online-2425500.html)
- [Thực phẩm chức năng "thần dược" online – Tuổi Trẻ](https://tuoitre.vn/bat-nhao-thi-truong-thuc-pham-chuc-nang-than-duoc-online-ai-cung-la-than-y-20260104235412206.htm)
- [Hàng giả len lỏi nhiều kênh bán – Công Thương](https://congthuong.vn/hang-gia-len-loi-nhieu-kenh-ban-thach-thuc-cong-tac-bao-ve-nguoi-tieu-dung-475512.html)
- [Đánh giá ảo không còn là gian lận nhỏ lẻ – Dân trí](https://noivuxahoi.dantri.com.vn/thi-truong-tieu-dung/danh-gia-ao-san-pham-khong-con-la-chuyen-gian-lan-nho-le-20251026141023987.htm)
- [Sale ngày độc thân 11.11 chỉ là một cú lừa – VietNamNet](https://vietnamnet.vn/sale-ngay-doc-than-1111-chi-la-mot-cu-lua-687797.html)
- [Đường dây giả shipper bị triệt phá – VTV](https://vtv.vn/duong-day-gia-shipper-lua-tien-khach-mua-hang-online-bi-triet-pha-100260909191610933.htm)
- [Lazada launches virtual shopping assistant – The Star](https://www.thestar.com.my/tech/tech-news/2024/10/29/lazada-launches-virtual-shopping-assistant-alongside-a-suite-of-new-ai-powered-features)
