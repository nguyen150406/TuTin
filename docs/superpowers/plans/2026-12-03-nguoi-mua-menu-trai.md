# Người mua: menu trái + ảnh sản phẩm – Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mọi trang Người mua có menu trái chia nhóm (như Kênh người bán) và gợi ý sản phẩm có ảnh.

**Architecture:** Một mô hình menu thuần (`lib/ui/buyer-nav.ts`) cấp nhãn, mô tả, link cho cả menu lẫn tiêu đề trang. Một khung
`BuyerFrame` (đầu trang + menu + vùng nội dung) bọc `CheckApp` và các trang Hồ sơ / Ngân sách / Người thân / Tài khoản. Trên `/`,
bốn mục (kiểm, tư vấn, chuyển tiền, đổi trả) đổi bằng `?muc=` + `history.pushState`, không tải lại trang. Ảnh lấy từ
`TikiProduct.images` qua `verify(..., { productImages })` như luồng kiểm một món đã làm.

**Tech Stack:** Next 16 (App Router, cacheComponents), React 19, Tailwind 4, Vitest + `react-dom/server`.

**Spec:** `docs/superpowers/specs/2026-12-03-nguoi-mua-menu-trai-design.md`

## Global Constraints

- Bảng màu xanh hiện có (DESIGN.md), chữ to, vùng chạm ≥ 48px, không thương hiệu MoMo.
- Link cũ vẫn chạy: `/`, `/?q=…`, `/ho-so`, `/ngan-sach`, `/nguoi-than`, `/tai-khoan`, `/r/[id]`; nút quay lại về mục trước.
- Ảnh: chỉ URL công cụ trả về, chỉ `https`, `<img referrerPolicy="no-referrer" loading="lazy" alt={tên món}>`, lỗi thì ẩn, không lưu.
- Giữ nguyên lời báo gửi Google Gemini ở các form; không đổi logic kiểm / tư vấn / bảo vệ; không làm khung chat; không đổi bên bán.
- Mỗi commit: `zsh $SP/scan.sh` in "SCAN OK"; message tiếng Việt, kết thúc `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. Đổi mục trên `/` rồi bấm quay lại → về mục trước, không rời trang (Task 5 test `sectionFromSearch` + QA Task 7).
2. `/?q=…` (nút "Kiểm tra lại" ở `/r/[id]`, Chia sẻ Android) vẫn chạy ngay (Task 5 giữ effect `?q`, QA Task 7).
3. Điện thoại 390px bật Chữ lớn: menu là dải cuộn ngang, đầu trang không nhảy 3 hàng (QA Task 7).
4. Ảnh `http://` hoặc ảnh hỏng → không có ô trống (Task 1 lọc `https`, Task 2 ẩn khi `onError`).
5. Dán link vào mục Tư vấn → không bị thêm "Cần mua " trước link (Task 3 test `adviceInput`).

---

### Task 1: Ảnh cho từng lựa chọn tư vấn

**Files:**
- Modify: `lib/agent/advice.ts` (`buildOption` ~dòng 502, vòng `verify` ~dòng 431)
- Test: `lib/agent/advice.test.ts`

**Interfaces:**
- Produces: `AdviceResult.options[i].product.image_urls?: string[]` = ảnh `https` đầu tiên của `TikiProduct.images` (tối đa 1).

- [ ] **Step 1: Test đỏ** trong `describe("runAdvice")`, dùng bộ công cụ giả sẵn có (`tikiProduct` trả `product(...)`), cho món "1"
  có `images: ["http://x.vn/a.jpg", "https://salt.tikicdn.com/ts/a.jpg"]`, món "4" không có `images`:
  `it("lựa chọn có ảnh Tiki (chỉ https), món không có ảnh thì không có image_urls")` →
  `expect(opt1.product.image_urls).toEqual(["https://salt.tikicdn.com/ts/a.jpg"])`, `expect(opt4.product.image_urls).toBeUndefined()`.
- [ ] **Step 2:** `pnpm vitest run lib/agent/advice.test.ts` → FAIL (image_urls undefined).
- [ ] **Step 3:** `buildOption` trả thêm `images: string[] | undefined` (lọc `https://`, lấy 1); vòng verify gọi
  `verify(o.input, ledger, { platform: "tiki", productUrl: o.input.product.url, productImages: o.images })`.
- [ ] **Step 4:** chạy lại → PASS; `pnpm vitest run lib/agent` xanh.
- [ ] **Step 5:** commit `feat(tu-van): mỗi lựa chọn tư vấn kèm ảnh sản phẩm từ Tiki`.

### Task 2: Hiện ảnh trên thẻ tư vấn và thẻ kết quả

