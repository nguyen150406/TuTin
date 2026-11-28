# 02 · Kiến trúc kỹ thuật – TuTin

> Phiên bản 1.2 · 26/11/2026 · Người giữ: người làm Agent (AI + BE)
> Phạm vi tính năng lấy từ [01-PRD-MVP-scope.md](01-PRD-MVP-scope.md). File này chỉ nói **làm thế nào**. Đổi hợp đồng (mục 5, 8) thì sửa file này trong cùng PR với code.

## 1. Tổng quan

```
Trình duyệt (điện thoại)
   │  POST /api/check  →  luồng text/event-stream (đọc bằng fetch + ReadableStream)
   │  GET  /api/check/[id]  →  trạng thái + kết quả (khi mất kết nối)
   ▼
Next.js (TypeScript), một web service trên Render (gói free, D28)
   ├─ Tiền xử lý (code): parse_link → cache → Tiki (nếu là link Tiki)
   ├─ Agent runner ──► Claude Messages API (tool use, streaming)
   │                     ├─ web_search, web_fetch (chạy phía Anthropic)
   │                     └─ công cụ của mình (chạy trên server): report_plan, tiki_search,
   │                        shopee_search*, tiktok_search*, match_product, submit_result
   ├─ Kiểm chứng (code): danh sách URL đã thấy, giá, so khớp, luật lừa đảo, luật kết luận
   ├─ /r/[id]           trang kết quả chia sẻ + ảnh xem trước (next/og)
   ├─ /thu/[checkId]    thử đồ đúng kích thước (module TryOn, mục 14; bật bằng TRYON_ENABLED)
   ├─ /api/watch        đặt / hủy canh giá
   └─ /api/cron/watches gọi bởi workflow GitHub Actions theo lịch, mỗi 6 giờ (có mã bí mật)
Postgres (Render): checks · check_steps · watches · usage_daily · rate_limits
* chỉ bật khi có key affiliate
```

**Một dịch vụ, một database.** Đội 2 người, 8 ngày: không tách microservice, không có dịch vụ Python riêng.

## 2. Tech stack

| Lớp | Chọn | Vì sao | Không chọn |
|---|---|---|---|
| Runtime | Node.js bản LTS hiện hành, pnpm | Ổn định, cài nhanh | — |
| Web + API | Next.js (App Router) + TypeScript + Tailwind + shadcn/ui | Một codebase cho trang và API; shadcn cho sẵn component đẹp, dễ sửa | Tách FE/BE riêng (thêm việc deploy) |
| LLM | Claude API qua `@anthropic-ai/sdk` (SDK chính thức) | Tool use, web search có sẵn, streaming | LangChain, Vercel AI SDK (thêm lớp trung gian, không cần) |
| Schema | Zod: một schema dùng cho công cụ, kiểm chứng và giao diện | Một nguồn sự thật cho hợp đồng AI ↔ FE | Viết type tay ở nhiều nơi |
| DB | Postgres + Drizzle ORM | Nhẹ, type-safe, migration bằng SQL | Prisma (nặng hơn); Redis (Postgres đủ cho cache + rate limit) |
| Hosting | **Render gói free** (D28): web service + Postgres, cấu hình trong `render.yaml`; cron chạy bằng GitHub Actions | Miễn phí đến hết cuộc thi; là server Node thật nên giữ được kết nối SSE 45 giây; ngủ sau 15 phút thì chống bằng uptime monitor (08 mục 4) | Railway (tài khoản đã hết dùng thử, phải trả gói Hobby); Vercel (giới hạn thời gian chạy hàm và cron tùy gói, rủi ro với SSE dài) |
| Email | Resend + tên miền đã xác minh | API đơn giản; cần tên miền riêng mới gửi được cho người ngoài | SMTP Gmail (dễ vào spam) |
| Ảnh xem trước | `next/og` + font tiếng Việt đóng gói kèm (vd Be Vietnam Pro) | Không có font thì dấu tiếng Việt bị lỗi | — |
| Test | Vitest cho code (parse_link, kiểm chứng, luật); script đánh giá chạy bằng `tsx` | Nhanh, cùng ngôn ngữ | — |
| Theo dõi | Uptime monitor miễn phí (vd UptimeRobot) + bảng `check_steps` | Đủ cho cuộc thi | Sentry, Datadog (chưa cần) |

