# TuTin – hệ thiết kế "phiếu kiểm"

Tài liệu này ghi các quyết định giao diện lâu dài. Sản phẩm: xem `PRODUCT.md` và `docs/01`, `docs/03`. Màu và cỡ chữ nằm trong code ở `app/globals.css` (khối `@theme`); nút và ô nhập dùng chung ở `components/ui.tsx`.

## Ý tưởng

Kết quả kiểm tra là một **phiếu kiểm**: phần màu phía trên là kết luận, một đường răng cưa (`.perforation`), phần trắng phía dưới là các lý do, mỗi lý do có số nguồn bấm được. Người dùng đọc từ trên xuống: kết luận, lý do, việc nên làm, chi tiết.

## Màu

| Token | Giá trị | Dùng cho |
|---|---|---|
| `paper` | `#f3f6f3` | Nền trang (giấy hơi ngả xanh) |
| `surface` | `#ffffff` | Thẻ, ô nhập |
| `ink` / `ink-2` / `ink-3` | `#12201b` / `#3f4f48` / `#5b6a64` | Chữ chính / chữ phụ / chú thích. Cả ba đạt ≥ 4,5:1 trên `surface` và `paper` |
| `line` / `line-strong` | `#d9e2dd` / `#b4c3bb` | Đường kẻ / viền ô nhập |
| `brand` | `#0b5d47` | Nút chính, liên kết, trạng thái đang chạy. Chữ trắng trên nền này ≈ 7,9:1 |
| `go` / `wait` / `stop` / `unknown` | xanh lá / hổ phách / đỏ / xám xanh | Chỉ dùng cho 4 kết luận và mức dấu hiệu. Mỗi màu có `-soft` (nền) và `-line` (viền) |

Màu kết luận luôn đi kèm chữ và biểu tượng, không dựa vào màu một mình. Nền sáng cố định vì người dùng thường mở trên điện thoại giữa ban ngày.

## Chữ

- Một họ chữ: **Be Vietnam Pro** (400–800), thiết kế cho dấu tiếng Việt. Ảnh xem trước `/r/[id]` dùng cùng font.
- Cỡ chữ thân bài 18px (`text-lg`), chú thích 16px; không có chữ dưới 14px. Nút "Chữ lớn" phóng toàn trang lên 125% (mọi cỡ đều theo rem).
- Tiêu đề đậm 800, khoảng chữ hơi khít (−0,02em), `text-wrap: balance`. Con số giá dùng `tabular-nums`.

## Thành phần

- **Nút:** `btn.primary` (cao 56px, nền brand), `btn.danger` (kết luận Đừng mua), `btn.secondary`, `btn.outline`, `btn.quiet` (liên kết dạng chữ). Không tạo kiểu nút riêng ở từng màn.
- **Ô nhập:** `field`: viền `line-strong`, khi focus viền brand và quầng mờ 4px.
- **Thẻ:** `card`: bo 16px, viền `line`, bóng mềm có độ lệch. Không lồng thẻ trong thẻ; danh sách bên trong thẻ chia bằng đường kẻ.
- **Số nguồn:** ô vuông nhỏ có số (`Refs`) ngay sau câu, bấm nhảy tới danh sách nguồn.
- **Tiến trình:** 4 bước nối bằng đường dọc; đoạn đã xong tô brand; bước đang chạy in đậm, dòng phụ màu brand.

## Chuyển động

Chỉ một khoảnh khắc: phiếu kết luận "đóng dấu" khi hiện (`.stamp`, 420ms, ease-out-expo, phóng từ 97%). Các chuyển trạng thái khác 150–200ms. Tắt hết khi người dùng chọn giảm chuyển động.

## Không làm

Nhãn nhỏ phía trên tiêu đề, chữ tô gradient, viền màu dày một bên thẻ, emoji thay biểu tượng, lưới thẻ biểu tượng giống nhau, nền tối chọn theo thói quen, màu thương hiệu của MoMo.
