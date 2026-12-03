# TuTin hai chế độ: giai đoạn 4 (F2 hỏi tiếp + F4 dán ảnh) — kế hoạch thực hiện

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (làm inline, không subagent). Steps dùng checkbox.

**Goal:** Người mua hỏi tiếp về món vừa kiểm (F2) và kiểm từ ảnh chụp màn hình (F4), chạy thật trên Gemini.

**Architecture:**
- **F4.** Trình duyệt nén ảnh rồi gửi kèm `POST /api/check`.
  - Runner gọi Gemini một lượt đọc ảnh (công cụ `doc_anh`), ra các dữ kiện trên ảnh.
  - Dữ kiện ghi vào sổ dưới nguồn giả `tutin:anh-chup` (kind `anh_chup`), để lớp chặn bịa kiểm được giá và câu trích trên ảnh.
  - Sau đó luồng chạy như kiểm theo tên (hoặc theo link nếu ảnh có link).
  - Không cache, không lưu ảnh.
- **F2.** `POST /api/check/[id]/hoi` dựng lại sổ từ bằng chứng 24 giờ (`checks.evidence`).
  - Agent trả lời qua công cụ `tra_loi`. Được gọi thêm tối đa 2 công cụ `search_web` / `read_page`.
  - Code bỏ câu có giá / nhãn Mall không có trong nguồn.
  - Lịch sử hỏi đáp chỉ nằm trong localStorage.

**Tech Stack:** Next 16, Zod 4, lib/llm (OpenAI-compat cho Gemini), Vitest, PGlite không cần.

**Spec:** `docs/superpowers/specs/2026-12-03-hai-che-do-mua-ban-design.md` (mục 5 F2, F4; mục 3; mục 9)

## Global Constraints

- **Ảnh:**
  - Chỉ nằm trong bộ nhớ của request, không lưu DB, không log.
  - Giao diện ghi: "Ảnh được gửi cho Google Gemini để đọc, TuTin không lưu ảnh."
  - Client nén: JPEG, cạnh dài ≤ 1600 px, ≤ 1 MB. Server nhận data URI `image/jpeg|png|webp`, ≤ 1.500.000 ký tự.
- **Đọc ảnh chỉ khi `LLM_PROVIDER=gemini`.** Provider khác thì ẩn nút, server báo lỗi.
- **Số tài khoản / số điện thoại trên ảnh:**
  - Không đưa vào kết quả hay bằng chứng: chuỗi ≥ 8 chữ số thay bằng `[số]`.
  - Chỉ ghi "ảnh có số tài khoản / số điện thoại để chuyển tiền riêng".
- **Câu hỏi tiếp (F2):**
  - Server không ghi DB, không log chữ.
  - Mỗi IP tối đa 30 câu / ngày (khóa `hoi:ip:<hash>`). Hạn mức chi ngày vẫn chặn.
  - Mỗi câu ghi chi phí vào `limits.record`.
- **Bằng chứng quá 24 giờ** → API trả 410 `het_han`. Giao diện đổi thành nút "Kiểm tra lại".
- **Lớp chặn bịa (theo `verify.ts`):**
  - Câu trả lời F2 có số tiền thì số đó phải có trong một URL câu trả lời trỏ tới, hoặc là giá đã có trong kết quả.
  - Câu nhận Mall phải có `mallProof`.
  - URL phải có trong sổ.
- Quét bí mật trước commit (`zsh $SP/scan.sh`). Không merge khi chưa được người dùng cho phép từng PR.

## Review Focus

1. **Lượt kiểm lấy từ cache:** bằng chứng nằm ở lượt gốc. Hỏi tiếp trên lượt cache vẫn phải trả lời được (service chép bằng chứng của lượt gốc).
2. **Ảnh không có tên sản phẩm** (ảnh mờ, ảnh không phải sản phẩm): báo lỗi rõ "Không đọc ra tên sản phẩm trên ảnh", không chạy tiếp, không tốn lượt tìm kiếm.
3. **Ảnh có link Tiki / Lazada:** dùng link đó (có giá gốc thật), không chỉ dùng tên.
4. **Câu hỏi tiếp lạc đề** ("thời tiết hôm nay"): agent trả lời là chỉ hỏi về món này, không gọi công cụ.
5. **Lịch sử > 6 lượt:** client chỉ gửi 6 lượt cuối, server cắt nếu client gửi nhiều hơn (schema `max(6)` → 400).

---

### Task 1: Ảnh trong tin nhắn LLM

**Files:** Modify `lib/llm/types.ts`, `lib/llm/gemini.ts`, `lib/llm/groq.ts`, `lib/llm/anthropic.ts`. Test `lib/llm/llm.test.ts`.

**Interfaces:**
- Produces:
  - `Message` user: `{ role: "user"; content: string; images?: string[] }` (data URI).
  - `GeminiClient` gửi `content: [{type:"text"},{type:"image_url",image_url:{url}}]`.
  - Groq / Anthropic gặp `images` thì ném `LlmError("…", "loi_api")`.