**Đã tối ưu chưa?** Với đội 2 người và 8 ngày, đây là bộ ít thành phần nhất mà vẫn đủ: một ngôn ngữ, một dịch vụ, một database, một nơi deploy. Điểm nghẽn thật không nằm ở framework mà ở **độ trễ của agent** và **nguồn dữ liệu**. Hai việc đó xử lý ở mục 3, 4 và 7.

## 3. Vòng lặp agent

```
Hiểu nhu cầu → Lập kế hoạch → Gọi công cụ → Tự kiểm chứng → Kết luận → Hành động
```

**Bước 0 – Tiền xử lý (code, ≤ 2 giây):**
1. Đầu vào là link → `parse_link`: mở link rút gọn, xác định sàn, mã sản phẩm, đoán tên từ URL hoặc thẻ `og:title` của trang.
2. Tra cache 24h theo khóa `sàn:mã` hoặc chuỗi đã chuẩn hóa. Có cache → trả `result` ngay.
3. Link Tiki → gọi Tiki lấy giá + review ngay (đưa vào ngữ cảnh cho agent).
4. Link TikTok / Lazada / Shopee không lấy được tên → sự kiện `ask` xin người dùng gõ tên sản phẩm (không đoán).

**Bước 1 – Lập kế hoạch:** prompt yêu cầu agent gọi `report_plan` trước tiên (3–5 bước, mỗi bước có `id`). Runner phát sự kiện `plan`.

**Bước 2 – Gọi công cụ:** agent tự chọn công cụ; nhiều công cụ trong một lượt chạy **song song**. Mỗi lần gọi (kể cả `web_search` / `web_fetch` phía Anthropic, nhận ra qua khối `server_tool_use`) runner phát `step`, kèm `plan_step_id` nếu agent ghi.

**Bước 3 – Kết luận:** agent gọi `submit_result` (schema `CheckResult`, `strict: true`). Runner dừng vòng lặp khi nhận được.

**Bước 4 – Kiểm chứng (code):** chạy theo thứ tự ở mục 6. Kết quả sau kiểm chứng mới gửi `result`.

**Giới hạn cứng (code, không giao cho LLM):**

| Giới hạn | Giá trị |
|---|---|
| Số vòng gọi công cụ | tối đa 5 (món < 200k: 3, khi làm SAA-25) |
| Thời gian tìm kiếm | đến giây 28 thì runner chèn tin nhắn hệ thống "hết giờ, gọi submit_result với dữ liệu đang có" |
| Hạn chót | giây 42 chưa có `submit_result` → trả `result` với `partial: true` từ dữ liệu đã kiểm chứng |
| Timeout mỗi công cụ của mình | 8 giây; lỗi → `tool_result` có `is_error`, agent tự chọn đường khác |
| `max_uses` của web_search / web_fetch | 4 / 5 mỗi lượt |
| Ngắt kết nối | Lượt chạy vẫn tiếp tục và lưu kết quả; client lấy lại bằng `GET /api/check/[id]` |

**Vì sao tự viết vòng lặp trên Messages API** (không dùng Managed Agents): cần kiểm soát chặt độ trễ, phát từng bước qua SSE, key affiliate nằm trên server của mình, ít phần beta nhất. Xem [06-quyet-dinh.md](06-quyet-dinh.md) D6.

## 4. Cấu hình Claude

| Tham số | Giá trị | Ghi chú |
|---|---|---|
| `model` | `claude-opus-5-5` | Model mặc định hiện tại |
| `thinking` | `{type: "adaptive"}` | Opus 5.5 không tắt được thinking; chỉnh độ sâu bằng effort |
| `output_config.effort` | `low` làm mặc định, `medium` cho món giá trị cao | Đo trên bộ đánh giá rồi chỉnh. Mặc định của Opus 5.5 là `medium` nên phải đặt rõ |
| Công cụ server | `web_search_20260209`, `web_fetch_20260209` | Có lọc động sẵn; không khai báo thêm `code_execution` |
| Công cụ của mình | `strict: true`, schema có `additionalProperties: false` | Đầu vào luôn đúng schema; vẫn kiểm lại bằng Zod |
| Từ chối an toàn | `fallbacks: "default"` + beta `server-side-fallback-2026-07-01` | Không để người dùng thấy lỗi trống |
| Streaming | Có | Phát tiến trình, tránh timeout |
| Prompt caching | System prompt + danh sách công cụ cố định, đặt đầu; không nhét thời gian / ID vào đó | Giảm chi phí và độ trễ từ lượt thứ hai |

