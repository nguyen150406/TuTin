# 05 · Kế hoạch triển khai – TuTin

> Phiên bản 1.0 · 26/11/2026 · Người giữ: PM
> Backlog chi tiết: Jira project **SAA** (https://nguyentd06.atlassian.net/jira/software/projects/SAA). Mã `[x.y]` trong tên task khớp với [07-backlog.md](07-backlog.md).
> Lập theo hạn nộp **03/12/2026 23:59** (chưa xác nhận chính thức – xem Q1 trong PRD).

## 1. Mốc

| Ngày | Mốc | Kiểm tra bằng |
|---|---|---|
| **26/11** | Repo + staging chạy; đã đăng ký affiliate; tài liệu được cả đội duyệt | Link staging mở được |
| **27/11** | Spike nguồn dữ liệu xong; chốt nguồn chính / dự phòng | Bảng kết quả SAA-11 |
| **28/11** | Agent chạy từ đầu tới cuối trong terminal: link → kết luận có nguồn | 10 link của spike |
| **29/11** | **Hết Sprint 1:** trên staging, dán link → thấy từng bước → kết luận + lý do + chỗ rẻ hơn | Demo nội bộ, quay lại màn hình |
| **01/12** | Canh giá, soi review, món thay thế, trang chia sẻ | Chạy bộ đánh giá lần 2 |
| **02/12** | **Khóa tính năng 18:00.** Production + tên miền; chỉ sửa lỗi sau mốc này | Người ngoài đội thử bằng 4G |
| **03/12** | Video, slide, hướng dẫn, zip. **Nộp trước 18:00** (dư 6 giờ) | Ảnh chụp xác nhận nộp |
| 04–11/12 | Giữ production chạy; chuẩn bị chung kết nếu vào top 5 | Theo dõi uptime |

## 2. Sprint

| Sprint | Thời gian | Mục tiêu sprint | Nhãn trên Jira |
|---|---|---|---|
| Sprint 1 | 26/11 – 29/11 | Phần lõi chạy được từ đầu tới cuối trên staging | `Sprint-1` (22 task) |
| Sprint 2 | 30/11 – 03/12 | Hoàn thiện, production, hồ sơ, nộp | `Sprint-2` (21 task) |
| Sprint 3 | 04/12 – 11/12 | Chung kết (chỉ khi vào top 5) | `Sprint-3` |

## 3. Đường găng (không được trễ)

```
SAA-10 đăng ký ─┐
SAA-11 spike ───┼─► SAA-15..21 công cụ ─► SAA-22 vòng lặp ─► SAA-24/27/28 kiểm chứng + kết luận ─► SAA-41 thẻ kết quả ─► SAA-48 production ─► SAA-53 video
SAA-12 repo ────┘                                   └─► SAA-26 SSE ─► SAA-40 màn "đang làm"
```
FE không chờ BE: dùng dữ liệu giả đúng schema ([02-kien-truc.md](02-kien-truc.md) mục 5 và 8) từ ngày 27/11.

## 4. Định nghĩa "Xong" (áp dụng mọi task)

- Đạt "Tiêu chí xong" ghi trong task Jira.
- Đã merge vào `main` và chạy được trên staging.
- Không làm giảm chỉ số của bộ đánh giá (với task AI).
- Tài liệu được cập nhật nếu task thay đổi hợp đồng (schema, sự kiện SSE, phạm vi).

## 5. Thứ tự cắt khi trễ

1. Medium của Sprint 2: SAA-25, 33, 35, 37, 42, 43, 49 (≈ 12 SP)
2. SAA-32 món thay thế → giữ 1 món thay vì 3
3. SAA-29 soi review → chỉ giữ "review ngoài sàn nói gì"
4. SAA-17 / SAA-18 nếu affiliate chưa duyệt → dùng Tiki + web chính hãng + tìm kiếm web

**Không bao giờ cắt:** production ổn định, thẻ kết quả, tự kiểm chứng nguồn, 4 hồ sơ nộp.

## 6. Nhịp làm việc

- Họp nhanh 15 phút mỗi sáng: hôm qua xong gì, hôm nay làm gì, đang kẹt gì.
- Cập nhật trạng thái task trên Jira trong ngày.
- Cuối Sprint 1 (29/11 tối): demo nội bộ 20 phút + chỉnh lại Sprint 2.
- Mọi thay đổi phạm vi đi qua PM và ghi vào [06-quyet-dinh.md](06-quyet-dinh.md).

## 7. Quy ước repo

- Nhánh `main` luôn deploy được; làm việc trên nhánh `saa-<số>-<mô-tả>` (vd `saa-15-parse-link`).
- Commit / PR ghi mã task: `SAA-15: đọc link rút gọn Shopee`.
- Không commit `.env`, key, dữ liệu cá nhân.