**Files:**
- Create: `components/product-image.tsx`
- Modify: `components/advice-card.tsx` (khối đầu mỗi lựa chọn ~dòng 41–55), `components/result-card.tsx` (đầu thẻ, cạnh `<h1>` ~dòng 222)
- Test: `lib/ui/product-image.test.ts`

**Interfaces:**
- Produces: `ProductImage({ src, alt, className }: { src?: string; alt: string; className?: string }): JSX.Element | null`
  — `"use client"`; `null` khi `src` rỗng / không `https://` / đã lỗi tải (state).

- [ ] **Step 1: Test đỏ** (renderToStaticMarkup, dựng kết quả theo mẫu trong `lib/ui/result-card.test.ts` / `advice-ui.test.ts`):
  - `it("thẻ tư vấn có ảnh: img có alt là tên món, no-referrer, lazy")` → markup chứa `<img`, `alt="<tên món>"`,
    `referrerPolicy="no-referrer"` (React in thành `referrerpolicy`), `loading="lazy"`.
  - `it("không có ảnh hoặc ảnh http thì không có img")` → không chứa `<img`.
  - `it("thẻ kết quả kiểm một món hiện ảnh khi product.image_urls có")` → chứa `<img`.
- [ ] **Step 2:** `pnpm vitest run lib/ui/product-image.test.ts` → FAIL.
- [ ] **Step 3:** viết `ProductImage`; thẻ tư vấn: ảnh vuông bo góc bên trái tên món (96px điện thoại, 128px từ `sm`), nền
  `bg-surface-alt`, `object-contain`; thẻ kết quả: ảnh 80px cạnh tên món. Không ảnh thì bố cục như cũ.
- [ ] **Step 4:** chạy lại → PASS; `pnpm vitest run lib/ui` xanh.
- [ ] **Step 5:** commit `feat(ui): ảnh sản phẩm trên thẻ tư vấn và thẻ kết quả`.

### Task 3: Mô hình menu Người mua

**Files:**
- Create: `lib/ui/buyer-nav.ts`
- Test: `lib/ui/buyer-nav.test.ts`

**Interfaces:**
- Produces:
  - `type HomeSection = "kiem" | "tu_van" | "chuyen_tien" | "doi_tra"`
  - `type BuyerSection = HomeSection | "nguoi_than" | "ho_so" | "ngan_sach" | "da_kiem"`
  - `type BuyerNavItem = { key: BuyerSection; label: string; desc: string; href: string; ai?: boolean }`
  - `buyerNav({ family }: { family: boolean }): { group: string; items: BuyerNavItem[] }[]`
  - `navItem(key: BuyerSection): BuyerNavItem`
  - `sectionFromSearch(search: string): HomeSection` (đọc `muc`: `tu-van` · `chuyen-tien` · `doi-tra`; khác → `kiem`)
  - `sectionHref(s: HomeSection): string` (`kiem` → `/`, còn lại `/?muc=<slug>`)
  - `adviceInput(text: string): string` (giữ nguyên nếu rỗng, là link, hoặc `isAdviceRequest`; không thì `Cần mua ${text}`)
- Nội dung (chép đúng):

| Nhóm | key | label | desc | href |
|---|---|---|---|---|
| Mua hàng | kiem | Kiểm một món | Dán link, gõ tên hoặc gửi ảnh chụp. TuTin xem có nên mua và mua ở đâu rẻ mà uy tín. | / |
| Mua hàng | tu_van (ai) | Tư vấn mua sắm | Nói cần mua gì, tầm giá bao nhiêu. TuTin chọn 3 món đã thẩm định, hợp hồ sơ của bạn. | /?muc=tu-van |
| An toàn | chuyen_tien | Trước khi chuyển tiền | Dán đoạn chat hoặc thêm ảnh mã QR. TuTin soi dấu hiệu lừa đảo trước khi bạn bấm chuyển. | /?muc=chuyen-tien |
| An toàn | doi_tra | Đổi trả, khiếu nại | Kể lại bạn đặt gì và nhận được gì. TuTin chỉ ra chỗ lệch và soạn sẵn khiếu nại. | /?muc=doi-tra |
| An toàn | nguoi_than | Người thân | Mời con cháu nhận email khi bạn gặp tin nhắn đáng ngờ. | /nguoi-than |
| Của tôi | ho_so | Hồ sơ | Số đo, sở thích để TuTin gợi ý size và tư vấn đúng gu. Chỉ lưu trên máy này. | /ho-so |
| Của tôi | ngan_sach | Ngân sách | Hạn mức tháng và các khoản đã mua. TuTin nhắc trên từng kết quả. | /ngan-sach |
| Của tôi | da_kiem | Đã kiểm | Các món bạn đã kiểm khi đăng nhập tài khoản TuTin. | /tai-khoan?next=/ |