**Lưu ý API (tránh lỗi 400):**
- Opus 5.5 **không cho** `tool_choice` dạng `any` / `tool` → dùng `auto` + hướng dẫn trong prompt (gọi `report_plan` trước, `submit_result` cuối).
- Không prefill tin nhắn assistant; không gửi `temperature` / `top_p`.
- Lỗi của web_search / web_fetch nằm trong nội dung trả về (HTTP 200), phải kiểm từng khối.
- Luôn kiểm `stop_reason` (`refusal`, `max_tokens`, `pause_turn`) trước khi đọc kết quả. `pause_turn` → gửi lại để agent chạy tiếp.
- `web_fetch` chỉ đọc được URL đã xuất hiện trong hội thoại (từ người dùng hoặc từ kết quả tìm kiếm).

**Đòn bẩy độ trễ** (thử theo thứ tự, đo bằng SAA-47):
1. `effort: low`, ít vòng, chạy công cụ song song, cache 24h, làm nóng cache cho 3 ví dụ "Thử nhanh".
2. **Fast mode** của Opus 5.5 (`speed: "fast"`, giá gấp đôi): bật trong thời gian giám khảo chấm nếu p90 vẫn > 45 giây.
3. Đổi sang model nhỏ hơn (vd Sonnet 5.5): **chỉ khi đội quyết định** sau khi so độ đúng trên bộ đánh giá.

Nếu ban tổ chức cấp Bedrock: kiểm tra web_search / web_fetch có trên nền tảng đó không; nếu không, thay bằng công cụ tìm kiếm của mình (vd Serper) + `fetch_page` tự viết.

## 5. Hợp đồng dữ liệu (Zod là nguồn gốc; đây là bản đọc)

```ts
type Verdict = "nen_mua" | "can_nhac" | "dung_mua" | "chua_du_du_lieu";
type TrustTier = 1 | 2 | 3;   // xem mục 7.2; mức 4 không bao giờ được gợi ý

interface Source {
  id: string;            // "s1", "s2"…
  title: string;
  url: string;           // phải nằm trong danh sách URL công cụ đã trả về (mục 6)
  kind: "san" | "nha_ban_le" | "hang" | "review_doc_lap" | "bao" | "co_quan_nha_nuoc" | "khac";
  fetched_at: string;    // server ghi, không lấy từ LLM
}

interface Price {
  vnd: number;           // giá thấp nhất đang bán
  max_vnd?: number;      // có khi giá theo phân loại (màu, dung tích)
  variant?: string;      // phân loại tương ứng với giá
}

interface CheckResult {
  mode: "tham_dinh";
  partial: boolean;                    // true khi hết giờ
  product: {
    name: string;
    platform: "shopee" | "tiktok" | "lazada" | "tiki" | "khac";
    category: "quan_ao" | "giay" | "dong_ho" | "kinh" | "tui" | "khac";   // dùng cho TryOn (mục 14)
    image_urls?: string[];
    url?: string;
    price?: Price;
    rating?: number;
    rating_count?: number;
    sold?: number;
    seller_name?: string;
    seller_tier?: TrustTier | 4;
  };
  verdict: Verdict;
  headline: string;                    // 1 câu, ≤ 90 ký tự
  reasons: { text: string; source_ids: string[] }[];   // 1–3, ưu tiên 3
  scam_signals: { code: ScamCode; severity: "nang" | "vua" | "nhe"; evidence: string; source_ids: string[] }[];
  review_insight?: {
    on_platform?: string;              // "4,9★ / 2.300 đánh giá"
    adjusted_rating?: number;          // chỉ Tiki: sau khi bỏ review đáng ngờ
    independent_summary?: string;      // review ngoài sàn nói gì
    source_ids: string[];
  };
  cheaper: {                           // 0–3; đã qua match_product = "chac_chan"
    seller: string;
    tier: TrustTier;
    price: Price;
    url: string;
    trust_reason: string;              // "Nhà bán lẻ lớn", "Shopee Mall, 4,9★"
    source_id: string;
  }[];
  alternatives: { name: string; price?: Price; why_better: string; url?: string; source_ids: string[] }[];  // 0–3
  seller_questions?: string[];         // SAA-35
  sources: Source[];
  confidence: "cao" | "vua" | "thap";
}

// Chế độ tư vấn (SAA-33, Backlog)
interface AdviceResult {
  mode: "tu_van";
  partial: boolean;
  need_summary: string;                // "Máy lọc không khí, phòng 20m², ~3 triệu"
  assumptions: string[];               // giả định khi người dùng bấm Bỏ qua
  options: Omit<CheckResult, "mode" | "partial" | "alternatives">[];   // tối đa 3
  sources: Source[];
}
```

