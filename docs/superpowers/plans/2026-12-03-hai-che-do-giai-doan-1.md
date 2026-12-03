# TuTin hai chế độ: giai đoạn 1 (Nền) — kế hoạch thực hiện

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. (Dự án này: làm inline, không subagent.)

**Goal:** Bỏ Chợ Mẫu và trợ lý luật. Đưa trang kiểm tra người mua về `/`. Thêm công tắc **Người mua | Người bán** dùng chung. Mang phần Gemini sang. Mọi test xanh.

**Architecture:** Làm trên nhánh `feat/ban-hang-tutin`, nhánh này đã có cả `CheckApp` (agent kiểm tra cũ) lẫn `SellerApp` (Tú).
- Gộp nhánh `fix/tro-ly-cau-moi` để có `GeminiClient`.
- Xóa thư mục Chợ Mẫu và trợ lý luật, gỡ vài chỗ còn phụ thuộc trong code giữ lại.
- Một component `ModeSwitch` gắn vào header của cả hai bên. Đổi giao diện phần bán là giai đoạn 2.

**Tech Stack:** Next 16.4 (App Router, `cacheComponents`), React 19.3, Tailwind 4, Drizzle + Postgres, Vitest 5 (chỉ file `*.test.ts`, render bằng `react-dom/server`), pnpm.

**Spec:** `docs/superpowers/specs/2026-12-03-hai-che-do-mua-ban-design.md`

## Global Constraints

- Bảng `cho_mau_returns`, `cho_mau_orders` **giữ nguyên trong `lib/db/schema.ts`** (để `db:generate` sau này không sinh lệnh DROP). Không viết migration DROP.
- Không commit `.env*`, `app/xem-truoc-ui`, file `zz-*`.
- Trước mỗi commit chạy các kiểm tra sau trên diff, kể cả file mới chưa track:
  - quét `gsk_|tvly-|sk-ant|rnd_|re_|AQ\.Ab|@gmail`;
  - `grep -c $'\x08'` phải ra 0;
  - `.env.example` để trống các giá trị bí mật.
