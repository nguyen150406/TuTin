# TuTin hai chế độ: giai đoạn 3 (bộ não agent-first) — kế hoạch thực hiện

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (dự án này làm inline, không subagent). Steps dùng checkbox.

**Goal:** Agent người mua tự suy luận: kết luận, lý do, câu hỏi cho shop, gắn nhãn từng đánh giá đáng ngờ (F1), xếp loại shop (F7), hỏi lại khi tên mơ hồ (`ask_user`). Code chỉ lo dữ liệu, toán và lớp chặn bịa.

**Architecture:**
- Bỏ các lớp luật quyết định nội dung: `vague.ts`, `facts.ts`, `seller-questions.ts`, phần "gắn luật vào kết quả" và "giá thấp bất thường" trong `verify.ts`.
- `scam-rules.ts` thành **gợi ý** (`scam_hints`) đưa agent. Riêng gợi ý mức nặng mà agent bỏ qua thì vẫn gắn và chặn "Nên mua" (sàn an toàn, xem Ruling R3).
- `verify.ts` thành lớp chặn bịa:
  - URL / giá như cũ;
  - thêm số sao, số đánh giá, nhãn Mall / gian hàng chính hãng, loại shop;
  - điểm trên sàn (`on_platform`) do code viết từ sổ.
- F1: code đánh số đánh giá Tiki (`r1…`) kèm gợi ý; agent trả nhãn; code tính điểm sau lọc và chỉ nhận id có thật.
- `ask_user`: một lượt model ngắn ("lọc tên") chạy song song với bước gom dữ liệu khi người dùng gõ tên không kèm link.

**Tech Stack:** TypeScript, Zod 4, Vitest, Next 16 (React 19) cho phần hiển thị.

**Spec:** `docs/superpowers/specs/2026-12-03-hai-che-do-mua-ban-design.md` (mục 2 "Tuyệt đối tránh", 4.1, 5 F1 / F7, 7 giai đoạn 3)

## Global Constraints

- Không có giá, link, số sao, "shop Mall / chính hãng" nào trong kết quả mà không có trong dữ liệu công cụ trả về (sổ `Ledger`).
- Thiếu dữ liệu thì về `chua_du_du_lieu` hoặc nói rõ phần thiếu. Sàn không đọc được đánh giá thì ghi đúng như vậy.
- Code chạy được với cả Groq lẫn Gemini. Gemini dùng `reasoning_effort: medium` cho lượt kiểm tra. Mục tiêu ≤ 4 lượt model cho một lần kiểm tra link.
- Số đánh giá tối thiểu để tính điểm sau lọc: 5 (spec mục 9).
- Không lưu / log nội dung người dùng trên server.
- Chữ tiếng Việt có dấu, không lộ từ kỹ thuật (tier, rating, match…).
- Quét bí mật trước mỗi commit như giai đoạn 1–2. Không merge, không đổi env Render.

## Review Focus

1. **Phủ định không phải tự nhận**: câu "Shop thường, không phải gian hàng chính hãng" và "shop tự ghi 'Mall' trong tên" không được bị lớp chặn Mall xóa. Test ở Task 2.
2. **Câu đếm một phần đánh giá**: "3 đánh giá chê pin yếu" khi đã đọc 20 đánh giá là hợp lệ, không bị chặn như số đánh giá bịa. Test ở Task 2.
3. **Khóa cache khi trả lời câu hỏi lại**: gõ "tai nghe bluetooth", chọn "Redmi Buds 6 Play" thì kết quả phải lưu theo tên đã chọn. Không được để người sau gõ "tai nghe bluetooth" nhận kết quả Redmi. Test ở Task 5.
4. **Lượt lọc tên lỗi / chậm**: model lỗi, 429 hoặc quá 6 giây thì cứ kiểm tiếp theo tên đã gõ, không hỏi, không lỗi trắng. Test ở Task 5.
5. **Model không gắn nhãn đánh giá** (Groq nhỏ hay quên): dùng gợi ý của code, ghi nguồn nhãn là `goi_y`. Thẻ vẫn hiện số đánh giá đã đọc. Test ở Task 1.

---

### Task 1: F1 — đánh số đánh giá, tính điểm từ nhãn của agent