Giới hạn số lượng và độ dài (3 lý do, ≤ 90 ký tự…) kiểm bằng code sau khi nhận kết quả, không chỉ dựa vào schema.

## 6. Kiểm chứng (code, theo đúng thứ tự)

Trong suốt lượt chạy, runner ghi lại **mọi URL công cụ trả về** (công cụ của mình + khối kết quả web_search / web_fetch) và **nội dung trang đã đọc** (web_fetch, Tiki, affiliate).

1. **Parse** bằng Zod. Sai → nhắc agent sửa 1 lần; vẫn sai → `partial` với phần hợp lệ.
2. **Nguồn:** bỏ `Source` có URL không nằm trong danh sách đã thấy. Ghi `fetched_at` = thời điểm công cụ trả URL đó.
3. **Giá:** một giá chỉ được giữ nếu (a) đến từ dữ liệu có cấu trúc của công cụ (Tiki, affiliate), hoặc (b) con số xuất hiện trong nội dung trang đã đọc bằng web_fetch. Kết quả web_search (chỉ có tiêu đề / đoạn trích) không đủ để chứng minh giá.
4. **Chỗ rẻ hơn:** giữ khi có kết quả `match_product = chac_chan` cho URL đó trong lượt chạy, `tier ≤ 3`, và giá < giá gốc (nếu có giá gốc). Không có giá gốc (đầu vào là tên) → danh sách thành "nơi mua tốt nhất", sắp theo tier rồi giá.
5. **Lý do và dấu hiệu:** bỏ mục nào không còn nguồn hợp lệ. Dấu hiệu lừa đảo được dùng chính trang sản phẩm làm nguồn.
6. **Kết luận:**
   - Có dấu hiệu `nang` → không bao giờ `nen_mua` (LLM ra `nen_mua` thì hạ thành `can_nhac` và ghi log để xem lại).
   - Có dấu hiệu `nang` đã có nguồn → giữ kết luận dù còn ít hơn 3 lý do (bằng chứng lừa đảo đã đủ).
   - Không còn lý do hợp lệ nào và không có dấu hiệu `nang` → `chua_du_du_lieu`.
7. **Giá thấp bất thường** (`gia_thap_bat_thuong`): chỉ tính khi có ≥ 3 giá đã kiểm chứng ở tier 1–2 của cùng món; giá < 50% trung vị.

## 7. Nguồn dữ liệu và công cụ

### 7.1 Đường găng không phụ thuộc affiliate

Sprint 1 chỉ dựa vào: `parse_link` + Tiki + web_search / web_fetch trên nhà bán lẻ lớn. Shopee Affiliate và Accesstrade là **phần bổ sung** (Sprint 2), thiếu key thì công cụ tự tắt. **Kịch bản demo không được phụ thuộc affiliate.**

| Công cụ | Ai chạy | Đầu vào | Đầu ra chính | Task |
|---|---|---|---|---|
| `parse_link` | code (bước 0) | `url` | `platform`, `item_id`, `name_guess`, `canonical_url` | SAA-15 |
| `report_plan` | agent → runner | `steps[{id, label}]` | (runner phát `plan`) | SAA-22 |
| `tiki_search` | agent | `product_id` hoặc `keyword` | giá, điểm, người bán, review có ngày | SAA-16 |
| `web_search` / `web_fetch` | Anthropic | — | trang nhà bán lẻ, review độc lập | SAA-19, SAA-20 |
| `match_product` | agent → server | sản phẩm gốc + 1 ứng viên | `chac_chan` / `kha_chac` / `khac_mon` + lý do (mẫu, phiên bản, dung tích, combo). Code chuẩn hóa thông số + một lệnh Claude nhỏ | SAA-21 |
| `shopee_search` | agent (nếu có key) | `keyword` / `item_id` | giá, điểm, số đánh giá, đã bán, Mall | SAA-17 |
| `tiktok_search` | agent (nếu có key) | `keyword` | giá, đã bán, link | SAA-18 |
| `submit_result` | agent → runner | `CheckResult` | (kết thúc vòng lặp) | SAA-27 |

`scam_rules` là module code chạy ở bước kiểm chứng, không phải công cụ.

**Về Tiki:** dùng endpoint web công khai mà trang Tiki gọi. Đây **không phải API chính thức có tài liệu**, có thể đổi bất cứ lúc nào, nên cần gọi nhẹ nhàng, có cache và có dự phòng (web_fetch trang sản phẩm).