- Commit kết thúc bằng `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Không merge vào `main` khi chưa báo người dùng. Merge là deploy Render.
- Chữ trên giao diện: tiếng Việt có dấu. Không logo / màu MoMo.
- Cổng local: Track A dùng 3459. Không kill 3123 / 3457 / 4000 (PID 67017).

## Review Focus

1. Link chia sẻ cũ `/r/[id]` của phiếu "sau mua" có trường `order` (Chợ Mẫu) vẫn phải mở được. Schema bỏ trường nhưng parse vẫn qua. Test ở Task 2.
2. Link cũ `/kiem-tra?q=…`, `/sp/123`, `/gio-hang`, `/don/cm12345`, `/cho-mau/...` chuyển về `/`, giữ query `q`. Test ở Task 2.
3. Máy còn localStorage của Chợ Mẫu (giỏ, ngân sách, đơn): trang `/` không đọc các khóa đó, không lỗi. Kiểm tra tay ở Task 3 (mở `/` với localStorage cũ).
4. Prod vẫn Groq: `LLM_PROVIDER=groq` không có `GEMINI_API_KEY` thì env vẫn hợp lệ. Test có sẵn trong `lib/env.test.ts` sau khi gộp, Task 1 chạy lại.
5. Người bán chưa đăng nhập bấm "Người bán" thì thấy màn chào dùng thử / đăng nhập, không lỗi trắng. Kiểm tra tay ở Task 3.

---

### Task 1: Gộp phần Gemini (`fix/tro-ly-cau-moi`) vào `feat/ban-hang-tutin`

**Files:**
- Modify (qua merge): `lib/llm/{gemini.ts,groq.ts,index.ts,types.ts}`, `lib/env.ts`, `lib/limits/cost.ts`, `.env.example`, `docs/08-van-hanh.md`, cùng các file `lib/assistant/*` (Task 2 sẽ xóa)
- Test: `lib/llm/llm.test.ts`, `lib/env.test.ts`

**Interfaces:**
- Produces: `clientFor(e, model)`, `providerKey(e)`, `GeminiClient`, `LLM_PROVIDER` nhận `"gemini"`. Phần bán của Tú vẫn dùng `GEMINI_API_KEY` / `GEMINI_API_KEYS` / `GEMINI_MODEL` riêng (`lib/ban-hang/ai/gemini.ts`).

- [ ] **Step 1:** `git merge --no-ff fix/tro-ly-cau-moi -m "Merge branch 'fix/tro-ly-cau-moi' into feat/ban-hang-tutin"`. Bản thử `merge-tree` không thấy xung đột.
- [ ] **Step 2:** Mở `lib/env.ts`, kiểm tra `GEMINI_API_KEY` chỉ khai báo **một lần** (nhánh Tú và nhánh Gemini đều thêm khóa này). Nếu trùng thì giữ dòng của Tú (`z.string().min(1).optional()`).
- [ ] **Step 3:** Chạy `pnpm exec vitest run lib/llm lib/env.test.ts lib/ban-hang/ai`. Kỳ vọng: PASS hết.
- [ ] **Step 4:** Chạy `pnpm typecheck`. Kỳ vọng: không lỗi.
- [ ] **Step 5:** Nếu Step 2 có sửa thì `git commit --amend` vào merge commit (merge commit chưa push nên amend được).

### Task 2: Xóa Chợ Mẫu + trợ lý luật, gỡ phụ thuộc, chuyển hướng link cũ

**Files:**
- Delete:
  - `lib/cho-mau/`, `lib/assistant/`, `components/cho-mau/`, `components/assistant/`
  - `app/{sp,gio-hang,thanh-toan,don,shop,yeu-thich,ngan-sach,ho-so}/`, `app/api/cho-mau/`, `app/api/tro-ly/`
  - `components/return-request.tsx`
  - `lib/ui/{assistant-bus,cart,chat,cho-mau,orders,products,spend,budget,local-store}.ts`
  - `lib/personal/{budget,fit,size}.ts`, cùng các file `*.test.ts` đi kèm
  - `scripts/cho-mau/`, `scripts/live/tro-ly.live.ts`, `data/cho-mau/`
- Keep: `lib/personal/profile.ts`, `lib/ui/profile.ts` (F6 ở giai đoạn 6 dùng)
- Modify:
  - `lib/check/service.ts`: bỏ import `choMauDeps` / `getOrderView`, hint `cho_mau_order`, service `choMauOrder`.
  - `lib/agents/types.ts`: bỏ `OrderView`, `cho_mau_order`, `choMauOrder`.
  - `lib/agents/after-sales.ts`: bỏ nhánh đọc đơn (dòng ~109–126, 139–150, chỗ dùng `order` ở 159–199), bỏ `return_request`. Hằng `REASONS`, `variantText` nếu còn cần thì chuyển thành hằng cục bộ trong file.
  - `lib/schema/check.ts`: bỏ `order` và `return_request` khỏi phiếu `sau_mua`.
  - `lib/ui/use-check.ts`: bỏ `cho_mau_order`.
  - `components/protect-form.tsx`: tab "Sau mua" chỉ còn ô chữ tự do + ảnh, bỏ danh sách đơn và `ProductImg`.
  - `components/case-card.tsx`: bỏ `ReturnRequestCard`, giữ nút "Sao chép đơn khiếu nại".
  - `components/home.tsx`, `components/check-app.tsx`: bỏ `initialOrder` / `?doi_tra=`.
  - `lib/db/schema.ts`: chỉ đổi chú thích hai bảng `cho_mau_*` thành "Không còn dùng (đã bỏ Chợ Mẫu 03/12/2026). Giữ để migration sau không DROP".
  - `next.config.ts`: thay khối redirect Chợ Mẫu bằng danh sách redirect ở Step 3.
  - `README.md`: bỏ mục Chợ Mẫu, mô tả hai chế độ (vài dòng).
- Test:
  - Create `lib/redirects.test.ts`
  - Modify `lib/schema/schema.test.ts`
  - Modify `lib/agents/agents.test.ts`, `lib/check/check.test.ts` (bỏ ca Chợ Mẫu)

**Interfaces:**
- Consumes: không.
- Produces: `CaseResult` cho `sau_mua` không còn `order` / `return_request`. `CheckHints` không còn `cho_mau_order`.

- [ ] **Step 1: Viết test chuyển hướng** (`lib/redirects.test.ts`)

```ts
import nextConfig from "@/next.config";
it("chuyển link cũ của Chợ Mẫu và /kiem-tra về trang chủ", async () => {
  const rs = await nextConfig.redirects!();
  for (const src of ["/kiem-tra", "/sp/:path*", "/gio-hang", "/thanh-toan", "/don/:path*", "/don", "/shop/:path*", "/yeu-thich", "/ngan-sach", "/ho-so", "/cho-mau/:path*", "/cho-mau"])
    expect(rs).toContainEqual(expect.objectContaining({ source: src, destination: "/", permanent: false }));
});
```

- [ ] **Step 2: Viết test link chia sẻ cũ** (thêm vào `lib/schema/schema.test.ts`). Lấy một phiếu `sau_mua` hợp lệ trong `fixtures.ts`, thêm `order: { store: "cho_mau", id: "cm12345", ... }` cùng `return_request: {...}` rồi kiểm tra:
  - `CaseResult.safeParse(x).success === true`;
  - `"order" in parsed.data.after_sales === false`.
- [ ] **Step 3:** Chạy `pnpm exec vitest run lib/redirects.test.ts lib/schema`. Kỳ vọng: FAIL. Redirect `/kiem-tra` chưa có; với trường `order`, `store` vẫn là literal nên có thể vẫn PASS, ca đó chấp nhận được.
- [ ] **Step 4:** Xóa các file trong danh sách Delete. Sửa các file trong danh sách Modify.
  - Trong `next.config.ts`, mỗi source ở Step 1 là `{ source, destination: "/", permanent: false }`. Next tự giữ query, nên `/kiem-tra?q=x` → `/?q=x`.
- [ ] **Step 5:** Chạy `pnpm typecheck && pnpm lint`. Kỳ vọng: không lỗi. Lỗi import còn sót thì sửa đúng chỗ, không viết shim.
- [ ] **Step 6:** Chạy `pnpm test`. Kỳ vọng: PASS hết, kể cả hai test mới. Test cũ còn gọi Chợ Mẫu thì xóa ca đó, không xóa cả file.
- [ ] **Step 7:** Chạy `grep -rnE "cho-mau|cho_mau|ChoMau|lib/assistant|tro-ly" app components lib scripts next.config.ts`. Kỳ vọng: chỉ còn `lib/db/schema.ts` và `lib/redirects.test.ts`.
- [ ] **Step 8:** Quét bí mật (Global Constraints), rồi commit:
  - `git add -A`, xem lại `git status` (không có `.env*`, không có `app/xem-truoc-ui`);
  - message `refactor: bỏ Chợ Mẫu và trợ lý luật, giữ agent kiểm tra + kênh người bán`.

### Task 3: Công tắc Người mua | Người bán, trang người mua về `/`

**Files:**
- Create: `components/mode-switch.tsx`
- Modify:
  - `app/page.tsx`: nội dung lấy từ `app/kiem-tra/page.tsx`, render `<CheckApp tryOn={…} watch={…} />`.
  - Delete `app/kiem-tra/`.
  - `components/check-app.tsx`: `replaceState(… "/kiem-tra")` đổi thành `"/"`. Gắn ModeSwitch vào header trang chủ (bản `light`) và vào header `Shell` (bản thường).
  - `components/ban-hang/seller-app.tsx`: thay link "← Trang người mua" bằng `<ModeSwitch mode="ban" light />`.
  - `app/layout.tsx`: `metadata.title = "TuTin – Kiểm tra trước khi mua · Kênh người bán"`, description nói cả hai chế độ.
- Test: Create `lib/ui/mode-switch.test.ts`

**Interfaces:**
- Produces: `export function ModeSwitch({ mode, light }: { mode: "mua" | "ban"; light?: boolean }): JSX.Element`. Giai đoạn 2 dùng lại trong header mới của phần bán.

- [ ] **Step 1: Viết test** (`lib/ui/mode-switch.test.ts`, render bằng `renderToStaticMarkup(createElement(ModeSwitch, …))`)
  - `mode="mua"`: có `href="/"` kèm `aria-current="page"` trên "Người mua"; có `href="/ban-hang"` và không có `aria-current` trên "Người bán".
  - `mode="ban"`: ngược lại.
  - Có `<nav aria-label="Chọn chế độ">`.
- [ ] **Step 2:** Chạy `pnpm exec vitest run lib/ui/mode-switch.test.ts`. Kỳ vọng: FAIL (chưa có module).
- [ ] **Step 3: Viết `ModeSwitch`** trong `components/mode-switch.tsx`
  - Segmented control hai `next/link` trong khung viên thuốc, mỗi nút cao tối thiểu 44px, chữ `text-base font-bold`.
  - Bản thường: khung `bg-surface-alt`, nút đang chọn `bg-navy text-white`.
  - Bản `light` (trên nền xanh đậm): khung `bg-white/10 border border-sky/30`, nút đang chọn `bg-sky text-navy`, nút còn lại `text-white/85`.
  - Dùng token có sẵn trong `app/globals.css` / `DESIGN.md`, không thêm màu mới.
- [ ] **Step 4:** Chạy `pnpm exec vitest run lib/ui/mode-switch.test.ts`. Kỳ vọng: PASS.
- [ ] **Step 5:** Sửa `app/page.tsx`, `check-app.tsx`, `seller-app.tsx`, `layout.tsx` như mục Files. Trên điện thoại (< 640px), header trang chủ xuống 2 hàng: hàng 1 là logo + nút chữ lớn, hàng 2 là ModeSwitch kéo hết bề ngang.
- [ ] **Step 6:** Chạy `pnpm typecheck && pnpm lint && pnpm test && pnpm build`. Kỳ vọng: tất cả qua, `build` không lỗi prerender.
- [ ] **Step 7: Chạy thật**
  - Dừng task `bhommwyet` rồi chạy lại server 3459 (cùng lệnh, sau khi build).
  - Kiểm tra bằng `curl -sI`: `/` trả 200, `/ban-hang` trả 200, `/kiem-tra?q=abc` trả 307 về `/?q=abc`, `/sp/1` trả 307 về `/`.
  - Chụp `/` và `/ban-hang` ở 390px và 1280px bằng Chrome headless. Kiểm tra công tắc hiện đúng, bấm qua lại được.
  - Mở `/` với localStorage cũ của Chợ Mẫu: không lỗi console.
  - Mở `/ban-hang` khi chưa đăng nhập: thấy màn chào.
- [ ] **Step 8: Chạy thật 1 lượt kiểm tra trên Gemini**
  - Gửi `POST /api/check` với link Tiki (dùng `.env.local` có `LLM_PROVIDER=gemini`).
  - Kỳ vọng: có kết quả `tham_dinh`. Nếu agent cũ hỏng với Gemini (tool_call, max_tokens), ghi lại để sửa ở giai đoạn 3; chỉ sửa ngay khi là lỗi chặn hẳn luồng.
- [ ] **Step 9:** Quét bí mật, rồi commit `feat: công tắc Người mua | Người bán, trang kiểm tra về /`.

### Task 4: Đóng giai đoạn 1

- [ ] **Step 1:** Tự review toàn bộ diff giai đoạn 1 (`git diff <trước-Task-1>..HEAD --stat` rồi đọc các file Modify). Đối chiếu với spec mục 4.2 và 7.1.
- [ ] **Step 2:** Push `feat/ban-hang-tutin` lên origin (không force).
- [ ] **Step 3:** Báo người dùng: đã làm gì, ảnh chụp, test, lỗi Gemini nếu có. **Hỏi** có merge vào `main` (deploy) không và có chuyển prod sang Gemini không (`render.yaml` + khóa trên Render). PR #50 sẽ bị thay bởi nhánh này: đề nghị đóng sau khi merge.

---

## Các giai đoạn sau (lập kế hoạch chi tiết khi tới lượt)

- **GĐ 2: Người bán.**
  - Chuyển `.tm .card/.btn-*/.chip/.input` sang token xanh dương trong `app/globals.css`. Bỏ font Be Vietnam Pro ở `app/ban-hang/layout.tsx` (dùng Plus Jakarta Sans chung).
  - Header phần bán đổi thành Wordmark + `ModeSwitch` + menu tài khoản, nền navy giống trang mua.
  - Đổi "Vay Nhanh MoMo" thành "Vay vốn nhanh". Giữ "Thu tiền MoMo" dạng chữ thường, bỏ màu hồng nếu có.
  - Đi tay 10 tab với tài khoản demo, sửa lỗi. Chạy `vitest lib/ban-hang`.
- **GĐ 3: Bộ não agent-first.**
  - Thu gọn `verify.ts` thành lớp chặn bịa (URL / giá / sao / Mall phải có trong `Ledger`).
  - Bỏ `vague.ts`, `facts.ts`, `seller-questions.ts`. `scam-rules.ts` chuyển thành gợi ý.
  - Thêm công cụ `ask_user`. F1: agent gắn nhãn đánh giá, code tính điểm sau lọc. F7: loại shop.
  - Chạy bộ `lib/eval` trên Gemini, so với trước.
- **GĐ 4:**
  - F2 hỏi tiếp: `POST /api/check/[id]/hoi`, lịch sử lưu localStorage.
  - F4 dán ảnh: thêm phần ảnh vào `Message`, `GeminiClient` gửi data URI, client nén ≤ 1 MB.
- **GĐ 5:**
  - F5: bảng `price_points` (migration mới qua `db:generate`, kiểm tra không có DROP), ngưỡng 15% / 30 ngày.
  - F8: tổng tiền thật.
- **GĐ 6:**
  - F3 so sánh: mode `so_sanh` trong schema, chia sẻ được qua `/r`.
  - F6 tư vấn: nâng `tu_van` dùng `ask_user` + hồ sơ trên máy.
