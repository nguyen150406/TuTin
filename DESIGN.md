---
name: TuTin — Báo Tiêu Dùng
description: Hệ thiết kế "Báo Tiêu Dùng" — nền giấy ấm sáng rõ ngoài trời, chữ serif biên tập kết hợp Be Vietnam Pro ≥ 18px, nhấn mạnh kết luận có trích dẫn nguồn [1].
colors:
  paper: "#faf6ee"
  surface: "#ffffff"
  surface-alt: "#f2ece0"
  ink: "#171513"
  ink-2: "#433e37"
  ink-3: "#655e54"
  line: "#ddd5c7"
  line-strong: "#b3a896"
  brand: "#162a45"
  brand-hover: "#0f1f34"
  brand-ink: "#162a45"
  brand-soft: "#e9eef4"
  accent: "#993a10"
  go: "#13663b"
  go-soft: "#e8f3ec"
  go-line: "#a8d4ba"
  wait: "#8a4900"
  wait-soft: "#fdf2de"
  wait-line: "#ebc687"
  stop: "#b42318"
  stop-soft: "#fceceb"
  stop-line: "#eeb4af"
  unknown: "#42526a"
  unknown-soft: "#eef1f5"
  unknown-line: "#c6cfd9"
typography:
  display:
    fontFamily: "Newsreader, Georgia, serif"
    fontSize: "2.375rem"
    fontWeight: 600
    lineHeight: 1.18
    letterSpacing: "-0.02em"
  display-mobile:
    fontFamily: "Newsreader, Georgia, serif"
    fontSize: "2rem"
    fontWeight: 600
    lineHeight: 1.18
    letterSpacing: "-0.02em"
  heading:
    fontFamily: "Newsreader, Georgia, serif"
    fontSize: "1.875rem"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "-0.02em"
  verdict:
    fontFamily: "Newsreader, Georgia, serif"
    fontSize: "1.75rem"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "-0.015em"
  title:
    fontFamily: "Newsreader, Georgia, serif"
    fontSize: "1.625rem"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "-0.015em"
  subtitle:
    fontFamily: "Newsreader, Georgia, serif"
    fontSize: "1.375rem"
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "-0.01em"
  body:
    fontFamily: "Be Vietnam Pro, system-ui, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 400
    lineHeight: 1.6
    letterSpacing: "normal"
  mono:
    fontFamily: "JetBrains Mono, monospace"
    fontSize: "0.875rem"
    fontWeight: 500
    lineHeight: 1.4
    letterSpacing: "normal"
rounded:
  sm: "4px"
  md: "6px"
  lg: "8px"
  pill: "9999px"
spacing:
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.brand}"
    textColor: "{colors.surface}"
    rounded: "{rounded.md}"
    padding: "12px 24px"
    height: "56px"
  button-danger:
    backgroundColor: "{colors.stop}"
    textColor: "{colors.surface}"
    rounded: "{rounded.md}"
    padding: "12px 24px"
    height: "56px"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "12px 20px"
    height: "52px"
---

# TuTin — Hệ thiết kế "Báo Tiêu Dùng"

## Overview

TuTin mang tinh thần **tòa soạn kiểm chứng tiêu dùng độc lập**: đặt kết luận kiểm chứng lên đầu bằng chữ serif có uy tín biên tập (`Newsreader`), trình bày lý do bằng chữ thân thiện dễ đọc (`Be Vietnam Pro` tối thiểu 18px) trên nền giấy ấm dịu nắng (`#FAF6EE`), và nối từng nhận định về nguồn thật qua thẻ trích dẫn `[1]`, `[2]`.

Thiết kế được tổng hợp từ ba hướng thử nghiệm (Stage 2–3): giữ độ tin cậy báo chí của **Direction A (Báo Tiêu Dùng)**, kết hợp khung cảnh báo khẩn cấp nền đỏ đặc chữ trắng + 3 bước làm ngay của **Direction B** cho tình huống `Rủi ro cao`, và bảng thông số ngân hàng/tài khoản gãy gọn của **Direction C**.

## Colors