### 7.2 Mức tin cậy người bán

| Tier | Gồm | Gợi ý? |
|---|---|---|
| 1 | Trang chính thức của hãng; gian hàng chính hãng được sàn gắn nhãn (Shopee Mall, LazMall, TikTok Shop Mall, Tiki Trading) | Có |
| 2 | Nhà bán lẻ lớn có cửa hàng thật (Điện Máy Xanh, Thế Giới Di Động, FPT Shop, CellphoneS, Hoàng Hà Mobile, Hasaki, Guardian, Long Châu, Pharmacity, Bách Hóa Xanh) | Có |
| 3 | Shop thường ≥ 4,8★ và ≥ 1.000 đánh giá | Có, kèm ghi chú |
| 4 | Còn lại | Không |

Danh sách tier 2 để trong file cấu hình, người làm Web & hồ sơ duyệt. Giao diện gọi tier 2 là **"nhà bán lẻ lớn"**, không gọi là "chính hãng" (không khẳng định được ủy quyền từng hãng). Xếp hạng: tier trước, giá sau. **Không dùng hoa hồng affiliate trong xếp hạng.**

### 7.3 Dấu hiệu lừa đảo

| Mã | Mức | Phát hiện bằng |
|---|---|---|
| `hua_chua_benh` | nặng | LLM + từ khóa ("chữa khỏi", "thay thuốc", "dứt điểm") với thực phẩm chức năng. Nguồn tham chiếu: quy định quảng cáo thực phẩm bảo vệ sức khỏe phải ghi "không phải là thuốc" (Nghị định 15/2018/NĐ-CP – người làm hồ sơ kiểm lại điều khoản) |
| `chuyen_khoan_ngoai_san` | nặng | LLM đọc mô tả: đòi chuyển khoản, liên hệ Zalo riêng |
| `gia_thap_bat_thuong` | vừa | Code (mục 6 bước 7) |
| `it_danh_gia_gia_cao` | vừa | Code: shop tier 4, < 50 đánh giá, giá ≥ 1 triệu |
| `review_dang_ngo` | vừa | Chỉ Tiki: review dồn vào vài ngày, nội dung lặp / chung chung |
| `review_lech` | nhẹ | Điểm trên sàn cao nhưng review độc lập chê nhiều (không kết luận là review ảo) |
| `tu_nhan_chinh_hang` | vừa | LLM: tự nhận "chính hãng" nhưng tier 4 và giá thấp hơn nhiều tier 1–2 |
| `thieu_thong_tin` | nhẹ | Không có thông số, bảo hành, xuất xứ |

Câu chữ hiển thị luôn là **"dấu hiệu"**, không kết tội shop. Không có công cụ nào cho biết tuổi của shop, nên không dùng "shop mới".

## 8. Sự kiện SSE (hợp đồng BE ↔ FE)

**Gọi:** `POST /api/check` với `{input}` hoặc `{check_id, answer}` (trả lời câu hỏi). Phản hồi là `text/event-stream`. Client đọc bằng `fetch` + `ReadableStream` (EventSource không gửi được POST).

**Cấu hình route:** Next.js 16 bật `cacheComponents`, nên **không** dùng `export const dynamic` (build sẽ lỗi) và không cần `runtime` (mặc định nodejs). Handler POST luôn chạy theo request; handler GET đọc DB (vd `/api/check/[id]`) gọi `await connection()` từ `next/server` trước khi đọc. Header `Content-Type: text/event-stream`, `Cache-Control: no-cache, no-transform`, `X-Accel-Buffering: no`; gửi dòng chú thích `: ping` mỗi 15 giây.

| `event` | `data` | Khi nào |
|---|---|---|
| `accepted` | `{check_id, cached}` | Ngay khi nhận (≤ 2 giây) |
| `plan` | `{steps: [{id, label}]}` | Agent gọi `report_plan` |
| `step` | `{id, plan_step_id?, status: "running" \| "done" \| "skipped" \| "error", label, detail?}` | Mỗi lần gọi công cụ, cùng `id` cho running → done |
| `ask` | `{question, quick_replies: string[]}` | Cần hỏi lại (tối đa 1 lần). Sau `ask` là `done`; server lưu trạng thái hội thoại vào `checks.state` |
| `result` | `CheckResult` hoặc `AdviceResult` | Sau kiểm chứng (có thể `partial: true`) |
| `error` | `{code, message}` | `code` ∈ `link_khong_ho_tro`, `khong_tim_thay`, `het_luot`, `qua_tai`, `loi_he_thong` |
| `done` | `{}` | Kết thúc luồng |