**Files:**
- Modify: `lib/schema/check.ts`:
  - `ReviewInsight` thêm `read?`, `suspicious?`, `avg_all?`, `flagged?: {quote, why}[]`;
  - thêm `ShopType`, `ShopCheck`, `SHOP_LABEL`, và `CheckResult.shop?` (Task 2 dùng).
- Rewrite: `lib/agent/review-check.ts`, `lib/agent/review-check.test.ts`.

**Interfaces (Produces):**
```ts
export type ReviewHint = "lap_lai" | "chung_chung" | "chua_mua" | "don_ngay";
export type ReviewItem = { id: string; rating: number; date?: string; purchased: boolean; text: string; hints: ReviewHint[] };
export type ReviewLabel = { id: string; dang_ngo: boolean; ly_do?: string };
export type ReviewSummary = { read: number; suspicious: number; avg_all: number; adjusted_rating?: number; flagged: { quote: string; why: string }[]; by: "agent" | "goi_y" };
export function reviewItems(reviews: TikiReview[]): ReviewItem[];            // id r1…rN, chỉ rating 1–5, text ≤ 200 ký tự
export function summarizeReviews(items: ReviewItem[], labels?: ReviewLabel[]): ReviewSummary | undefined; // < 5 → undefined
export function reviewSummaryText(s: ReviewSummary): string;
export function attachReviewCheck(result: CheckResult, items: ReviewItem[], labels: ReviewLabel[] | undefined, url: string | undefined, ledger: Ledger): void;
export const ShopType = z.enum(["mall_chinh_hang", "nha_ban_le_lon", "shop_thuong", "khong_ro"]);
export const ShopCheck = z.object({ type: ShopType, reason: z.string().min(1), source_ids: z.array(z.string().min(1)) });
```

- [ ] **Step 1: Viết test** `lib/agent/review-check.test.ts`:
  - `reviewItems`:
    - id `r1`…; hai đánh giá trùng chữ → cả hai có `lap_lai`;
    - 5★ "Tốt" → `chung_chung`; `purchased: false` → `chua_mua`;
    - ≥ 5 đánh giá và ≥ 30% cùng một ngày → `don_ngay`.
  - `summarizeReviews(items, labels)`:
    - nhãn `{id:"r99"}` bị bỏ;
    - `suspicious` = số id thật có `dang_ngo`;
    - `adjusted_rating` = trung bình đánh giá sạch (cần ≥ 3 đánh giá sạch), làm tròn 1 số;
    - `flagged[0].quote` là chữ đánh giá do code chép (không lấy chữ model), `why` = `ly_do`, tối đa 3 mục;
    - `by: "agent"`.
  - `labels` = undefined → dùng `hints`, `by: "goi_y"`, `why` = chữ của gợi ý ("lặp lại nguyên văn"…). 4 đánh giá → `undefined`.
  - `reviewSummaryText`: `"Đọc 5 đánh giá trên Tiki · 2 đáng ngờ · còn 4,3★ (gốc 4,6★)"`. Không có đáng ngờ: `"Đọc 5 đánh giá trên Tiki · chưa thấy đánh giá đáng ngờ (4,6★)"`.
  - `attachReviewCheck`:
    - ≥ 5 đánh giá → `review_insight` có `read / suspicious / avg_all / adjusted_rating / flagged / checked`, nguồn là URL Tiki (thêm vào `sources` nếu thiếu), giữ `independent_summary`;
    - 1–4 đánh giá → `checked = "Mới đọc được N đánh giá trên Tiki, chưa đủ để lọc đánh giá ảo."`;
    - 0 đánh giá / không có URL → `checked = "TuTin chưa đọc được đánh giá của người mua cho món này."`.
- [ ] **Step 2:** `pnpm exec vitest run lib/agent/review-check.test.ts`. Kỳ vọng: FAIL (chưa có hàm mới).
- [ ] **Step 3:** Viết lại `review-check.ts` theo Interfaces. Giữ cách phát hiện cũ (trùng chữ ≥ 8 ký tự, 5★ ≤ 3 chữ, chưa mua, ngày dồn ≥ 5 và ≥ 30%) làm gợi ý. Thêm các trường schema.
- [ ] **Step 4:** Chạy lại. Kỳ vọng: PASS. (`runner.ts` còn gọi API cũ nên typecheck đỏ tới Task 4: chấp nhận, ghi ledger.)
- [ ] **Step 5:** Commit `feat(agent): F1 đánh số đánh giá, điểm sau lọc tính từ nhãn của agent`.