- **Nền giấy ấm (`paper: #FAF6EE`) & Tờ trắng (`surface: #FFFFFF`):** giảm chói khi mở điện thoại ngoài trời nắng; phân tách cột giới thiệu (`paper`) và vùng nhập/kết quả (`surface`), cùng dải phụ (`surface-alt: #F2ECE0`).
- **Mực chữ (`ink: #171513`, `ink-2: #433E37`, `ink-3: #655E54`):** mọi cấp chữ đều đạt tương phản WCAG AA (`≥ 4,5:1`, riêng `ink` ~16,5:1) trên cả `paper`, `surface` và `surface-alt`.
- **Màu hành động chính (`brand: #162A45` — Xanh Phổ mực báo) & điểm nhấn biên tập (`accent: #993A10` — Gạch nung):** tách biệt hoàn toàn khỏi 4 màu kết luận và khỏi màu MoMo. Không dùng màu vàng/hổ phách cho nút bấm chính để tránh nhầm với trạng thái `Cân nhắc`.
- **Màu ngữ nghĩa (`go`, `wait`, `stop`, `unknown`):**
  - Kết luận khẩn cấp (`rui_ro_cao`, `dung_mua`) dùng **nền đỏ đặc `stop` (`#B42318`) + chữ trắng** ở phần đầu phiếu để chặn thao tác chuyển tiền/mua hàng ngay lập tức trong nắng gắt.
  - Các kết luận khác (`nen_mua`, `co_co_so`, `can_nhac`, `can_bo_sung`, `chua_thay_dau_hieu`, `chua_du_du_lieu`) dùng nền `-soft` viền kẻ kép / đường chỉ rõ nét kết hợp biểu tượng và chữ rõ ràng, không chỉ dựa vào màu.

## Typography

- **Hiển thị & Kết luận (`Newsreader`, 500–700, subset `vietnamese`):** dùng cho tiêu đề chính trang chủ (`clamp(1.875rem, 4vw, 2.5rem)`), wordmark, và tiêu đề kết luận. Luôn giữ `line-height: 1.18–1.25` để dấu thanh tiếng Việt (`ễ`, `ặ`, `ở`) không đụng dòng trên.
- **Thân bài, Bảng giá & Nút bấm (`Be Vietnam Pro`, 400–700):** thân bài mặc định `18px` (`text-lg`), chú thích và nhãn phụ tối thiểu `16px` (`text-base`), số nguồn tối thiểu `14px` (`text-sm`). Giá tiền VND và số đếm dùng `Be Vietnam Pro` với `tabular-nums` (không dùng font monospace có số `0` gạch chéo cho giá tiền).
- **Monospace (`JetBrains Mono`):** chỉ dùng cho dữ liệu kỹ thuật thật như số tài khoản đã che (`•••• 4321`), mã BIN, số thứ tự nguồn `[1]`, tên miền lạ.
- **Chế độ chữ lớn:** nút `Chữ lớn` (`min-h-12`, `≥ 48px`) phóng toàn bộ cỡ `rem` lên `125%`.

## Layout

- **Trang chủ Desktop (`max-w-5xl`):** bố cục bất đối xứng 2 cột (`5fr / 7fr`) chia bằng đường kẻ mảnh `1px`: cột trái đặt tiêu đề biên tập, chỉ mục 3 chế độ (`01 Mua hàng`, `02 Chuyển tiền`, `03 Đổi trả`) và cam kết kiểm chứng; cột phải là vùng thao tác trắng sạch sẽ.
- **Trang chủ Mobile (`< 768px`):** dải 3 tab ngang có đường gạch chân `accent` (`min-h-12` mỗi tab), tiêu đề ngắn gọn, ô nhập và nút chính rộng 100% đặt ngay trong tầm ngón cái.
- **Trang tiến trình, kết quả & quản lý người thân (`max-w-2xl` / `max-w-3xl`):** tập trung một trục đọc dọc từ trên xuống: Kết luận → Việc làm ngay (nếu rủi ro cao) → Lý do / Dấu hiệu có trích dẫn → Hành động → Chi tiết đối chiếu → Danh sách nguồn `[1]`.

## Elevation & Depth

