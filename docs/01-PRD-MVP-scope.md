# 01 · PRD & phạm vi MVP – TuTin

> Phiên bản 1.0 · 26/11/2026 · Người giữ tài liệu: PM
> Tài liệu này quyết định **làm gì và không làm gì**. Muốn đổi phạm vi: sửa file này, ghi vào [06-quyet-dinh.md](06-quyet-dinh.md), rồi sửa Jira.

## 1. Một câu mô tả

**TuTin là agent đứng về phía người mua: dán link hoặc hỏi một câu, TuTin tự đi tìm trên các sàn và web chính hãng, đọc review thật, rồi trả lời "có nên mua không, mua ở đâu rẻ mà uy tín, có món nào tốt hơn không", và tiếp tục canh giá giúp bạn.**

## 2. Vấn đề

| Vấn đề | Bằng chứng | Nguồn |
|---|---|---|
| Mua online gần như chỉ diễn ra trên 2 sàn | Nửa đầu 2026: Shopee 54,5%, TikTok Shop 43,4%; Lazada + Tiki khoảng 3% | VnBusiness |
| Người lớn tuổi tin nhầm quảng cáo, KOL | 49% người trên 55 tuổi từng bị lừa (khảo sát Google 2024); ca "sữa ngũ cốc chữa tiểu đường" 8 triệu | VietNamNet, VnExpress, Tuổi Trẻ |
| Hàng giả, kém chất lượng | Khoảng 68% người mua từng gặp hàng giả / kém chất lượng | Công Thương |
| Review không tin được | Review ảo được mua bán với giá vài nghìn đồng một cái | Dân trí |
| Giá "giảm" không thật | Nâng giá trước khi sale | VietNamNet |
| Trợ lý hiện có đứng về phía sàn | Lazada có Lazzie, nhưng là trợ lý của sàn, giúp sàn bán hàng | The Star |

> ⚠️ PM kiểm lại từng con số với bài gốc trước khi đưa vào slide (SAA-52). Link nguồn ở cuối file.

**Khoảnh khắc TuTin giải quyết:** người dùng **đang phân vân một món hàng** (thấy trên Shopee, TikTok, nhóm Zalo, livestream) và chưa biết: món này có thật không, giá này có hời không, có chỗ nào uy tín hơn không, có món nào đáng tiền hơn không. Hiện họ phải tự mở 5–10 tab, đọc review không biết thật giả, hoặc hỏi con cháu.

## 3. Người dùng

| Nhóm | Mô tả | Họ cần gì từ TuTin |
|---|---|---|
| **Người mua nói chung** (chính) | 18–45 tuổi, mua trên Shopee / TikTok hằng tháng, xem trên điện thoại | Câu trả lời nhanh, có nguồn, tiết kiệm tiền |
| **Người lớn tuổi** (câu chuyện) | 55+, mua theo quảng cáo / livestream, dễ tin lời hứa "chữa khỏi" | Kết luận rõ ràng, chữ to, không thuật ngữ |
| **Con cháu** (lan tỏa) | Hay bị bố mẹ hỏi "món này mua được không" | Gửi bố mẹ một link kết quả, hoặc nhận link bố mẹ gửi |

**Nhân vật cho demo và slide:** Cô Lan, 58 tuổi, thấy quảng cáo "viên uống hạ đường huyết" 1,2 triệu trên TikTok. Con trai là Minh, 27 tuổi.

## 4. Giá trị cốt lõi và vì sao chưa ai làm

- **Đứng về phía người mua, dùng được với mọi sàn.** Sàn không làm vì xung đột lợi ích. Công cụ so giá không đọc review và không soi lừa đảo.
- **Agent thật sự, không phải chatbot:** tự lập kế hoạch, tự đi tìm, tự kiểm chứng, rồi **hành động tiếp** (canh giá, soạn câu hỏi, gửi người thân).
- **Mọi con số đều có nguồn và thời điểm.** Không có nguồn thì không hiển thị.

## 5. Mục tiêu và chỉ số