### Task 2: Lớp chặn bịa (`verify.ts`) + loại shop (F7)

**Files:**
- Modify: `lib/agent/verify.ts`, `lib/agent/verify.test.ts`, `lib/agent/ledger.ts` (`StructuredOffer.authentic?: boolean`), `lib/agent/tools.ts` (tiki_product ghi `authentic`).

**Interfaces:**
- Consumes: `ShopCheck`, `ShopType` (Task 1).
- Produces:
```ts
SubmitInput = CheckResult.omit({ mode, partial, sources, seller_questions, shop, review_insight }).extend({
  …như cũ…,
  review_insight: z.object({ independent_summary: z.string().optional(), source_ids }).optional(),
  shop: ShopCheck.optional(),
  review_labels: z.array(z.object({ id: z.string(), dang_ngo: z.boolean().default(true), ly_do: z.string().max(160).optional() })).optional(),
  seller_questions: z.array(z.string().min(5)).default([]),
});
verify(input, ledger, opts: { partial?; platform?; productUrl?; nameOnly?; productImages?; reviewsRead?: number; hints?: RuleSignal[] })
export function mallProof(ledger: Ledger, url: string): boolean;   // tier 1 | authentic | chữ trang có từ Mall mạnh
export function claimsMall(text: string): boolean;                 // từ mạnh, không tính câu phủ định / tự nhận
export function unprovenStats(text: string, ids: string[], sources: {id; url}[], ledger: Ledger, reviewsRead?: number): string[];
```
- Từ Mall mạnh (so sau khi bỏ dấu, viết thường): `shopee mall | lazmall | mall | official store | gian hang chinh hang | nha phan phoi chinh thuc | dai ly uy quyen`.
  - Chữ "chính hãng" đứng một mình không tính: tên shop nào cũng ghi.
  - Phủ định / tự nhận: trong ~25 ký tự trước từ khóa có `khong | chua | tu nhan | tu ghi | ghi la | nhan la | tu xung`.

- [ ] **Step 1: Viết test** trong `verify.test.ts`:
  - **shop**:
    - `mall_chinh_hang` cho trang không có bằng chứng → thành `khong_ro`, có note `mall`;
    - trang Tiki `tier 1` → giữ;
    - trang có chữ "LazMall" trong sổ → giữ;
    - trang nhà bán lẻ tier 2 khai `mall_chinh_hang` → `nha_ban_le_lon`;
    - gõ tên (nameOnly) → không có `shop`.
  - **Mall trong chữ**:
    - lý do "Shopee Mall chính hãng" trỏ nguồn không có bằng chứng → bị bỏ (note `mall`);
    - "Shop thường, không phải gian hàng chính hãng" → giữ (Review Focus 1);
    - `trust_reason` "Shopee Mall" ở nơi tier 2 → thành "Nhà bán lẻ lớn".
  - **Sao / số đánh giá**:
    - lý do "4,9★ / 3.000 đánh giá" trỏ nguồn có rating 4,8 / 120 → bỏ (note `sao`);
    - "4,8★ / 120 đánh giá" → giữ;
    - "3 đánh giá chê pin yếu" với `reviewsRead: 20` → giữ (Review Focus 2).
  - **on_platform / product**: `product.rating`, `rating_count`, `sold` lấy từ sổ, không lấy số model ghi. `review_insight.on_platform = "4,8★ / 120 đánh giá"` do code viết.
  - **seller_questions**: tối đa 3; câu có URL hoặc số tiền bị bỏ.
  - **Gợi ý nặng bị bỏ qua**: `hints: [hua_chua_benh nặng]`, model nộp `nen_mua` không có dấu hiệu → kết quả có `hua_chua_benh` nguồn s1, verdict `can_nhac`, có note `goi_y`. Gợi ý `vua` bị bỏ qua → không gắn.
  - **Đã bỏ**: không còn tự thêm `gia_thap_bat_thuong`. Viết lại / xóa các test cũ phụ thuộc `ruleSignals` và bước 7.