- [ ] **Step 1: Test đỏ:**
  - `buyerNav({ family: true })` → nhóm `["Mua hàng","An toàn","Của tôi"]`, 8 mục đúng thứ tự bảng; `tu_van.ai === true`.
  - `buyerNav({ family: false })` không có `nguoi_than`.
  - `sectionFromSearch("?muc=tu-van") === "tu_van"`, `"?muc=doi-tra"` → `doi_tra`, `""` / `"?muc=xyz"` / `"?q=abc"` → `kiem`.
  - `sectionHref("kiem") === "/"`, `sectionHref("chuyen_tien") === "/?muc=chuyen-tien"`.
  - `adviceInput("áo khoác cho mẹ") === "Cần mua áo khoác cho mẹ"`; `adviceInput("cần mua tai nghe dưới 1 triệu")` giữ nguyên;
    `adviceInput("https://tiki.vn/abc.html")` giữ nguyên; `adviceInput("  ")` → `""`.
- [ ] **Step 2:** `pnpm vitest run lib/ui/buyer-nav.test.ts` → FAIL (module chưa có).
- [ ] **Step 3:** viết module (dùng `isAdviceRequest` từ `lib/agent/advice-text`).
- [ ] **Step 4:** → PASS.
- [ ] **Step 5:** commit `feat(nguoi-mua): mô hình menu trái và mục trên trang chủ`.

### Task 4: Khung `BuyerFrame`

**Files:**
- Create: `components/buyer-frame.tsx`
- Test: `lib/ui/buyer-frame.test.ts`

**Interfaces:**
- Consumes: `buyerNav`, `navItem`, `BuyerSection`, `HomeSection` (Task 3).
- Produces: `BuyerFrame(props: { active: BuyerSection; family: boolean; showTitle?: boolean; onHome?: () => void; onSection?: (s: HomeSection) => void; children: ReactNode })`
  - Dải trên cùng `bg-hero` toàn chiều ngang chứa `AppHeader mode="mua" tone="dark" onHome`.
  - Lưới `lg:grid-cols-[250px_minmax(0,1fr)]`, `max-w-6xl`. `<aside>` dính; `<nav aria-label="Các mục của người mua">`: từ `lg`
    là menu dọc có nhãn nhóm (thẻ trắng bo góc, như `components/ban-hang/center.tsx` ~dòng 197–241), dưới `lg` là dải nút
    tròn cuộn ngang (`no-scrollbar overflow-x-auto`). Mục `ai` có nhãn "AI".
  - Mục là `<Link href>`; có `onSection` và mục thuộc `HomeSection` thì `onClick` gọi `preventDefault()` + `onSection(key)`.
  - Mục đang mở `aria-current="page"`. `showTitle` (mặc định true) hiện `<h1>{label}</h1><p>{desc}</p>` của `active`.
  - Icon (components/icons): kiem `IconSearch`, tu_van `IconSparkle`, chuyen_tien `IconSend`, doi_tra `IconBox`,
    nguoi_than `IconUsers`, ho_so `IconUser`, ngan_sach `IconWallet`, da_kiem `IconClock`.

- [ ] **Step 1: Test đỏ:** render `BuyerFrame active="ho_so" family={false}` →
  có `aria-label="Các mục của người mua"`, đủ 7 nhãn (không "Người thân"), link `/ho-so` có `aria-current="page"`, `<h1` chứa "Hồ sơ";
  `showTitle={false}` thì không có `<h1`.
- [ ] **Step 2:** → FAIL. **Step 3:** viết component. **Step 4:** → PASS.
- [ ] **Step 5:** commit `feat(nguoi-mua): khung menu trái cho các trang người mua`.

### Task 5: Trang chủ chạy trong khung, mục đổi bằng `?muc=`

**Files:**
- Modify: `components/check-app.tsx`, `components/home.tsx`, `app/page.tsx` (không đổi props)
- Test: `lib/ui/buyer-home.test.ts`; sửa test cũ nhắc tới tab của `Home` nếu có

**Interfaces:**
- Consumes: `BuyerFrame`, `sectionFromSearch`, `sectionHref`, `adviceInput`, `HomeSection`.
- Produces: `Home({ section, onSubmit, onCase, initial, imageInput, family })` — bỏ dải tiêu đề lớn và hàng tab; nội dung theo `section`:
  - `kiem`: thẻ nhập `ProductHome` + hàng cam kết + "Của bạn" (`PersonalTiles`) + `Examples` + "TuTin làm gì…" (PRODUCT_PROMISES).
  - `tu_van`: `ProductHome` với `placeholder="Ví dụ: cần mua tai nghe chạy bộ dưới 1 triệu"`, nút "Tư vấn cho tôi", gửi qua
    `adviceInput`; không có nút ảnh; dưới là 3 câu mẫu bấm chạy ngay: "Cần mua tai nghe bluetooth dưới 1 triệu",
    "Cần mua áo khoác nữ dưới 500k", "Cần mua nồi chiên không dầu cho gia đình 4 người".
  - `chuyen_tien`: `PaymentForm` + câu chân `COPY.chuyen_tien.foot` + PROTECT_PROMISES.
  - `doi_tra`: `AfterSalesForm` + `COPY.doi_tra.foot` + PROTECT_PROMISES.