- [ ] **Step 1: Test:** GeminiClient với client giả (ghi lại tham số `create`): tin nhắn user có `images: ["data:image/jpeg;base64,AAAA"]` → `messages[1].content` là mảng gồm text và image_url. GroqClient với images → reject `LlmError`.
- [ ] **Step 2:** Chạy `pnpm exec vitest run lib/llm`. Kỳ vọng: FAIL.
- [ ] **Step 3:** Cài đặt.
- [ ] **Step 4:** Chạy lại. Kỳ vọng: PASS.
- [ ] **Step 5:** Commit `feat(llm): tin nhắn người dùng kèm ảnh (chỉ Gemini)`.

### Task 2: Đọc ảnh chụp màn hình

**Files:** Create `lib/agent/screenshot.ts`, `lib/agent/screenshot.test.ts`.

**Interfaces:**
- Produces:
  - `ScreenshotFacts = { ten_san_pham?: string; gia_vnd?: number; ten_shop?: string; nen_tang?: "tiki"|"shopee"|"lazada"|"tiktok"|"facebook"|"zalo"|"khac"; link?: string; chu_dang_ngo: string[]; co_stk: boolean; co_sdt: boolean }`.
  - `readScreenshot(image, llm, signal?) → Promise<{ facts?: ScreenshotFacts; usage?: Usage; model?: string; error?: string }>`: một lượt chat, `toolChoice {name:"doc_anh"}`, `effort:"low"`.
  - `SCREENSHOT_URL = "tutin:anh-chup"`.
  - `screenshotText(facts) → string`: chữ ghi vào sổ, ví dụ "Giá trên ảnh: 450.000 đ".
  - `maskDigits(s)`.

- [ ] **Step 1: Test:**
  - `maskDigits("STK 0123456789 Vietcombank")` → `"STK [số] Vietcombank"`.
  - `readScreenshot` với LLM giả trả `doc_anh` hợp lệ → facts đúng, `chu_dang_ngo` đã che số, tối đa 5 câu.
  - LLM trả sai mẫu → `error`.
  - LLM ném lỗi → `error`.
  - `screenshotText` có "Giá trên ảnh: 450.000 đ", câu trích trong ngoặc «», và không có chuỗi ≥ 8 chữ số.
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** Cài đặt.
- [ ] **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat(agent): đọc ảnh chụp màn hình bằng Gemini (F4)`.

### Task 3: Luồng kiểm từ ảnh

**Files:**
- Modify:
  - `lib/check/service.ts` (`CheckRequest` thêm `image`; ảnh luôn vào luồng thẩm định);
  - `lib/agent/runner.ts` (`RunInput.image`);
  - `lib/schema/check.ts` (Source kind `anh_chup`);
  - `lib/agent/prompt.ts` (mục ẢNH CHỤP);
  - `components/result-card.tsx` (`KIND_LABEL.anh_chup = "Ảnh bạn gửi"`, nguồn không có link).
- Test `lib/agent/runner.test.ts`, `lib/check/check.test.ts`.

**Interfaces:**
- Consumes: Task 2.
- Produces: runner bước "Đọc ảnh chụp màn hình".
  - **Ảnh có link** → kiểm theo link.
  - **Ảnh không có link:**
    - kiểm theo tên, với `nameHint = ten_san_pham` (không chạy lọc tên);
    - sổ có trang `tutin:anh-chup`;
    - `originalPrice = gia_vnd` để `vs_original` so với giá trên ảnh.
  - Không tra / ghi cache (`cacheKey` undefined).
  - Provider khác gemini → lỗi `link_khong_ho_tro` "Đọc ảnh cần Gemini".
  - Không có tên → lỗi `khong_tim_thay` "Không đọc ra tên sản phẩm trên ảnh…".

- [ ] **Step 1: Test (runner):**
  - (a) Ảnh có tên + giá + câu "chuyển khoản trước" → lượt model chính nhận `screenshot` trong tin nhắn đầu. Kết quả có nguồn kind `anh_chup`. Lý do trích giá 450.000 đ trỏ nguồn ảnh được giữ.
  - (b) Không tên → lỗi `khong_tim_thay`, `searches = 0`.
  - (c) Provider groq → lỗi.
  - (d) `cache` không được gọi.
- [ ] **Step 2: Test (service):** `CheckRequest` nhận `{input:"", image}`, từ chối ảnh không phải data URI.
- [ ] **Step 3:** FAIL.
- [ ] **Step 4:** Cài đặt.
- [ ] **Step 5:** PASS.
- [ ] **Step 6:** Commit `feat(check): kiểm sản phẩm từ ảnh chụp màn hình (F4)`.

### Task 4: Giao diện dán ảnh

**Files:**
- Create `lib/ui/image.ts` (`fitSize(w,h,max=1600)`, `compressImage(file) → Promise<string>` dùng canvas), `lib/ui/image.test.ts`.
- Modify `components/home.tsx`, `components/check-app.tsx`, `lib/ui/use-check.ts`, `app/page.tsx` (`imageInput = env().LLM_PROVIDER === "gemini"`).

- [ ] **Step 1: Test:** `fitSize(4000,3000)` → `{1600,1200}`; `fitSize(800,600)` giữ nguyên; `fitSize(1000,3000)` → `{533,1600}`.
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** Cài đặt.
  - Nút "Ảnh chụp" và dán ảnh vào ô nhập (onPaste).
  - Thẻ ảnh nhỏ có nút bỏ, kèm câu báo gửi ảnh cho Gemini.
  - Gửi `{input, image}`.
  - `imageInput=false` thì ẩn.
- [ ] **Step 4:** PASS + `pnpm typecheck`.
- [ ] **Step 5:** Commit `feat(ui): dán / chọn ảnh chụp màn hình để kiểm (F4)`.

### Task 5: Agent trả lời câu hỏi tiếp

**Files:** Create `lib/agent/followup.ts`, `lib/agent/followup.test.ts`. Modify `lib/agent/prompt.ts` (`FOLLOWUP_PROMPT`).

**Interfaces:**
- Produces:
  - `FollowupBody = z.object({ question: string 1–300, history: {q ≤300, a ≤1500}[] max 6 default [] })`.
  - `answerFollowup({ result, evidence, question, history }, llm, deps?: { impl? }) → Promise<{ answer: string; sources: {title,url}[]; usage: Usage; searches: number; model?: string; dropped: number }>`.

- [ ] **Step 1: Test (LLM giả):**
  - (a) Trả lời bằng bằng chứng, nguồn là URL trong sổ → giữ nguyên.
  - (b) Câu có giá không có trong nguồn → câu bị bỏ, `dropped=1`.
  - (c) URL lạ → bỏ khỏi `sources`.
  - (d) Gọi `search_web` rồi `tra_loi` → `searches=1`.
  - (e) Sau 2 lần gọi công cụ thì lượt sau bắt buộc `tra_loi`.
  - (f) Bỏ hết câu → câu dự phòng "TuTin chưa có đủ dữ liệu…".
  - (g) Tin nhắn gửi model có lịch sử và kết quả rút gọn.
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** Cài đặt.
- [ ] **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat(agent): trả lời câu hỏi tiếp trên kết quả, có chặn bịa (F2)`.