- [ ] **Step 2:** `pnpm exec vitest run lib/agent/verify.test.ts`. Kỳ vọng: FAIL ở các test mới.
- [ ] **Step 3:** Sửa `verify.ts` theo Interfaces:
  - Bỏ `questionGroup`. Món sức khỏe vẫn không gợi ý món thay thế, qua `isHealthProduct(name)`: regex nhóm `suc_khoe` chép từ `seller-questions.ts` (Ruling R2).
  - Headline có Mall / sao không chứng minh được → note rồi thay bằng `` `${VERDICT_LABEL[verdict]} – xem lý do bên dưới` ``. Lượt sửa lại (Task 4) cho model viết lại trước.
- [ ] **Step 4:** Chạy lại. Kỳ vọng: PASS.
- [ ] **Step 5:** Commit `feat(agent): lớp chặn bịa cho sao, số đánh giá, nhãn Mall và loại shop (F7)`.

### Task 3: `scam-rules` thành gợi ý

**Files:**
- Modify: `lib/agent/scam-rules.ts` (chú thích đầu file + luật `gia_thap_bat_thuong`), `lib/agent/scam-rules.test.ts`.

- [ ] **Step 1: Viết test:**
  - `refPrices` [2,5tr, 2,6tr, 2,8tr], giá 1tr → có `gia_thap_bat_thuong` mức `vua`, evidence nêu giá và trung vị dạng "1.000.000 đ";
  - chỉ 2 giá tham chiếu → không có.
- [ ] **Step 2:** Chạy. Kỳ vọng: FAIL.
- [ ] **Step 3:** Thêm luật. Đổi chú thích: "gợi ý cho agent, không tự quyết; chỉ mức nặng bị bỏ qua mới gắn lại (verify)".
- [ ] **Step 4:** Chạy. Kỳ vọng: PASS.
- [ ] **Step 5:** Commit `refactor(agent): luật dấu hiệu lừa đảo chỉ còn là gợi ý cho agent`.

### Task 4: Runner agent-first + prompt mới, xóa `facts.ts` / `seller-questions.ts`

**Files:**
- Modify: `lib/agent/runner.ts`, `lib/agent/prompt.ts`, `lib/agent/advice.ts`, `lib/agent/runner.test.ts`, `docs/02-kien-truc.md` (mục 5).
- Delete: `lib/agent/facts.ts`, `lib/agent/facts.test.ts`, `lib/agent/seller-questions.ts`, `lib/agent/seller-questions.test.ts`.

**Interfaces:**
- Consumes: `reviewItems`, `attachReviewCheck` (Task 1); `verify(..., { reviewsRead, hints })`, `SubmitInput.review_labels` (Task 2).
- Produces:
  - `CACHE_VERSION = "v3:"`;
  - tin nhắn đầu cho model có `scam_hints` và `reviews_to_label` (thay `system_scam_signals`; bỏ `reviews` trùng trong `data` / `same_product_on_tiki`).

- [ ] **Step 1: Sửa test** `runner.test.ts`:
  - **review**: link Tiki có 5 đánh giá, model nộp `review_labels: [{id:"r1", dang_ngo:true, ly_do:"Lặp nguyên văn"}, {id:"r2", …}]` → `review_insight.checked` chứa "2 đáng ngờ", `adjusted_rating` 4.3, `flagged[0].why` "Lặp nguyên văn". Tin nhắn đầu có `reviews_to_label`.
  - **gợi ý**:
    - tin nhắn đầu có `scam_hints`, không còn `system_scam_signals`;
    - step "Soi dấu hiệu lừa đảo" có detail "Thấy 1 điểm đáng ngờ, trợ lý sẽ xem xét";
    - model bỏ qua gợi ý nặng → có lượt sửa lại (2 request), kết quả không `nen_mua`.
  - **seller_questions** lấy từ model (SUBMIT có 2 câu → kết quả có đúng 2 câu). Không còn câu mẫu của code.
  - **Gemini**: `fakeLlm` với `provider: "gemini"` → request có `effort: "medium"`. Groq → không đặt `effort`.
  - **Bỏ bổ sung của facts.ts**: model không ghi cheaper → kết quả không tự thêm nơi bán.
