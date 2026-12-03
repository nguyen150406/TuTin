# TuTin hai chế độ: giai đoạn 2 (Người bán) — kế hoạch thực hiện

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (dự án này làm inline, không subagent). Steps dùng checkbox.

**Goal:** Kênh người bán (`/ban-hang`) chuyển sang cùng giao diện xanh dương "Xanh tin cậy" với trang người mua. Xử lý chữ và màu MoMo theo quyết định 03/12. Đi hết 10 tab và sửa lỗi.

**Architecture:** Không viết lại 15 component của Tú.
- Đổi biến màu, font và độ bo trong lớp `.tm` (`app/globals.css`) sang token của trang mua.
- Thay các mã màu viết cứng (gradient TrustMart xanh→tím, xanh lá #047857…) bằng token / utility có sẵn (`bg-hero`, `text-go`, `bg-go-soft`, `bg-wait-soft`, `from-brand to-mid`).
- Header phần bán dùng `Wordmark` và `ModeSwitch` chung.

**Tech Stack:** Next 16, Tailwind 4 (`@theme`, `@utility bg-hero`), Vitest.

**Spec:** `docs/superpowers/specs/2026-12-03-hai-che-do-mua-ban-design.md` (mục 4.2, 6, 8)

## Global Constraints

- Màu theo `DESIGN.md`:
  - navy #0f2854, brand #1c4d8d, mid #4988c4, sky #bde8f5, paper #f1f6fb, line #dce7f2, ink #0f2854;
  - xanh lá / cam / đỏ chỉ dùng cho trạng thái;
  - font Plus Jakarta Sans (`--font-pjs`).
- MoMo:
  - giữ chữ "MoMo" như tên phương thức thanh toán ("Thu tiền MoMo", "QR MoMo");
  - **không dùng màu MoMo** (#a50064 và các màu hồng tím của MoMo), không logo;
  - "Vay Nhanh MoMo" / "Vay Nhanh trên MoMo" đổi thành "Vay vốn nhanh", bỏ chữ MoMo khỏi phần vay.
- Không đổi tên bảng DB hay biến nội bộ có chữ `momo`.
- Bảng màu video quảng cáo (`video.tsx`: cam, đen, hồng, xanh lá) là tính năng chọn kiểu video: giữ nguyên. Riêng kiểu "Xanh tin cậy" đổi sang bảng màu mới.
- Màu kênh trong biểu đồ (Shopee cam, Lazada tím…) giữ để phân biệt kênh. Riêng kênh `momo` đổi sang màu trung tính.
- Quét bí mật trước commit như giai đoạn 1. Không merge.

## Review Focus

1. Chữ trên nền: sau khi đổi `--color-sky` trong `.tm` từ #60c1e5 sang #bde8f5, chỗ nào dùng `text-sky` / `bg-sky` làm chữ trên nền trắng sẽ mất tương phản. Kiểm bằng ảnh chụp từng tab ở Task 3.
2. Biểu đồ: đường lưới và nhãn trục vẫn đọc được (màu line / ink-3 mới).
3. Trang kết quả thanh toán `/ban-hang/momo-xong` dùng cùng giao diện, không có màu hồng.
4. Tài khoản dùng thử: tab Trợ lý AI cần `GEMINI_API_KEY`. Không có khóa thì phải báo "chưa cấu hình", không lỗi trắng.
5. Điện thoại 390px: thanh tab cuộn ngang được, header không tràn.

---

### Task 1: Không còn màu TrustMart / MoMo trong phần bán, token xanh dương

**Files:**
- Create: `lib/ban-hang/palette.test.ts`
- Modify:
  - `app/globals.css` (khối `.tm` và các biến `--color-*` riêng của phần bán);
  - `app/ban-hang/layout.tsx` (bỏ `Be_Vietnam_Pro`);
  - `components/ban-hang/{import,listing,assistant,stock-alloc-panel,reconcile,profit,center,ui,charts,video,seller-app}.tsx`.

- [ ] **Step 1: Viết test** `lib/ban-hang/palette.test.ts`. Đọc các file `components/ban-hang/*.tsx`, `app/ban-hang/**/*.tsx` và khối `.tm` trong `app/globals.css`, rồi kiểm:
  - không còn mã `#0b74c4`, `#7a4fa3`, `#123a6b`, `#005a9c`, `#1b365d`, `#60c1e5`, `#a50064`, `#047857` (không phân biệt hoa thường), trừ các bảng màu video được phép (`cam_nang_dong`, `den_sang_trong`, `hong_tuoi`, `xanh_la_tu_nhien`);
  - không còn `--font-bvp` / `Be_Vietnam_Pro`;
  - `channelColor("momo")` khác `#a50064`.
- [ ] **Step 2:** Chạy `pnpm exec vitest run lib/ban-hang/palette.test.ts`. Kỳ vọng: FAIL, liệt kê file còn màu cũ.
- [ ] **Step 3:** Sửa `.tm`:
  - Bỏ các dòng đè `--color-paper/line/brand/brand-soft/navy/sky/ink` (dùng luôn token gốc) và bỏ đè `--radius-*` / `--shadow-*`.
  - Biến riêng của phần bán:
    - `brand-dark` #0f2854; `aqua` #bde8f5; `ink-soft` #2b3f61; `ink-mute` #4f6687;
    - `trust` / `info` / `price` #1c4d8d; `trust-dark` #0f2854; `trust-soft` / `info-soft` #e7f5fb;
    - `cream` #eaf1f8.
  - `font-family: var(--font-pjs)`. Viền focus đổi thành `outline: 3px solid var(--color-mid)`.
- [ ] **Step 4:** Thay màu viết cứng:
  - gradient "AI" `from-[#0b74c4] to-[#7a4fa3]` → `from-brand to-mid`;
  - nền hero `from-[#123a6b] (via…) to-[#0b74c4]` → `bg-hero`;
  - `text-[#047857]` → `text-go`; `bg-[#e7f8f1]` → `bg-go-soft`; `bg-[#fffaf0]` → `bg-wait-soft`;
  - lưới biểu đồ: `#eceef2` → `#dce7f2`, `#c9ced6` → `#b9c8da`, `#7b8791` → `#4f6687`;
  - `CH_COLOR`: `momo` → `#4988c4`, `tiki` → `#1c4d8d`, `khac` → `#4f6687`;
  - video "Xanh tin cậy": `bg1 #0f2854, bg2 #1c4d8d, accent #bde8f5, ink #0f2854`.
- [ ] **Step 5:** Chạy `pnpm exec vitest run lib/ban-hang`. Kỳ vọng: PASS.
- [ ] **Step 6:** Commit `style(ban-hang): chuyển Kênh người bán sang bảng màu Xanh tin cậy`.

### Task 2: Đầu trang và chữ "Vay vốn nhanh"

**Files:**
- Modify:
  - `components/ban-hang/seller-app.tsx`: header nền `bg-hero` giống trang mua. Hàng trên gồm `Wordmark light href="/ban-hang"` + nhãn "Kênh người bán" (ẩn trên điện thoại) + `ModeSwitch mode="ban" light` + menu tài khoản. Bỏ thanh chữ nhỏ phía trên. Bỏ component `Logo` nếu không còn ai dùng.
  - `components/ban-hang/funding-panel.tsx`, `lib/ban-hang/funding.ts`, `app/api/ban-hang/von-nhap/route.ts` (chỉ chú thích): đổi "Vay Nhanh (trên) MoMo" thành "Vay vốn nhanh". Nút đổi thành "Xem gói vay vốn nhanh". Câu lưu ý đổi thành "Phần Vay vốn nhanh là đề xuất: TuTin chưa kết nối dịch vụ vay, nút chỉ mở trang giới thiệu."
- Test: thêm vào `lib/ban-hang/palette.test.ts`:
  - `FUNDING` (hoặc hằng tên gói trong `funding.ts`) có tên `"Vay vốn nhanh"`;
  - không file `components/ban-hang/*.tsx` nào còn chuỗi `Vay Nhanh`.

- [ ] **Step 1:** Viết hai test trên, chạy để thấy FAIL.
- [ ] **Step 2:** Sửa như mục Files.
- [ ] **Step 3:** Chạy `pnpm exec vitest run lib/ban-hang && pnpm typecheck && pnpm lint`. Kỳ vọng: PASS.
- [ ] **Step 4:** Commit `feat(ban-hang): đầu trang chung với trang mua, đổi tên Vay vốn nhanh`.

### Task 3: Đi hết 10 tab bằng tài khoản dùng thử, sửa lỗi

- [ ] **Step 1:** Rebuild, chạy lại server 3459. Script CDP thực hiện:
  - bấm "Dùng thử ngay với shop mẫu";
  - lần lượt mở 10 tab: Trợ lý AI, Tổng quan, Lãi thật & thuế, Sản phẩm theo sàn, Tồn kho & nhập hàng, Thu tiền MoMo, Đăng sản phẩm, Video quảng cáo, Đối soát, Nhập dữ liệu;
  - chụp mỗi tab ở 1280px, chụp 3 tab đầu ở 390px;
  - ghi lỗi console và response 4xx/5xx.
  - Kỳ vọng: 0 lỗi console, không trang trắng.
- [ ] **Step 2:** Xem ảnh. Sửa chỗ lệch màu / tương phản (Review Focus 1, 2, 5) và lỗi chức năng tìm thấy. Mỗi lỗi chức năng có một test trong `lib/ban-hang` viết trước khi sửa.
- [ ] **Step 3:** Tab Trợ lý AI: gửi câu "tháng này lãi bao nhiêu" với khóa Gemini. Kỳ vọng: có câu trả lời dựa trên số liệu shop mẫu.
- [ ] **Step 4:** Chạy `pnpm typecheck && pnpm lint && pnpm test && pnpm build`. Kỳ vọng: tất cả qua.
- [ ] **Step 5:** Commit các sửa lỗi (mỗi lỗi một commit nếu tách được), push nhánh, báo người dùng kèm ảnh.
