# 05 · Kế hoạch triển khai – TuTin

> Phiên bản 1.2 · 26/11/2026 · Người giữ: A
> Backlog chi tiết: Jira project **SAA** (https://nguyentd06.atlassian.net/jira/software/projects/SAA). Mã `[x.y]` trong tên task khớp với [07-backlog.md](07-backlog.md). **Ưu tiên và sprint do Jira quyết định**; file này chỉ tóm tắt.
> Lập theo hạn nộp **03/12/2026 23:59** (chưa xác nhận chính thức – Q1 trong PRD).

## 1. Mốc

| Ngày | Mốc | Kiểm tra bằng |
|---|---|---|
| **26/11** | Tài liệu được cả đội duyệt; đã đăng ký affiliate; repo đã tạo | Epic E0 trên Jira = Done |
| **27/11** | Staging chạy; spike nguồn dữ liệu xong; 10 món đánh giá đầu tiên; FE có dữ liệu mẫu đúng schema. **B:** spike nhận dạng tư thế + hiệu chỉnh tỉ lệ | Link staging; bảng kết quả SAA-11 và spike 10.1 |
| **28/11** | Agent chạy từ đầu tới cuối: link / tên → kết luận có nguồn đã kiểm chứng | 10 món đánh giá đầu tiên |
| **29/11** | **Hết Sprint 1:** trên staging, dán link → thấy từng bước → thẻ kết quả (kết luận, lý do, chỗ rẻ hơn, nguồn). Đủ 30 món đánh giá; chạy tập dev lần 1. **A:** xong điểm nối TryOn (10.0). **B:** màn tạo hồ sơ + API size-info chạy trên dữ liệu mẫu | Demo nội bộ, quay lại màn hình |
| **01/12** | Canh giá, trang chia sẻ; cache + giới hạn lượt + hạn mức chi phí; chạy tập dev lần 2. **B:** thử đồng hồ / kính / túi chạy trên dữ liệu thật | Báo cáo đánh giá |
| **02/12** | **Khóa tính năng 12:00**, đồng thời **quyết định bật / tắt TryOn** theo [02](02-kien-truc.md) mục 14.7. Production + tên miền + email; chạy tập giữ lại; **quay video buổi tối**; bản nháp slide | Người ngoài đội thử bằng 4G trên iPhone và Android |
| **03/12** | Hoàn thiện slide (khóa vĩnh viễn, dùng luôn cho chung kết), hướng dẫn 1 trang (có link `?code=`), zip mã nguồn. **Nộp trước 18:00** | Ảnh chụp xác nhận nộp |
| 04–11/12 | Giữ production chạy tới hết chung kết; chuẩn bị chung kết nếu vào top 5 | Theo dõi uptime |

## 2. Đội 2 người – phân vai (cập nhật 26/11)

Nhãn AI / BE / FE / PM trên Jira là **loại việc**. Phân vai:

| Người | Khối | Phụ trách |
|---|---|---|
| **A – bạn** | Toàn bộ phần lõi: agent, backend, giao diện chính, hồ sơ nộp | Epic E1–E9 + task 10.0 (điểm nối cho TryOn) |
| **B – đồng đội** | Module Thử đồ đúng kích thước (TryOn) | Epic E10 (10.1–10.10), làm trong ranh giới [02](02-kien-truc.md) mục 14 |

Hai người chỉ gặp nhau ở **hợp đồng** trong [02](02-kien-truc.md) mục 14.3–14.4. Đổi hợp đồng phải cả hai đồng ý.

**Lưu ý cân bằng:** A gánh khoảng 78 SP, B khoảng 22 SP. Nếu B xong TryOn sớm hoặc TryOn bị tắt, B nên nhận ngay: 8.4 video, 1.5 bộ đánh giá, 6.x giao diện.

## 3. Sprint

| Sprint | Thời gian | Mục tiêu | Khối lượng |
|---|---|---|---|
| Sprint 1 | 26/11 – 29/11 | Phần lõi chạy từ đầu tới cuối trên staging, không phụ thuộc affiliate; TryOn có hồ sơ + trích kích thước | 23 task · 61 SP (A 53, B 8) |
| Sprint 2 | 30/11 – 03/12 | Canh giá, chia sẻ, production, hồ sơ, nộp; TryOn đặt đồ đúng tỉ lệ | 18 task · 39 SP (A 25, B 14) |
| Sprint 3 | 04/12 – 11/12 | Chung kết (chỉ khi vào top 5) | 3 task · 5 SP |
| Backlog | — | Chỉ làm khi dư thời gian | 15 task · 35 SP |

**Nói thẳng:** 53 SP cho một người trong Sprint 1 là **vượt sức**, kể cả khi dùng AI hỗ trợ viết code. Hai việc bắt buộc: (1) A dùng Claude Code / AI tối đa cho phần giao diện và code lặp lại; (2) tối 28/11 mà agent chưa chạy được từ đầu tới cuối thì cắt ngay theo mục 6, không chờ hết sprint.

## 4. Đường găng (không được trễ)

```
SAA-11 spike ─┐
SAA-12 repo ──┼─► SAA-15 đọc link ─► SAA-19 web + SAA-16 Tiki ─► SAA-22 vòng lặp ─► SAA-24/27/28 kiểm chứng + kết luận ─► SAA-41 thẻ kết quả ─► SAA-48 production ─► SAA-53 video
SAA-14 đánh giá ─┘                                     └─► SAA-26 SSE ─► SAA-40 màn "đang làm"
```

Shopee / TikTok affiliate (SAA-17, 18) và TryOn (E10) **không** nằm trên đường găng. Giao diện làm trên dữ liệu mẫu đúng schema ([02-kien-truc.md](02-kien-truc.md) mục 5 và 8) từ 27/11, không chờ agent. B làm TryOn trên dữ liệu mẫu đúng hợp đồng mục 14 cho tới khi A xong 10.0.

## 5. Định nghĩa "Xong" (mọi task)

- Đạt "Tiêu chí xong" ghi trong task Jira.
- Đã merge vào `main` và chạy được trên staging.
- Task AI: không làm giảm chỉ số trên tập dev ([04-danh-gia.md](04-danh-gia.md) mục 3).
- Đổi hợp đồng (schema, sự kiện SSE, phạm vi) → tài liệu được sửa trong cùng PR.

## 6. Thứ tự cắt khi trễ

**Phần lõi (A):**
1. Mọi task Backlog (đã cắt sẵn, gồm cả affiliate, soi review, món thay thế, hỏi lại).
2. SAA-36 trang chia sẻ → chỉ nút sao chép link, bỏ ảnh xem trước.
3. SAA-34 canh giá → bỏ cron, chỉ giữ "kiểm tra lại giá ngay" khi bấm nút.
4. SAA-16 Tiki → bỏ, dùng `read_page` trang sản phẩm.
5. SAA-45 trạng thái lỗi → một thông báo chung + nút Thử lại.

**TryOn (B):** cắt giày (10.7) trước, rồi quần áo (10.6). 12:00 ngày 02/12 chưa đạt [02](02-kien-truc.md) mục 14.7 thì tắt `TRYON_ENABLED`.

**Không bao giờ cắt:** production ổn định, thẻ kết quả, kiểm chứng nguồn, cache + giới hạn lượt, 4 hồ sơ nộp.

## 7. Nhịp làm việc

- Họp nhanh 15 phút mỗi sáng: hôm qua xong gì, hôm nay làm gì, đang kẹt gì.
- Cập nhật trạng thái task trên Jira trong ngày.
- Tối 29/11: demo nội bộ 20 phút + chỉnh lại Sprint 2.
- Mọi thay đổi phạm vi ghi vào [06-quyet-dinh.md](06-quyet-dinh.md).

## 8. Quy ước repo

- Nhánh `main` luôn deploy được; làm việc trên nhánh `saa-<số>-<mô-tả>` (vd `saa-15-parse-link`).
- Commit / PR ghi mã task: `SAA-15: đọc link rút gọn Shopee`.
- Jira tự chuyển trạng thái: tạo nhánh → In Progress, mở PR → In Review, merge → Done. Chi tiết CI / CD / vận hành ở [08-van-hanh.md](08-van-hanh.md).
- Không commit `.env`, key, dữ liệu cá nhân, báo cáo đánh giá thô.

## 9. Hồ sơ nộp (đối chiếu đề thi)

| Yêu cầu | Task | Ghi chú |
|---|---|---|
| Sản phẩm dùng được trực tuyến | SAA-48 | Không ngủ, chạy ít nhất tới hết 11/12 |
| Hướng dẫn 1 trang A4 (PDF) | SAA-50 | Link có `?code=` cho giám khảo; 3 kịch bản thử nhanh |
| Mã nguồn .zip + README | SAA-51 | `.env.example`; thiếu key affiliate / email thì tính năng đó tự tắt; không kèm `.env` |
| Slide ≤ 10 trang (PDF) | SAA-52 | Khóa sau khi nộp, dùng luôn cho chung kết → làm với chất lượng chung kết; số liệu chỉ lấy từ báo cáo đánh giá |
| Video ≤ 3 phút (MP4) | SAA-53 | Quay tối 02/12 trên production; che tên shop thật; chỉ quay TryOn nếu đã bật; dùng ảnh của thành viên đội (có đồng ý) |
