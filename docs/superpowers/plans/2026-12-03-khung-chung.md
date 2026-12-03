# Khung chung Người mua | Người bán – Kế hoạch

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Một đầu trang, một tài khoản, một thang chữ cho cả hai chế độ; sắp lại bên mua (tab gắn thẻ nhập) và bên bán (5 nhóm).

**Architecture:** `AppHeader` client component dùng chung (công tắc, Chữ lớn, tài khoản). Tài khoản = API `/api/ban-hang/{toi,dang-nhap,dang-ky,dung-thu,dang-xuat}` có sẵn; thêm `account_checks` + `/api/tai-khoan/da-kiem`. Bên bán giữ các panel, chỉ thay khung điều hướng.

**Tech Stack:** Next 16 App Router, React 19, Tailwind 4, Drizzle + PGlite (test), Vitest.

**Spec:** `docs/superpowers/specs/2026-12-03-khung-chung-design.md`

## Global Constraints

- Không bắt người mua đăng nhập; không lưu ảnh / câu hỏi tiếp / chữ người dùng vào log.
- Không đổi tên bảng DB hay định danh `momo`; migration mới chạy lại được (`IF NOT EXISTS`).
- Vùng chạm ≥ 48px; chữ thân bài bên mua ≥ 18px, bên bán ≥ 16px (nhãn phụ ≥ 14px).
- Không dùng nhận diện MoMo mới; không in tên biến môi trường cho người dùng.

## Review Focus

1. Đăng nhập ở bên mua rồi sang bên bán: phải thấy shop ngay, không đăng nhập lại.
2. Chưa đăng nhập vào `/da-kiem`: mời đăng nhập, không lỗi 500.
3. Lượt kiểm khi DB lỗi / không có DB: gắn tài khoản thất bại không được làm hỏng lượt kiểm.
4. Bật Chữ lớn ở bên mua, sang bên bán vẫn giữ.
5. Điện thoại 390px: đầu trang một hàng + công tắc không tràn; thanh dưới bên bán không che nội dung.

---

### Task 1: Tài khoản dùng chung (server)

**Files:** `lib/ban-hang/auth.ts`, `lib/ban-hang/auth.test.ts`, `lib/db/schema.ts`, `drizzle/0010_account_checks.sql` (+ meta), `lib/account/checks.ts` (+ test), `app/api/check/route.ts`, `app/api/tai-khoan/da-kiem/route.ts`

**Produces:**
- `RegisterInput.shop_name` tùy chọn; `register()` mặc định tên từ phần trước @ (≥ 2 ký tự, không thì "Shop của tôi").
- `account_checks(account_id uuid → ban_hang_accounts cascade, check_id uuid, created_at)`, PK (account_id, check_id).
- `linkCheck(db, accountId, checkId)`, `listChecks(db, accountId, limit=30) → {id, name, verdict, mode, created_at}[]` (chỉ lượt có kết quả), `clearChecks(db, accountId)`.
- `POST /api/check`: có cookie phiên → `linkCheck` không chặn, lỗi chỉ ghi log.
- `GET/DELETE /api/tai-khoan/da-kiem` → 401 `chua_dang_nhap` khi chưa đăng nhập.

Tests: đăng ký không có tên shop; link + list chỉ lượt có kết quả, mới nhất trước; clear; link trùng không lỗi.

### Task 2: AppHeader, Chữ lớn dùng chung, khung đăng nhập

**Files:** `lib/ui/text-size.ts`, `lib/ui/account.ts` (hook `useAccount`), `components/app-header.tsx`, `components/auth-panel.tsx`, `components/mode-switch.tsx`, `lib/ui/app-header.test.ts`

**Produces:** `<AppHeader mode="mua"|"ban" tone="dark"|"light" onHome? />`; `<AuthPanel onAuthed intent="mua"|"ban" />` (đăng nhập / đăng ký / dùng thử khi intent=ban); `useLargeText()`.

Tests (render tĩnh): có công tắc với `aria-current` đúng bên, có nút Chữ lớn, có nút tài khoản "Đăng nhập".

### Task 3: Bên mua dùng khung mới

**Files:** `components/check-app.tsx`, `components/home.tsx`, `components/shared-view.tsx`, `components/shared-case-view.tsx`, `components/family-manager.tsx`, `components/message-page.tsx`, `app/page.tsx`, `app/da-kiem/page.tsx`, `components/checked-list.tsx`

- Ba việc thành tab gắn đầu thẻ nhập; bỏ thanh viên thuốc trong dải xanh.
- Thẻ Người thân trên trang chủ chỉ hiện khi `familyEnabled()`.
- `/da-kiem`: danh sách món đã kiểm (link `/r/[id]`), nút xóa lịch sử; chưa đăng nhập → AuthPanel.

Tests: Home không còn tablist trong dải xanh, có tablist trong thẻ; không có thẻ Người thân khi `family=false`.

### Task 4: Bên bán dùng khung mới

**Files:** `components/ban-hang/seller-app.tsx`, `components/ban-hang/center.tsx`, `components/ban-hang/*.tsx` (cỡ chữ), `components/ban-hang/momo-panel.tsx`, `app/api/ban-hang/momo/route.ts`

- AppHeader; bỏ thẻ tên shop to; nhóm Hôm nay · Bán hàng · Tiền · Kho · Trợ lý (thanh dưới ở điện thoại, thanh trái ở máy tính), mặc định Hôm nay.
- Chữ tăng một bậc; bảng so sánh sàn thành thẻ trên điện thoại.
- MoMo chưa cấu hình: lời báo không có tên biến.

Tests: render center với tài khoản mẫu: mặc định là Hôm nay, có 5 mục điều hướng; momo-panel không chứa "MOMO_".

### Task 5: Kiểm tra cuối

`pnpm typecheck && pnpm lint && pnpm test && pnpm build` (env Gemini), quét bí mật, chụp điện thoại + máy tính hai bên, PR.