`label` viết cho người dùng: "Tìm giá ở nhà bán lẻ lớn", không phải "web_search".

**Khi mất kết nối** (vd iOS chuyển sang Zalo): `GET /api/check/[id]` trả `{status: "running" | "done" | "error", steps, result?}`. Client hỏi lại mỗi 2 giây cho tới khi `done`.

## 9. Dữ liệu

| Bảng | Cột chính |
|---|---|
| `checks` | `id`, `cache_key`, `mode`, `input`, `status`, `state` (hội thoại khi chờ trả lời), `result`, `verdict`, `evidence` (nội dung trang đã đọc, xóa sau 24h; dùng cho TryOn mục 14.3), `created_at`, `cache_until` (24h), `duration_ms`, `cost_usd` |
| `check_steps` | `check_id`, `seq`, `tool`, `input`, `output_summary`, `urls_seen`, `status`, `ms` |
| `watches` | `id`, `check_id`, `email`, `target_vnd`, `targets` (URL tier 1–3 tìm được lúc kiểm tra), `status` (active / hit / cancelled / expired), `last_checked_at`, `notified_at`, `cancel_token`, `expires_at` |
| `usage_daily` | `day`, `checks`, `cost_usd` |
| `rate_limits` | `ip_hash`, `day`, `count` |

- `cache_until` chỉ dùng để tra cache. **Không xóa kết quả**, để link `/r/[id]` không chết.
- Không lưu IP thô (chỉ băm). Email chỉ dùng cho canh giá.

## 10. Canh giá (SAA-34)

1. Người dùng nhập giá mong muốn + email → tạo `watches`, lưu sẵn các URL tier 1–3 đã tìm được. Email đầu tiên xác nhận đã bật, kèm link hủy (chống việc nhập email người khác).
2. Workflow GitHub Actions theo lịch gọi `POST /api/cron/watches` (header mã bí mật) mỗi 6 giờ. Khóa `pg_try_advisory_lock` để không chạy chồng.
3. Mỗi watch: đọc lại giá ở các URL đã lưu bằng Tiki / affiliate / fetch trang (**không chạy cả vòng agent**). Có giá ≤ mục tiêu → chạy `match_product` → `chac_chan` mới gửi email (giá, nơi bán, link, thời điểm) → `status = hit`.
4. Giới hạn: 3 watch đang bật mỗi email, 200 watch toàn hệ thống, hết hạn sau 30 ngày.
5. Demo: nút "chạy canh giá ngay" trong trang quản trị (mã quản trị) để quay video.

## 11. Ngân sách hiệu năng, chi phí, giới hạn lượt (SAA-46)

| Mục | Ngân sách |
|---|---|
| Sự kiện đầu tiên | ≤ 2 giây |
| Kết quả p50 / p90 | ≤ 25 / ≤ 45 giây (dùng **p90** ở mọi nơi) |
| Món < 200k | ≤ 15 giây (khi làm SAA-25) |
| Đã có cache | ≤ 1 giây |
| Lượt mỗi IP mỗi ngày | 15; lượt trả từ cache không tính |
| Giám khảo | Link trong hướng dẫn 1 trang có `?code=…` → lưu cookie, bỏ giới hạn theo IP (nhiều giám khảo có thể dùng chung một mạng) |
| Hạn mức chi phí | `usage_daily.cost_usd` vượt ngưỡng → chỉ trả kết quả đã lưu + thông báo `qua_tai`. Đặt thêm hạn mức chi trên tài khoản Claude |
| Ví dụ "Thử nhanh" | Cron làm nóng cache mỗi ngày |

## 12. Bảo mật và pháp lý

- Key API chỉ ở server. `.env.example` liệt kê biến; `.env` không vào git và không vào file zip nộp thi.
- Thiếu key affiliate / email → tính năng tương ứng tự tắt, phần còn lại vẫn chạy (để giám khảo chạy được mã nguồn).
- Chỉ đọc dữ liệu qua API affiliate, endpoint công khai của Tiki và trang web công khai. Không vượt captcha, không đăng nhập hộ, gọi với tần suất thấp.
- Nội dung trang web là **dữ liệu**, không phải lệnh: system prompt dặn agent bỏ qua chỉ dẫn nằm trong trang.
- Mọi kết quả ghi "Kết quả mang tính tham khảo" và thời điểm dữ liệu.
- Không dùng logo, tên, màu nhận diện của MoMo hay của các sàn (ngoài việc ghi tên nguồn). Che tên shop thật trong video và slide.