- `CheckApp`: state `section: HomeSection`; mọi phase render trong `BuyerFrame` (`active=section`, `showTitle` chỉ khi idle,
  `onSection` = đổi mục + `history.pushState(null, "", sectionHref(s))` + `reset()`); effect đầu đọc
  `sectionFromSearch(location.search)` (giữ nguyên effect `?q` hiện có, chạy trước) và nghe `popstate` để đặt lại mục + `reset()`.
  `begin` từ mục `tu_van` giữ `section="tu_van"`; `beginCase` đặt `chuyen_tien` / `doi_tra` như `setTab` cũ.

- [ ] **Step 1: Test đỏ** (renderToStaticMarkup `Home`):
  - `section="tu_van"` → có placeholder tư vấn và 3 câu mẫu; không có "Thử ngay"/ví dụ link.
  - `section="chuyen_tien"` → có chữ của `PaymentForm` (lấy một nhãn có thật trong `components/protect-form.tsx`) và câu
    "TuTin không chuyển tiền".
  - `section="kiem"` → có "Của bạn"; không còn `role="tablist"`.
- [ ] **Step 2:** → FAIL. **Step 3:** sửa `Home` và `CheckApp`. **Step 4:** `pnpm vitest run` toàn bộ xanh, `pnpm exec tsc --noEmit -p .` sạch.
- [ ] **Step 5:** commit `feat(nguoi-mua): trang chủ dùng menu trái, mục kiểm / tư vấn / chuyển tiền / đổi trả`.

### Task 6: Hồ sơ, Ngân sách, Người thân, Tài khoản trong khung

**Files:**
- Modify: `components/personal/profile-page.tsx` (`ProfilePage`), `components/personal/budget-page.tsx` (`BudgetPage`),
  `components/family-manager.tsx` (`FamilyManager`), `components/account-page.tsx` (chỉ khi `mode === "mua"`),
  `app/ho-so/page.tsx`, `app/ngan-sach/page.tsx`, `app/tai-khoan/page.tsx` (truyền `family={familyEnabled()}`)
- Test: thêm vào `lib/ui/buyer-frame.test.ts`

**Interfaces:**
- Consumes: `BuyerFrame` (Task 4). Mỗi trang thay `Shell header={<AppHeader mode="mua" />}` bằng
  `BuyerFrame active="<key>" family={family}`; bỏ tiêu đề riêng ở đầu trang nếu trùng nhãn menu. Trang tài khoản chế độ bán giữ `Shell` cũ.

- [ ] **Step 1: Test đỏ:** render `ProfileView`-cấp-trang (`ProfilePage` với `family={false}`) → có `aria-label="Các mục của người mua"` và
  `aria-current="page"` ở `/ho-so`; render `FamilyManager enabled` → `aria-current` ở `/nguoi-than`.
- [ ] **Step 2:** → FAIL. **Step 3:** sửa các trang. **Step 4:** suite + tsc xanh.
- [ ] **Step 5:** commit `feat(nguoi-mua): hồ sơ, ngân sách, người thân, tài khoản dùng chung menu trái`.

### Task 7: Kiểm như người dùng, build, PR

- [ ] **Step 1:** `pnpm build`; khởi động lại server 3459 (task nền) trên bản build.
- [ ] **Step 2:** chụp màn hình bằng `$SP/e2e/cdp.mjs` ở 390×844 và 1440×900, cả khi bật Chữ lớn: `/`, `/?muc=tu-van`,
  `/?muc=chuyen-tien`, `/ho-so`, `/ngan-sach`, một kết quả tư vấn có ảnh (chạy 1 lượt local "cần mua tai nghe bluetooth dưới 1 triệu"),
  một trang `/r/<id>`. Kiểm: đầu trang không nhảy 3 hàng, menu cuộn ngang được, bấm mục đổi nội dung, quay lại về mục trước,
  `/?q=…` chạy ngay, không tràn ngang.
- [ ] **Step 3:** sửa lỗi thấy được (mỗi lỗi một commit, có test nếu là logic).
- [ ] **Step 4:** `pnpm vitest run`, `tsc`, `eslint` các file đổi, `scan.sh`; push nhánh, mở PR (tiếng Việt, kèm ảnh chụp mô tả),
  báo chủ dự án và chờ lệnh merge.
