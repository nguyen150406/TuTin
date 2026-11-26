# 05 · Kế hoạch triển khai – TuTin

> Phiên bản 1.1 · 26/11/2026 · Người giữ: người làm Web & hồ sơ
> Backlog chi tiết: Jira project **SAA** (https://nguyentd06.atlassian.net/jira/software/projects/SAA). Mã `[x.y]` trong tên task khớp với [07-backlog.md](07-backlog.md). **Ưu tiên và sprint do Jira quyết định**; file này chỉ tóm tắt.
> Lập theo hạn nộp **03/12/2026 23:59** (chưa xác nhận chính thức – Q1 trong PRD).

## 1. Mốc

| Ngày | Mốc | Kiểm tra bằng |
|---|---|---|
| **26/11** | Tài liệu được cả đội duyệt; đã đăng ký affiliate; repo đã tạo | Epic E0 trên Jira = Done |
| **27/11** | Staging chạy; spike nguồn dữ liệu xong; 10 món đánh giá đầu tiên; FE có dữ liệu mẫu đúng schema | Link staging; bảng kết quả SAA-11 |
| **28/11** | Agent chạy từ đầu tới cuối: link / tên → kết luận có nguồn đã kiểm chứng | 10 món đánh giá đầu tiên |
| **29/11** | **Hết Sprint 1:** trên staging, dán link → thấy từng bước → thẻ kết quả (kết luận, lý do, chỗ rẻ hơn, nguồn). Đủ 30 món đánh giá; chạy tập dev lần 1 | Demo nội bộ, quay lại màn hình |
| **01/12** | Canh giá, trang chia sẻ, soi review, món thay thế; cache + giới hạn lượt + hạn mức chi phí; chạy tập dev lần 2 | Báo cáo đánh giá |
| **02/12** | **Khóa tính năng 12:00.** Production + tên miền + email; chạy tập giữ lại; **quay video buổi tối**; bản nháp slide | Người ngoài đội thử bằng 4G trên iPhone và Android |
| **03/12** | Hoàn thiện slide (khóa vĩnh viễn, dùng luôn cho chung kết), hướng dẫn 1 trang (có link `?code=`), zip mã nguồn. **Nộp trước 18:00** | Ảnh chụp xác nhận nộp |
| 04–11/12 | Giữ production chạy tới hết chung kết; chuẩn bị chung kết nếu vào top 5 | Theo dõi uptime |

## 2. Đội 2 người – phân vai

Nhãn AI / BE / FE / PM trên Jira là **loại việc**. Hai người chia theo khối:

| Người | Khối | Nhãn chính | Việc chính Sprint 1 |
|---|---|---|---|
| **A – Agent** | Bộ não agent + dữ liệu | AI | 1.2 spike, 2.5 web, 2.7 so khớp, 3.1 vòng lặp, 4.1 kết luận, 4.3 lừa đảo, 4.4 chỗ rẻ hơn |
| **B – Web & hồ sơ** | Nền tảng, giao diện, hồ sơ | BE, FE, PM | 1.1, 1.3 repo, 1.4 DB, 1.5 bộ đánh giá, 2.1 đọc link, 2.2 Tiki, 3.3 kiểm chứng, 3.5 SSE, 3.6 schema, 6.1–6.3 giao diện |

Ai giữ vai nào: cả đội chốt (Q3), rồi gán người trên Jira.

## 3. Sprint

| Sprint | Thời gian | Mục tiêu | Khối lượng |
|---|---|---|---|
| Sprint 1 | 26/11 – 29/11 | Phần lõi chạy từ đầu tới cuối trên staging, không phụ thuộc affiliate | 19 task · 51 SP |
| Sprint 2 | 30/11 – 03/12 | Hành động thay người dùng, production, hồ sơ, nộp | 18 task · 46 SP |
| Sprint 3 | 04/12 – 11/12 | Chung kết (chỉ khi vào top 5) | 3 task · 5 SP |
| Backlog | — | Medium + Low, chỉ làm khi dư thời gian | 8 task · 14 SP |

**Nói thẳng:** khoảng 25 SP mỗi người mỗi sprint là **rất nặng**, kể cả khi dùng AI hỗ trợ viết code. Tối 28/11 mà agent chưa chạy được từ đầu tới cuối thì cắt ngay theo mục 6, không chờ hết sprint.

## 4. Đường găng (không được trễ)

```
SAA-11 spike ─┐
SAA-12 repo ──┼─► SAA-15 đọc link ─► SAA-19 web + SAA-16 Tiki ─► SAA-22 vòng lặp ─► SAA-24/27/28 kiểm chứng + kết luận ─► SAA-41 thẻ kết quả ─► SAA-48 production ─► SAA-53 video
SAA-14 đánh giá ─┘                                     └─► SAA-26 SSE ─► SAA-40 màn "đang làm"
```

Shopee / TikTok affiliate (SAA-17, 18) **không** nằm trên đường găng. B làm giao diện trên dữ liệu mẫu đúng schema ([02-kien-truc.md](02-kien-truc.md) mục 5 và 8) từ 27/11, không chờ agent.

## 5. Định nghĩa "Xong" (mọi task)

- Đạt "Tiêu chí xong" ghi trong task Jira.
- Đã merge vào `main` và chạy được trên staging.
- Task AI: không làm giảm chỉ số trên tập dev ([04-danh-gia.md](04-danh-gia.md) mục 3).
- Đổi hợp đồng (schema, sự kiện SSE, phạm vi) → tài liệu được sửa trong cùng PR.

## 6. Thứ tự cắt khi trễ

1. Mọi task Backlog (đã cắt sẵn).
2. SAA-32 món thay thế → giữ 1 món thay vì 3.
3. SAA-29 soi review → chỉ giữ "review ngoài sàn nói gì".
4. SAA-20 review độc lập → gộp vào prompt của SAA-19.
5. SAA-17 / SAA-18 nếu affiliate chưa duyệt trước 01/12.
6. SAA-36 trang chia sẻ → chỉ nút sao chép link, bỏ ảnh xem trước.

**Không bao giờ cắt:** production ổn định, thẻ kết quả, kiểm chứng nguồn, cache + giới hạn lượt, 4 hồ sơ nộp.

## 7. Nhịp làm việc

- Họp nhanh 15 phút mỗi sáng: hôm qua xong gì, hôm nay làm gì, đang kẹt gì.
- Cập nhật trạng thái task trên Jira trong ngày.
- Tối 29/11: demo nội bộ 20 phút + chỉnh lại Sprint 2.
- Mọi thay đổi phạm vi ghi vào [06-quyet-dinh.md](06-quyet-dinh.md).

## 8. Quy ước repo

- Nhánh `main` luôn deploy được; làm việc trên nhánh `saa-<số>-<mô-tả>` (vd `saa-15-parse-link`).
- Commit / PR ghi mã task: `SAA-15: đọc link rút gọn Shopee`.
- Không commit `.env`, key, dữ liệu cá nhân, báo cáo đánh giá thô.

## 9. Hồ sơ nộp (đối chiếu đề thi)

| Yêu cầu | Task | Ghi chú |
|---|---|---|
| Sản phẩm dùng được trực tuyến | SAA-48 | Không ngủ, chạy ít nhất tới hết 11/12 |
| Hướng dẫn 1 trang A4 (PDF) | SAA-50 | Link có `?code=` cho giám khảo; 3 kịch bản thử nhanh |
| Mã nguồn .zip + README | SAA-51 | `.env.example`; thiếu key affiliate / email thì tính năng đó tự tắt; không kèm `.env` |
| Slide ≤ 10 trang (PDF) | SAA-52 | Khóa sau khi nộp, dùng luôn cho chung kết → làm với chất lượng chung kết; số liệu chỉ lấy từ báo cáo đánh giá |
| Video ≤ 3 phút (MP4) | SAA-53 | Quay tối 02/12 trên production; che tên shop thật |