- Hạn chế tối đa bóng đổ lan rộng kiểu mẫu có sẵn. Độ phân lớp đến từ **đường kẻ mảnh `1px` (`line`)**, **đường kẻ đôi (`border-double`)** ở đầu phiếu kết luận, và sự chuyển sắc nhẹ giữa nền `paper` (`#FAF6EE`), `surface-alt` (`#F2ECE0`), và tờ `surface` (`#FFFFFF`).

## Shapes

- Bo góc kiến trúc gọn (`4px–8px`, mặc định `6px` cho nút/ô nhập, `8px` cho khung phiếu) — nhất quán với phong cách báo in/biên bản kiểm chứng. Nút `Chữ lớn` và thẻ đếm nguồn dùng `rounded-full` hoặc `rounded` (`4px`) nhẹ để phân biệt với nút hành động chính.

## Components

- **Nút (`components/ui.tsx`):** `btn.primary` (`min-h-14` / `56px`, nền `#162A45`), `btn.danger` (`56px`, nền `#B42318`), `btn.secondary` (`min-h-13` / `52px`, viền `#171513`), `btn.outline` (`min-h-13`), `btn.quiet` (`min-h-12` / `48px` cho liên kết văn bản). Mọi control phụ (tab, chọn ảnh QR, micro, `Chữ lớn`, chép câu hỏi) đều tối thiểu `48px`.
- **Phiếu kết luận (`result-card.tsx`, `case-card.tsx`, `advice-card.tsx`):** bỏ thẻ lồng thẻ; các phần phụ mở rộng phân cách bằng `border-t border-line`. Riêng phiếu thanh toán dùng bảng key-value (`Ngân hàng`, `Số tài khoản`, `Tra tên tài khoản`, `Cảnh báo`) sạch sẽ, tiếng Việt dễ hiểu.
- **Trích dẫn nguồn (`Refs`):** ô vuông nhỏ `[1]` (`min-w-7 min-h-7`, `14px`) bấm cuộn tới mục nguồn tương ứng bên dưới.

## Interaction & Motion

- Chỉ một khoảnh khắc chuyển động có chủ đích: phiếu kết luận hiện ra nhẹ nhàng (`.stamp`, `320ms`, `cubic-bezier(0.16, 1, 0.3, 1)`). Mọi chuyển đổi trạng thái ở mức `150ms` và tự tắt khi bật `prefers-reduced-motion`.
- Không tự gửi dữ liệu hay tự thay đổi trạng thái hộ người dùng (chép khiếu nại, thêm lịch `.ics`, báo người thân đều do người dùng chủ động bấm).

## Do's and Don'ts (Anti-Patterns)

- **Nên:** giữ chữ thân bài `≥ 18px`, mọi vùng bấm `≥ 48px`, trích dẫn nguồn cụ thể mở được, tiếng Việt đời thường.
- **Không làm:**
  - Kicker/nhãn nhỏ chữ in hoa phía trên tiêu đề `h1` (tiêu đề tự đứng vững).
  - Lồng thẻ trong thẻ, bóng đổ rộng kèm viền mảnh hàng loạt, lưới thẻ biểu tượng trang trí.
  - Emoji thay cho biểu tượng SVG (`🎙️`, `📷`).
  - Thuật ngữ kỹ thuật/nội bộ hướng về người dùng (`PII`, `LLM`, `trí nhớ mô hình`, `OFFLINE`, `[e1]`, `Chưa bật quyền tra cứu` — viết lại bằng ngôn ngữ đời thường như `"Chưa xác minh được tên chủ tài khoản"`).
  - Màu MoMo, gradient tím-xanh, hay điểm tin cậy phần trăm giả.

## Design References (Stage 1)

- [stage1-research.md](file:///Users/nguyencute/.gemini/antigravity/brain/ca7a5d8f-7179-4e0a-a831-df0418254c9e/stage1-research.md) — 10 sản phẩm đối chiếu từ Mobbin, Refero, Land-book, Godly, Awwwards (Wise, Monzo, Ramp, Robinhood/Porto Rocha, Mercury, Stripe, 1Password, Cash App, NYT Wirecutter, Linear).