| Mục tiêu | Chỉ số | Ngưỡng MVP | Đo bằng |
|---|---|---|---|
| Kết luận đúng | Khớp kết quả kỳ vọng | ≥ 80% | Bộ đánh giá 30 món ([04](04-danh-gia.md)) |
| Bắt lừa đảo | Bắt được món lừa đảo / báo nhầm món chính hãng | 5/5 · 0 báo nhầm | Bộ đánh giá |
| Trung thực | Giá hoặc nhận định không có link nguồn | 0 | Bộ đánh giá |
| Nhanh | Thời gian trả kết quả p90 · sự kiện đầu tiên · món đã kiểm tra trong 24h | ≤ 45 giây · ≤ 2 giây · ≤ 1 giây | Nhật ký agent |
| Giám khảo dùng được | Mở bằng 4G trên iPhone và Android, không cần tài khoản | Đạt | Thử tay trước khi nộp |

## 6. Hai cách dùng

**A. Thẩm định một món** (luồng chính, phải hoàn hảo)
Dán link Shopee / TikTok Shop / Lazada / Tiki (cả link rút gọn), hoặc gõ tên món → TuTin chạy → thẻ kết quả.

**B. Tư vấn mua** (phụ, Medium)
"Mình cần máy lọc không khí cho phòng 20m², khoảng 3 triệu" → TuTin hỏi lại tối đa 1 câu nếu thiếu → 3 lựa chọn đã thẩm định.

## 7. Phạm vi MVP

Mức ưu tiên lấy từ Jira. Nếu trễ, cắt từ dưới lên: **Could → Should**. Không bao giờ cắt **Must**.

### Must (Highest) – thiếu là không nộp
- Một ô nhập duy nhất, tự nhận link khi dán (SAA-39)
- Đọc link 4 sàn, kể cả link rút gọn (SAA-15)
- Tìm và đọc web chính hãng (SAA-19); so khớp "cùng một món" (SAA-21)
- Vòng lặp agent có giới hạn bước và thời gian (SAA-22); tự kiểm chứng nguồn (SAA-24)
- Tiến trình thời gian thực (SAA-26, SAA-40); đầu ra có cấu trúc (SAA-27)
- Kết luận + 3 lý do (SAA-28); dấu hiệu lừa đảo (SAA-30); chỗ rẻ hơn mà uy tín (SAA-31)
- Thẻ kết quả trên điện thoại 360px (SAA-41)
- Production chạy liên tục tới 11/12 (SAA-48); đủ 4 hồ sơ nộp (SAA-50..54)

### Should (High) – làm trong Sprint 2
- Tool Tiki, Shopee Affiliate, TikTok qua Accesstrade, review độc lập (SAA-16..18, 20)
- Hỏi lại khi thiếu thông tin (SAA-23)
- Soi review (SAA-29); 2–3 món thay thế (SAA-32)
- **Canh giá + email** (SAA-34) – hành động agentic quan trọng nhất để chứng minh "hành động thay người dùng"
- Link kết quả gửi qua Zalo (SAA-36)
- Chữ lớn, tương phản (SAA-44); trạng thái lỗi (SAA-45); cache 24h + giới hạn lượt (SAA-46); chạy bộ đánh giá (SAA-47)

### Could (Medium) – chỉ làm khi Must + Should xong
- Tự chọn độ sâu theo giá trị món (SAA-25)
- Chế độ tư vấn mua (SAA-33)
- Soạn câu hỏi gửi shop (SAA-35); link affiliate tới nơi mua tốt nhất (SAA-37)
- Giọng nói (SAA-42); PWA + nút Chia sẻ từ Android (SAA-43); nhật ký agent có giao diện xem (SAA-49)

### Won't (không làm trong cuộc thi)
| Không làm | Lý do |
|---|---|
| Thanh toán, ví, tích hợp MoMo thật | Không có quyền truy cập; dễ bị hiểu là giả mạo thương hiệu |
| Đăng nhập, tài khoản | Giám khảo phải dùng được ngay; email chỉ xin khi đặt canh giá |
| Extension trình duyệt, app di động, bot Zalo | Đã cân nhắc và loại; web chạy được trên mọi máy |
| Lịch sử giá dài hạn | Cần dữ liệu tích lũy nhiều tháng |
| Đọc nội dung review trên Shopee / TikTok | API affiliate không cho; dùng review độc lập thay thế |
| Báo cáo shop lừa đảo tới sàn (SAA-38) | Low, để backlog |
| Người thân duyệt đơn | Ý tưởng của bản cũ; không khớp luồng "phân vân trước khi mua" |