- [ ] **Step 2:** `pnpm exec vitest run lib/agent/runner.test.ts`. Kỳ vọng: FAIL.
- [ ] **Step 3:** Sửa `runner.ts`:
  - bỏ import `facts`, `seller-questions`, `strengthen`, `sellerQuestions` (cả nhánh cache);
  - `ruleSignals` → `hints` (vẫn `scamRules(...)`);
  - danh sách đánh giá:
    - nguồn: Tiki gốc (`originalMeta.reviewItems`), hoặc món Tiki khớp `chac_chan` (`tiki.reviews`);
    - `reviewItems` → `firstMessage` → `verify({ reviewsRead: items.length, hints })` → `attachReviewCheck(result, items, submitted?.review_labels, url, ledger)`;
  - `effort: deps.llm.provider === "gemini" ? "medium" : undefined`;
  - `needsRepair` thêm note `goi_y`, `mall`, `sao`.
- [ ] **Step 4:** `prompt.ts`: viết lại các phần sau (giữ phần mức tin cậy, cheaper, sources, chữ dễ hiểu):
  - **DẤU HIỆU**: `scam_hints` là gợi ý code thấy. Bạn tự đánh giá; dùng thì chép vào `scam_signals` kèm nguồn.
  - **ĐÁNH GIÁ**: `reviews_to_label` → `review_labels`. Chỉ cần liệt kê đánh giá đáng ngờ, kèm lý do ngắn. Ưu / nhược lấy từ điều người mua thật hay nhắc, trích nguồn trang Tiki.
  - **NGƯỜI BÁN**: `shop.type` theo 4 loại, lý do có nguồn. Không ghi Mall / gian hàng chính hãng nếu dữ liệu không có chữ đó, không có nhãn chính hãng Tiki, không phải Tiki Trading.
  - **HỎI SHOP**: `seller_questions` 2–3 câu theo đúng món (bảo hành, nguồn gốc, đổi trả…), không chèn giá hay link; `dung_mua` thì để [].
- [ ] **Step 5:** `advice.ts`:
  - `buildOption` đưa `signals` thẳng vào `input.scam_signals` (nguồn `s1`);
  - bỏ `sellerQuestions` (tùy chọn tư vấn tạm không có câu hỏi shop tới F6, Ruling R4).
  - Xóa 4 file.
- [ ] **Step 6:** `docs/02-kien-truc.md` mục 5:
  - thêm `shop`, các trường mới của `review_insight`;
  - `seller_questions` do agent viết;
  - bỏ câu nhắc `facts.ts`.
- [ ] **Step 7:** `pnpm exec vitest run lib/agent && pnpm typecheck`. Kỳ vọng: PASS.
- [ ] **Step 8:** Commit `feat(agent): agent tự viết kết luận, câu hỏi shop, nhãn đánh giá; bỏ lớp luật facts / seller-questions`.

### Task 5: `ask_user` thay `vague.ts`

**Files:**
- Modify: `lib/agent/tools.ts` (`askUserTool`, `toolDefs(list = TOOLS)`), `lib/agent/prompt.ts` (`TRIAGE_PROMPT`), `lib/agent/runner.ts`, `lib/agent/runner.test.ts`.
- Delete: `lib/agent/vague.ts`, `lib/agent/vague.test.ts`.

**Interfaces:**
- `askUserTool`:
  - schema `{ question: string 5–200, quick_replies: string(≤80)[] ≤4 default [] }`;
  - không nằm trong `TOOLS` của lượt kiểm tra.
- `triageName(name, items, llm, ms): Promise<{ ask?: { question: string; quick_replies: string[] }; usage?: Usage; model?: string }>` (runner, không export).
- `cacheKeyOf(link, nameHint)`: gõ tên thì dùng `normalize(nameHint ?? name_guess)`.

- [ ] **Step 1: Sửa / viết test** `runner.test.ts`:
  - **gõ tên chung chung**:
    - lượt đầu model gọi `ask_user` với 3 gợi ý (2 có trong kết quả Tiki, 1 bịa) → `status: "ask"`;
    - `quick_replies` chỉ còn 2 gợi ý có thật;
    - không có lượt kiểm tra chính.
  - **gõ tên đủ rõ**: lượt lọc tên không gọi công cụ → kiểm bình thường. Thứ tự request: lọc tên (chỉ có công cụ `ask_user`) rồi lượt chính.
  - **lọc tên lỗi** (lượt đầu ném `LlmError gioi_han_toc_do`) → vẫn ra kết quả (Review Focus 4).
  - **đã trả lời** (`nameHint`) → không chạy lọc tên.
  - **link** (không phải gõ tên) → không chạy lọc tên.
  - `cacheKeyOf(nameOnly "tai nghe bluetooth", "Redmi Buds 6 Play")` = `"v3:ten:redmi buds 6 play"` (Review Focus 3).
  - Bỏ test cũ của vague.