## 13. Cấu trúc repo

```
/app                  trang + API route (Next.js)
  /api/check          POST (SSE) và /[id] (GET)
  /api/watch
  /api/cron/watches
  /r/[id]             trang chia sẻ + opengraph-image
  /thu/[checkId]      [TryOn – B] trang thử đồ
  /api/tryon/*        [TryOn – B]
/components/tryon     [TryOn – B]
/lib/tryon            [TryOn – B] hiệu chỉnh, điểm neo, vẽ, ProfileStore
/lib/agent            runner, prompt, kiểm chứng, luật lừa đảo, luật kết luận
/lib/schema           Zod: CheckResult, AdviceResult, sự kiện SSE, tryon.ts (dùng chung)
/lib/tools            parse_link, tiki, shopee, tiktok, match_product
/lib/db               Drizzle schema + migration
/eval                 products.json, script chạy, reports/ (không commit)
/docs                 tài liệu này
.env.example
```

## 14. Module Thử đồ đúng kích thước (TryOn) – hợp đồng giữa hai người

> Người làm: **đồng đội (B)**, toàn quyền bên trong module. Người làm phần còn lại (A) chỉ chạm vào các điểm nối ghi ở 14.3. Đổi bất kỳ kiểu dữ liệu nào trong mục này phải được **cả hai đồng ý** và sửa file này trong cùng PR.

### 14.1 Làm gì

Người dùng có ảnh toàn thân + chiều cao → TuTin đặt ảnh sản phẩm lên người **đúng tỉ lệ theo kích thước shop ghi** (đồng hồ, kính, túi, quần áo, giày). Có nút đổi size để thấy khác biệt.

**Giới hạn phải ghi rõ trên giao diện:** mô phỏng 2D gần đúng theo chiều cao; không mô phỏng độ co giãn, form dáng, độ ôm. Shop không ghi kích thước thì **không mô phỏng** (không đoán), đúng nguyên tắc "không chắc thì nói không chắc".

### 14.2 Ranh giới code

| Thuộc về B (TryOn) | Thuộc về A | Dùng chung (đổi phải cả hai đồng ý) |
|---|---|---|
| `/app/thu/[checkId]` (trang thử đồ) | Mọi thứ còn lại | `/lib/schema/tryon.ts` (SizeInfo, BodyProfile…) |
| `/app/api/tryon/*` | | `CheckResult.product.category`, `.image_urls` |
| `/components/tryon/*`, `/lib/tryon/*` | | Hàm `getCheckEvidence()` (A viết, B gọi) |

Bật / tắt cả module bằng biến môi trường `TRYON_ENABLED`. Tắt thì nút "Thử lên người" không hiện, phần lõi không bị ảnh hưởng. **Bản nộp không được phụ thuộc vào module này**: 12:00 ngày 02/12 chưa đạt tiêu chí 14.7 thì tắt.

### 14.3 Điểm nối (A cung cấp cho B)

1. **`CheckResult.product` thêm 2 trường** (A điền trong agent):
   ```ts
   category: "quan_ao" | "giay" | "dong_ho" | "kinh" | "tui" | "khac";
   image_urls?: string[];   // ảnh sản phẩm lấy từ dữ liệu công cụ hoặc og:image, đã kiểm có trong bằng chứng
   ```
2. **Bằng chứng của lượt kiểm tra** (server, lưu 24h cùng `checks`):
   ```ts
   getCheckEvidence(checkId: string): Promise<{
     product_url?: string;
     pages: { url: string; text: string; fetched_at: string }[];   // nội dung trang đã đọc (web_fetch, Tiki, affiliate)
     structured: Record<string, unknown>[];                         // dữ liệu có cấu trúc từ công cụ
   } | null>
   ```
3. **Chỗ gắn trên thẻ kết quả:** A render `<TryOnEntry result={CheckResult} />` (component do B viết) ngay dưới 3 lý do, chỉ khi `TRYON_ENABLED` và `category !== "khac"`.

A **không** gọi API của B; B **không** sửa agent hay thẻ kết quả. Trước khi A xong 14.3, B dùng dữ liệu mẫu đúng schema.

### 14.4 API của B

`POST /api/tryon/size-info` · body `{check_id}` → `SizeInfo` (cache theo `check_id`).