## 8. Agent: TuTin "hành động thay người dùng" ở đâu

Đề thi định nghĩa trợ lý AI là *hiểu nhu cầu và hành động thay người dùng*. Mỗi nguyên tắc dưới đây phải **nhìn thấy được trong demo**:

| Nguyên tắc | Người dùng thấy gì |
|---|---|
| Tự lập kế hoạch, tự chọn công cụ | Màn "TuTin đang làm" hiện kế hoạch trước, mỗi món ra kế hoạch khác nhau |
| Hỏi lại khi thiếu | Một câu hỏi kèm nút trả lời nhanh, không phải form |
| Tự kiểm chứng | Bước "Đối chiếu nguồn", có dòng "đã loại 2 giá không có nguồn" |
| Tự chọn độ sâu | Món 50k xong nhanh, món 15 triệu kiểm tra kỹ hơn |
| Hành động tiếp | Canh giá, soạn câu hỏi cho shop, gửi người thân, mở nơi mua tốt nhất |
| Minh bạch | Mọi giá có link + thời điểm; danh sách nguồn ở cuối thẻ |

## 9. Nguyên tắc sản phẩm (dùng để giải quyết tranh cãi)

1. **Không chắc thì nói không chắc.** Có kết luận "Chưa đủ dữ liệu", không đoán.
2. **Gợi ý, không chặn.** Người dùng luôn là người quyết định.
3. **Một ô nhập, một nút.** Không form, không đăng nhập.
4. **Nguồn trước, lời sau.** Không có nguồn thì không hiển thị.
5. **Hoa hồng không ảnh hưởng xếp hạng.** Ghi rõ trên giao diện.
6. **Không dùng logo, tên hay giao diện MoMo** khi chưa được ban tổ chức cho phép.

## 10. Kiếm tiền và lộ trình (để trả lời giám khảo)

- **Kiếm tiền:** hoa hồng affiliate khi người dùng mua qua link gợi ý (xếp hạng độc lập với hoa hồng). Sau này: gói gia đình (canh giá, nhận cảnh báo cho bố mẹ).
- **Hợp với MoMo:** TuTin có thể thành tính năng "Hỏi trước khi mua" trong ví, gọi trước khi người dùng trả tiền cho một đơn hàng. Đây là **lộ trình**, không phải MVP.
- **Lộ trình:** bong bóng nổi trên Android, extension, lịch sử giá, cảnh báo cộng đồng về shop lừa đảo.

## 11. Rủi ro

| Rủi ro | Mức | Cách giảm |
|---|---|---|
| Shopee Affiliate / Accesstrade duyệt chậm hoặc từ chối | Cao | Spike ngày 1 (SAA-11); dự phòng: Tiki + web chính hãng + tìm kiếm web |
| Hạn nộp chưa xác nhận (có thể 03/12) | Cao | Lập kế hoạch theo 03/12; PM xác nhận trên trang chính thức |
| Agent chậm hơn 45 giây | Trung bình | Giới hạn bước, chạy công cụ song song, cache 24h, giảm độ sâu cho món rẻ |
| Báo nhầm "lừa đảo" món chính hãng | Trung bình | Luật cứng cho tín hiệu nặng; kiểm bằng bộ đánh giá; câu chữ "dấu hiệu", không "kết tội" |
| So khớp sai mẫu / phiên bản → "rẻ hơn" sai | Trung bình | Chỉ gợi ý khi khớp chắc chắn; hiện rõ tên mẫu để người dùng tự đối chiếu |
| Hết tiền API giữa thời gian chấm | Thấp | Giới hạn lượt / IP, cache, cảnh báo chi phí |

## 12. Câu hỏi còn mở

| # | Câu hỏi | Ai trả lời | Hạn |
|---|---|---|---|
| Q1 | Hạn nộp chính thức là ngày nào? | PM | 27/11 |
| Q2 | Ban tổ chức có cấp AWS / Bedrock không? | PM | 27/11 |
| Q3 | Ai làm vai trò AI / BE / FE / PM? | Cả đội | 26/11 |
| Q4 | API key Claude và ngân sách (khuyến nghị đặt hạn mức chi) | Trưởng nhóm | 26/11 |
| Q5 | Shopee Affiliate VN có cho dùng Open API không? | Kết quả SAA-10, SAA-11 | 28/11 |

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
