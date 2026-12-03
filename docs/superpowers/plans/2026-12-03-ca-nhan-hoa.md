# Cá nhân hóa (Hồ sơ, Ngân sách, F6) – Kế hoạch

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (inline, không subagent).

**Goal:** Đưa Hồ sơ và Ngân sách trở lại (trên máy), gắn vào trang kết quả, và để chế độ tư vấn hỏi ngân sách / nhu cầu, dùng hồ sơ.

**Architecture:** Hàm thuần trong `lib/personal/*` (ngân sách, size), kho localStorage trong `lib/ui/*`, trang `/ho-so`
và `/ngan-sach`, thẻ "Cho bạn" trên kết quả. F6: `runAdvice` nhận `answers` + `profile`, phát sự kiện `ask` khi thiếu
ngân sách / nhu cầu; `store.resume` nối câu trả lời.

**Tech Stack:** Next 16, React 19, Zod 4, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-03-ca-nhan-hoa-design.md`

## Global Constraints

- Hồ sơ, ngân sách, khoản đã mua chỉ ở localStorage (`tutin:profile`, `tutin:ngan-sach`, `tutin:da-mua`).
- Hồ sơ gửi lên máy chủ chỉ cho câu tư vấn, qua `ProfileSchema`, không lưu, không log, không vào kết quả.
- Chữ ≥ 18px bên mua, vùng chạm ≥ 48px; dùng `Shell` + `AppHeader`.

## Review Focus

1. Ngân sách chưa đặt: kết quả vẫn có nút "Tôi đã mua", không chia cho 0, không hiện "còn NaN".
2. Đổi tháng: khoản tháng trước không tính vào tháng này (giờ Việt Nam).
3. Trả lời câu hỏi ngân sách bằng chữ không có số ("tùy") → tư vấn tiếp không ngân sách, không hỏi lại mãi.
4. Hồ sơ không xuất hiện trong kết quả lưu / log (kiểm bằng test).
5. Lượt tư vấn đang hỏi mà máy chủ khởi động lại: trả lời vẫn chạy (hydrate từ DB như cũ).

---

### Task 1: Hàm thuần

**Files:** `lib/personal/budget.ts`, `lib/personal/size.ts`, `lib/agent/advice-text.ts` (tách `parseBudget`,
`isAdviceRequest` khỏi `advice.ts` để trình duyệt dùng), test cùng tên.

**Produces:**
- `Budget {monthly?, warn_pct?}`, `Purchase {id, name, price_vnd, at, check_id?, url?}`
- `vnMonth`, `spendingOf(purchases, month) → {month,total,items}`, `budgetState(budget, spending, now, pending=0)`,
  `budgetTips(state, spending)`, `priceFit(budget, purchases, price, now) → {level, remaining?, after?, text}`
- `sizeForProduct(profile, {name, category}) → {value, reason} | undefined`

### Task 2: Kho trên máy + trang Hồ sơ, Ngân sách + lối vào

**Files:** `lib/ui/budget.ts`, `lib/ui/profile.ts` (thêm công tắc), `components/personal/*`, `app/ho-so`, `app/ngan-sach`,
`components/home.tsx`, `components/account-page.tsx`.

Tests (render tĩnh): trang Hồ sơ có form số đo + công tắc; trang Ngân sách có ô hạn mức + ô thêm khoản; trang chủ có thẻ "Của bạn".

### Task 3: Thẻ "Cho bạn" trên kết quả

**Files:** `components/personal/for-you.tsx`, `components/result-card.tsx`, `components/advice-card.tsx`.

Tests: có ngân sách → câu còn lại đúng số; vượt → cảnh báo; chưa ghi → nút "Tôi đã mua món này"; quần áo + số đo → size.

### Task 4: F6 tư vấn hỏi lại + dùng hồ sơ

**Files:** `lib/agent/advice.ts`, `lib/check/service.ts`, `lib/check/store.ts`, `lib/ui/use-check.ts`, `components/check-app.tsx`.

Tests: thiếu ngân sách → `ask` với 3 mức giá; trả lời "dưới 1 triệu" → chọn trong mức đó; trả lời "tùy" → không hỏi lại;
hồ sơ có trong lời nhắc chọn món, không có trong kết quả.

### Task 5: Kiểm tra cuối

typecheck, lint, test, build (env Gemini), chụp điện thoại + máy tính, quét bí mật, PR.