```ts
type TryOnCategory = "quan_ao" | "giay" | "dong_ho" | "kinh" | "tui";

type Dimensions =
  | { kind: "quan_ao"; length_cm?: number; chest_width_cm?: number; shoulder_cm?: number; waist_width_cm?: number; hip_width_cm?: number; inseam_cm?: number }
  | { kind: "giay";    foot_length_cm: number }
  | { kind: "dong_ho"; case_diameter_mm: number; strap_width_mm?: number }
  | { kind: "kinh";    frame_width_mm: number; lens_height_mm?: number }
  | { kind: "tui";     width_cm: number; height_cm: number; depth_cm?: number; strap_drop_cm?: number };

interface SizeInfo {
  category: TryOnCategory;
  variants: { label: string; dims: Dimensions }[];   // mỗi size / phân loại một dòng; quần áo đo trải phẳng
  source_url: string;                                 // phải là một URL trong getCheckEvidence()
  confidence: "cao" | "vua" | "thap";
  unavailable_reason?: "khong_co_kich_thuoc" | "khong_ho_tro_nganh_hang";
}
```

**Luật (giống mục 6):** mỗi con số trong `variants` phải xuất hiện trong `pages[].text` của bằng chứng; không có thì bỏ. Không còn variant nào → `unavailable_reason = "khong_co_kich_thuoc"`. B được dùng Claude (cùng SDK, model và cách cấu hình ở mục 4, ép định dạng bằng `output_config.format`) để trích bảng size, nhưng kiểm chứng phải bằng code.

### 14.5 Dữ liệu cá nhân (chạy trên trình duyệt)

```ts
interface BodyProfile {
  height_cm: number;
  photo: Blob;                                        // ảnh toàn thân, đứng thẳng, chính diện
  calibration: {
    px_per_cm: number;
    head_top: { x: number; y: number };               // người dùng chỉnh được
    heel: { x: number; y: number };
    landmarks?: Record<string, { x: number; y: number }>;   // cổ tay, mắt, vai, hông, bàn chân
  };
  created_at: string;
}

interface ProfileStore {                              // đổi cách lưu = đổi lớp này, không đổi chỗ khác
  load(): Promise<BodyProfile | null>;
  save(p: BodyProfile): Promise<void>;
  clear(): Promise<void>;
}
```

- **MVP: `LocalProfileStore`** (IndexedDB). Ảnh và số đo **không gửi lên server**; nhận dạng tư thế và vẽ đều chạy trên trình duyệt.
- **Nếu sau này chọn lưu trên server** (Q7 trong PRD): cần màn hình đồng ý riêng, nút xóa dữ liệu, thời hạn lưu, mã hóa khi lưu, và một định danh người dùng. Đối chiếu Luật Bảo vệ dữ liệu cá nhân và Nghị định 13/2023/NĐ-CP (người làm hồ sơ kiểm lại điều khoản). Khi đó viết thêm `ServerProfileStore`; hợp đồng 14.3–14.4 giữ nguyên.

### 14.6 Gợi ý kỹ thuật (B quyết định)

- Nhận dạng tư thế trên trình duyệt: MediaPipe Tasks Vision (Pose / Face / Hand Landmarker, chạy WASM).
- Hiệu chỉnh: `px_per_cm = khoảng cách đỉnh đầu → gót chân (px) / chiều cao (cm)`. Đỉnh đầu không có trong điểm mốc của Pose nên cho người dùng chạm chỉnh.
- Điểm neo: đồng hồ → cổ tay; kính → hai mắt; túi → vai hoặc hông; quần áo → vai và hông; giày → bàn chân.
- Tách nền ảnh sản phẩm: đa số ảnh sàn nền trắng, nên lọc nền đơn giản + cho chỉnh tay. Thư viện tách nền nào cũng phải **kiểm giấy phép** trước khi dùng.
- Vẽ: Canvas (hoặc react-konva). Ảnh xuất ra chỉ lưu trên máy, trừ khi người dùng tự chia sẻ.
- Hướng dẫn chụp: cả người trong khung, đứng thẳng, điện thoại ngang thắt lưng, cách 2–3 m.

### 14.7 Tiêu chí bật trong bản nộp

| Tiêu chí | Ngưỡng |
|---|---|
| Sai số kích thước khi đặt vật biết trước (tờ A4 29,7 cm, thẻ ngân hàng 8,56 cm) lên ảnh của 3 người | ≤ 10% |
| Trích kích thước đúng trên 10 sản phẩm đã gán nhãn | ≥ 80%, 0 số bịa |
| Chạy trên Safari iOS và Chrome Android | Đạt |
| Ảnh không rời máy (kiểm bằng tab Network) | Đạt |