- [ ] **Step 2:** Chạy. Kỳ vọng: FAIL.
- [ ] **Step 3:** Code:
  - gõ tên chưa có `nameHint` → `tikiItemsP = tikiSearch(name)` dùng chung cho lọc tên và bước 0c;
  - `triageName` chạy song song với tìm kiếm web, giới hạn 6 giây, `effort: "low"`, `toolChoice: "auto"`;
  - chờ kết quả lọc tên trước khi đọc trang nhà bán lẻ:
    - có `ask` → phát sự kiện `ask` + `done`, trả `status: "ask"`;
    - lỗi / quá giờ → bỏ qua;
  - gợi ý chỉ giữ khi chữ (đã `normalize`) nằm trong tên một món Tiki;
  - tính usage / rounds của lượt lọc tên; bỏ câu tìm `brandFirstQuery` (q3) (Ruling R5).
- [ ] **Step 4:** `pnpm exec vitest run lib/agent && pnpm typecheck && pnpm lint`. Kỳ vọng: PASS.
- [ ] **Step 5:** Commit `feat(agent): agent tự hỏi lại khi tên mơ hồ (ask_user), bỏ vague.ts`.

### Task 6: Hiển thị F1 / F7 trên thẻ kết quả

**Files:**
- Modify: `components/result-card.tsx`, `lib/ui/result-card.test.ts`, `lib/schema/fixtures.ts` (thêm `shop` + số đánh giá vào `SAMPLE_NEN_MUA`).

- [ ] **Step 1: Viết test:**
  - `shop: {type:"mall_chinh_hang", reason:"Tiki Trading tự bán", source_ids:["s1"]}` → có "Gian hàng chính hãng" và "Tiki Trading tự bán";
  - `review_insight.flagged: [{quote:"Tốt", why:"Chỉ một chữ"}]` + `checked` → có `“Tốt”` và "Chỉ một chữ";
  - không có `shop` → không có nhãn loại shop.
- [ ] **Step 2:** Chạy. Kỳ vọng: FAIL.
- [ ] **Step 3:** Sửa giao diện:
  - Dưới tên sản phẩm: một dòng gồm chip loại shop (`SHOP_LABEL`; màu: chính hãng / bán lẻ lớn `bg-go-soft text-go`, shop thường `bg-wait-soft`, chưa rõ `bg-surface-alt`) + lý do + `Refs`.
  - Mục "Review nói gì": câu `checked`, rồi danh sách "Đánh giá đáng ngờ" (tối đa 3, chữ trích trong ngoặc kép + lý do).
  - Giữ token xanh dương.
- [ ] **Step 4:** `pnpm exec vitest run lib/ui && pnpm typecheck && pnpm lint`. Kỳ vọng: PASS.
- [ ] **Step 5:** Commit `feat(ui): hiện loại shop và đánh giá đáng ngờ trên thẻ kết quả`.

### Task 7: Chạy thật trên Gemini, bộ đánh giá, kiểm tra toàn bộ

- [ ] **Step 1:** `pnpm typecheck && pnpm lint && pnpm test && pnpm build`. Kỳ vọng: tất cả qua.
- [ ] **Step 2:** Chạy lại server 3459 (env `../TuTin/.env.local`, Gemini). Thử thật 4 lượt qua `POST /api/check`:
  - link Tiki chính hãng;
  - gõ tên đủ rõ ("Redmi Buds 6 Play");
  - gõ tên chung chung ("tai nghe bluetooth"), kỳ vọng `ask` + gợi ý;
  - trả lời một gợi ý.
  - Ghi thời gian, số lượt model (trace), có `shop` / `review_insight`, và chi tiết bị lớp chặn bỏ.
- [ ] **Step 3:** `pnpm eval --split dev` với env Gemini. So với báo cáo Groq gần nhất (`../TuTin/eval/reports/2026-11-29T19-16-23-541Z-dev.md`): đúng kết luận, báo nhầm, thời gian.
- [ ] **Step 4:** Sửa lỗi tìm thấy: mỗi lỗi một test viết trước. Commit, push nhánh `feat/agent-first`, báo người dùng.