### Task 6: API hỏi tiếp + bằng chứng cho lượt cache

**Files:** Create `app/api/check/[id]/hoi/route.ts`, `lib/check/followup.ts` (`askFollowup(id, body, deps)`), `lib/check/followup.test.ts`. Modify `lib/check/service.ts` (cache hit → chép bằng chứng lượt gốc).

**Interfaces:**
- Produces: `askFollowup → { status: 200, body:{answer,sources} } | { status: 400|404|410|429, body:{code,message} }`.

- [ ] **Step 1: Test:**
  - Không có lượt → 404.
  - Không bằng chứng → 410 `het_han`.
  - Hết 30 câu → 429.
  - Hạn mức chi hết → 429.
  - Thành công → 200 và `limits.record` được gọi với `checks:0`.
  - Service: lượt cache có `out.cached` → evidence của lượt gốc được lưu cho lượt mới.
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** Cài đặt (route chỉ đọc body, tính client như `/api/check`, gọi `askFollowup`). Không log chữ.
- [ ] **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat(api): POST /api/check/[id]/hoi (F2)`.

### Task 7: Giao diện hỏi tiếp

**Files:**
- Create `components/followup.tsx`, `lib/ui/followup-history.ts` (`loadHistory(id)`, `saveHistory(id, turns)` giữ 6 lượt), `lib/ui/followup-history.test.ts`.
- Modify `components/result-card.tsx`: mục "Hỏi thêm về món này" khi có `checkId`, nằm sau các nút hành động.

- [ ] **Step 1: Test:**
  - `saveHistory` cắt còn 6 lượt cuối.
  - `loadHistory` chịu được JSON hỏng.
  - ResultCard có `checkId` → có chữ "Hỏi thêm về món này". Không có → không.
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** Cài đặt.
  - 3 gợi ý nhanh, ô nhập, danh sách hỏi đáp kèm nguồn.
  - 410 → "Kết quả đã quá 24 giờ" + nút Kiểm tra lại.
  - 429 → báo hết lượt.
  - Câu báo gửi câu hỏi cho Gemini.
- [ ] **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat(ui): hỏi thêm về món vừa kiểm (F2)`.

### Task 8: Chạy thật, sửa lỗi

- [ ] **Step 1:** Rebuild, chạy 3459 với Gemini.
  - Một ảnh chụp sản phẩm thật (tạo ảnh từ trang Tiki bằng CDP) → kết quả có nguồn "Ảnh bạn gửi".
  - Hỏi tiếp 2 câu, trong đó 1 câu cần tìm thêm.
  - Chụp màn hình điện thoại.
- [ ] **Step 2:** Mỗi lỗi một test viết trước.
- [ ] **Step 3:** Chạy `pnpm typecheck && pnpm lint && pnpm test && pnpm build`.
- [ ] **Step 4:** Push, mở PR vào `main`, báo người dùng, chờ cho phép merge. Sau merge thì deploy Vercel.
