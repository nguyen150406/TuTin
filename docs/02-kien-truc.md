# 02 · Kiến trúc kỹ thuật – TuTin

> Phiên bản 1.3 · 28/11/2026 (LLM không gắn nhà cung cấp, công cụ tìm kiếm tự làm: D29, D30) · Người giữ: người làm Agent (AI + BE)
> Phạm vi tính năng lấy từ [01-PRD-MVP-scope.md](01-PRD-MVP-scope.md). File này chỉ nói **làm thế nào**. Đổi hợp đồng (mục 5, 8) thì sửa file này trong cùng PR với code.

## 1. Tổng quan

```
Trình duyệt (điện thoại)
   │  POST /api/check  →  luồng text/event-stream (đọc bằng fetch + ReadableStream)
   │  GET  /api/check/[id]  →  trạng thái + kết quả (khi mất kết nối)
   ▼
Next.js (TypeScript), một web service trên Render (gói free, D28)
   ├─ Gom bằng chứng (code): parse_link → cache → sản phẩm gốc → tìm + đọc nhà bán lẻ lớn → so khớp
   ├─ Agent runner ──► lớp LLM chung (/lib/llm) ──► Groq (mặc định) hoặc Claude
   │                     └─ mọi công cụ đều chạy trên server của mình: search_web,
   │                        read_page, tiki_search, shopee_search*, tiktok_search*,
   │                        match_product, submit_result
   │                        search_web gọi API tìm kiếm (Tavily, dự phòng Exa)
   ├─ Kiểm chứng (code): danh sách URL đã thấy, giá, so khớp, luật lừa đảo, luật kết luận
   ├─ /r/[id]           trang kết quả chia sẻ + ảnh xem trước (next/og)
   ├─ /thu/[checkId]    thử đồ đúng kích thước (module TryOn, mục 14; bật bằng TRYON_ENABLED)
   ├─ /api/watch        đặt / hủy canh giá
   └─ /api/cron/watches gọi bởi workflow GitHub Actions theo lịch, mỗi 6 giờ (có mã bí mật)
Postgres (Render): checks · usage_daily · rate_limits (· watches khi làm SAA-34)
* chỉ bật khi có key affiliate
```

**Một dịch vụ, một database.** Đội 2 người, 8 ngày: không tách microservice, không có dịch vụ Python riêng.

## 2. Tech stack

| Lớp | Chọn | Vì sao | Không chọn |
|---|---|---|---|
| Runtime | Node.js bản LTS hiện hành, pnpm | Ổn định, cài nhanh | — |
| Web + API | Next.js (App Router) + TypeScript + Tailwind + shadcn/ui | Một codebase cho trang và API; shadcn cho sẵn component đẹp, dễ sửa | Tách FE/BE riêng (thêm việc deploy) |
| LLM | **Lớp LLM chung tự viết** (`/lib/llm`, D29), hai bộ chuyển: **Groq** (API kiểu OpenAI, gọi bằng SDK `openai` với `baseURL` của Groq; mặc định khi phát triển) và **Claude** (`@anthropic-ai/sdk`). Model chốt ngày 01/12 bằng bộ đánh giá | Chưa chắc dùng được API trả phí; Groq free đủ để phát triển; đổi nhà cung cấp chỉ bằng biến môi trường | LangChain, Vercel AI SDK (thêm lớp trung gian lớn hơn nhu cầu); dùng công cụ có sẵn của từng nhà cung cấp (khóa vào một bên) |
| Tìm kiếm web | `search_web` tự viết trên **Tavily** (1.000 lượt/tháng miễn phí); dự phòng Exa | Model nào cũng dùng được; lọc theo tên miền tier 1–2 | `web_search` của Anthropic, `browser_search` của Groq (chỉ chạy với một nhà cung cấp) |
| Schema | Zod: một schema dùng cho công cụ, kiểm chứng và giao diện | Một nguồn sự thật cho hợp đồng AI ↔ FE | Viết type tay ở nhiều nơi |
| DB | Postgres + Drizzle ORM | Nhẹ, type-safe, migration bằng SQL | Prisma (nặng hơn); Redis (Postgres đủ cho cache + rate limit) |
| Hosting | **Render gói free** (D28): web service + Postgres, cấu hình trong `render.yaml`; cron chạy bằng GitHub Actions | Miễn phí đến hết cuộc thi; là server Node thật nên giữ được kết nối SSE 45 giây; ngủ sau 15 phút thì chống bằng uptime monitor (08 mục 4) | Railway (tài khoản đã hết dùng thử, phải trả gói Hobby); Vercel (giới hạn thời gian chạy hàm và cron tùy gói, rủi ro với SSE dài) |
| Email | Resend + tên miền đã xác minh | API đơn giản; cần tên miền riêng mới gửi được cho người ngoài | SMTP Gmail (dễ vào spam) |
| Ảnh xem trước | `next/og` + Be Vietnam Pro đóng gói trong `assets/fonts` | Không có font thì dấu tiếng Việt bị lỗi. `htmlLimitedBots: /.*/` trong `next.config.ts` để thẻ og luôn nằm trong `<head>` (trình xem trước link của Zalo không có trong danh sách bot mặc định của Next) | — |
| Test | Vitest cho code (parse_link, kiểm chứng, luật); script đánh giá chạy bằng `tsx` | Nhanh, cùng ngôn ngữ | — |
| Theo dõi | Uptime monitor miễn phí (vd UptimeRobot) + bảng `check_steps` | Đủ cho cuộc thi | Sentry, Datadog (chưa cần) |

**Đã tối ưu chưa?** Với đội 2 người và 8 ngày, đây là bộ ít thành phần nhất mà vẫn đủ: một ngôn ngữ, một dịch vụ, một database, một nơi deploy. Điểm nghẽn thật không nằm ở framework mà ở **độ trễ của agent** và **nguồn dữ liệu**. Hai việc đó xử lý ở mục 3, 4 và 7.

## 3. Vòng lặp agent

```
Hiểu nhu cầu → Lập kế hoạch → Gọi công cụ → Tự kiểm chứng → Kết luận → Hành động
```

**Bước 0 – Tiền xử lý và gom bằng chứng (code, không gọi LLM):** (`lib/agent/runner.ts`)
1. Đầu vào là link → `parse_link`: mở link rút gọn, xác định sàn, mã sản phẩm, đoán tên từ URL hoặc thẻ `og:title` của trang.
2. Tra cache 24h theo khóa `sàn:mã` (+ tên người dùng gõ). Có cache → trả `result` ngay, không gọi model (mục 9).
3. Link TikTok / Shopee không lấy được tên → sự kiện `ask` xin người dùng gõ tên sản phẩm (không đoán).
   Không có link mà chữ giống tên món (≥ 2 từ, hoặc có cả chữ và số; 4–200 ký tự – `nameOnlyLink`) → **tìm theo tên**: không có trang gốc (không nguồn `san`, không giá gốc), khóa cache `ten:<tên chuẩn hóa>`, luật dấu hiệu lừa đảo không soi chữ người dùng tự gõ. Tên mơ hồ / không tìm được nguồn → model kết luận `chua_du_du_lieu`. Chữ quá ngắn → lỗi `link_khong_ho_tro` (giao diện xin link hoặc tên đầy đủ hơn).
4. Phát `plan` cố định (4 bước: đọc sản phẩm → tìm giá ở nhà bán lẻ lớn → phân tích → kiểm tra lại). Sự kiện đầu tiên không phải chờ model.
5. Sản phẩm gốc: link Tiki → `tiki_product`; link Lazada / trang khác → `read_page`. Shopee / TikTok không đọc trang.
6. `search_web` theo tên đã bỏ chữ quảng cáo ("Hàng chính hãng", "[Freeship]"…); không ra nhà bán lẻ nào thì tìm lại bằng 4 chữ cuối (thường là hãng + mẫu). Đọc song song tối đa 3 trang tier 1–2 (mỗi nơi một trang, bỏ trang kết quả tìm kiếm). Mỗi trang được **so khớp bằng code** (`match.ts`) và **tính sẵn chênh lệch giá** so với giá gốc.

**Bước 1 – Model kết luận:** tin nhắn đầu chứa toàn bộ bằng chứng đã gom (JSON gọn, không kèm chữ trang). Đủ thì model gọi `submit_result` ngay ở vòng đầu; thiếu thì gọi thêm công cụ (tối đa 2–3 lần). `read_page` do model gọi cũng tự so khớp + tính chênh lệch, nên thường không cần `match_product`.

> **Vì sao gom bằng code trước** (đổi so với bản đầu "agent tự lập kế hoạch bằng `report_plan`"): đo với Groq gpt-oss-120b, mỗi vòng model tốn khoảng 3.000 token đầu vào (system + schema công cụ). Để model tự tìm thì cần 5–6 vòng ≈ 20.000 token, vượt giới hạn 8.000 token/phút của gói free và chậm hơn. Gom trước bằng code: thường **1 vòng, khoảng 3.500 token, 8–15 giây**. Phần cần "đầu óc" (đánh giá dấu hiệu, viết lý do, chọn kết luận) vẫn do model.

**Bước 2 – Gọi thêm công cụ (khi cần):** nhiều công cụ trong một lượt chạy song song. Mỗi lần gọi runner phát `step` có `plan_step_id`. Đầu vào luôn kiểm bằng Zod; sai thì trả lỗi để model sửa. Groq từ chối lời gọi sai schema ngay ở server (HTTP 400 `tool_use_failed`) → runner báo lại cho model sửa, tối đa 2 lần.

**Bước 3 – Kết luận:** model gọi `submit_result` (schema `CheckResult`, các mảng có thể rỗng được bỏ trống). Model không nộp → nhắc 1 lần; vẫn không → kết quả dở từ dữ liệu sản phẩm gốc.

**Bước 4 – Kiểm chứng (code):** chạy theo thứ tự ở mục 6. Kết quả sau kiểm chứng mới gửi `result`.

**Giới hạn cứng (code, không giao cho LLM):**

| Giới hạn | Giá trị |
|---|---|
| Số vòng gọi model | tối đa 3, rồi ép `submit_result` (+ 1 vòng viết lại nếu kiểm chứng bỏ chi tiết) (món < 200k: ít hơn, khi làm SAA-25) |
| `max_tokens` mỗi lần gọi | Groq 1.536 (giữ câu trả lời gọn); Claude 8.000 (thinking tính vào `max_tokens`) |
| Thời gian tìm kiếm | đến giây 28 thì runner chèn tin nhắn hệ thống "hết giờ, gọi submit_result với dữ liệu đang có" |
| Hạn chót | giây 42 chưa có `submit_result` → trả `result` với `partial: true` từ dữ liệu đã kiểm chứng |
| Timeout mỗi công cụ của mình | 8 giây; lỗi → `tool_result` có `is_error`, agent tự chọn đường khác |
| Số lần `search_web` / `read_page` | 4 / 6 mỗi lượt kiểm, tính cả bước 0 (runner đếm, vượt thì trả lỗi cho agent) |
| Gặp giới hạn tốc độ của nhà cung cấp (HTTP 429) | Thử ngay model dự phòng (`LLM_FALLBACK_MODEL`); vẫn 429 → chờ theo `retry-after` nếu còn ≥ 12 giây trước hạn chót; không kịp → `partial` (đã có dữ liệu) hoặc `qua_tai` |
| Ngắt kết nối | Lượt chạy vẫn tiếp tục và lưu kết quả; client lấy lại bằng `GET /api/check/[id]` |

**Vì sao tự viết vòng lặp** (không dùng agent dựng sẵn của nhà cung cấp): cần kiểm soát chặt độ trễ, phát từng bước qua SSE, key affiliate nằm trên server của mình, và đổi được nhà cung cấp LLM. Xem [06-quyet-dinh.md](06-quyet-dinh.md) D6, D29.

## 4. Cấu hình LLM (D29)

**Lớp LLM chung** (`/lib/llm`): một hàm `chat({system, messages, tools, toolChoice, effort, signal})` trả luồng sự kiện chung (chữ, lời gọi công cụ, `usage`, lý do dừng). Runner, công cụ và kiểm chứng chỉ biết hàm này. Hội thoại lưu ở `checks.state` theo định dạng chung, không theo định dạng của nhà cung cấp.

| Biến | Giá trị | Ghi chú |
|---|---|---|
| `LLM_PROVIDER` | `groq` (mặc định) \| `anthropic` | Đổi nhà cung cấp không sửa code |
| `LLM_MODEL` | để trống = mặc định của nhà cung cấp: Groq `openai/gpt-oss-120b`, Claude `claude-opus-5-5` | Model cuối chốt 01/12 bằng bộ đánh giá (SAA-14, SAA-47). Groq của đội hiện có: `openai/gpt-oss-120b`, `openai/gpt-oss-20b`, `qwen/qwen3.8-27b` |
| `LLM_EFFORT` | `low` (mặc định) \| `medium` \| `high` | Groq gpt-oss: `reasoning_effort`; Claude: `output_config.effort` |
| `LLM_FALLBACK_MODEL` | để trống = Groq `openai/gpt-oss-20b,qwen/qwen3.8-27b`, Claude: không có; `none` = tắt; nhiều model cách nhau bằng dấu phẩy | Model chính báo 429 thì gọi lần lượt các model này (gói free Groq tính giới hạn token/phút riêng cho từng model) |
| `GROQ_API_KEY` / `ANTHROPIC_API_KEY` | key của nhà cung cấp đang dùng | Chỉ ở server |

**Bộ chuyển Groq** (API kiểu OpenAI Chat Completions, SDK `openai`, `baseURL = https://api.groq.com/openai/v1`):
- Công cụ khai báo dạng `function`; `tool_choice` ép được tên công cụ → lúc hết giờ / hết vòng ép `submit_result`.
- gpt-oss trên Groq không gọi công cụ song song; structured output chỉ "cố gắng" → luôn kiểm bằng Zod, sai thì nhắc sửa 1 lần.
- Gói free giới hạn theo **token mỗi phút** (gpt-oss-120b khoảng 8.000 token/phút, 200.000 token/ngày, theo bản chép tháng 10/2026; xem con số thật ở Groq Console → Limits). Đo thật (29/11, sau khi gom bằng chứng bằng code): một lượt kiểm khoảng 3.500 token khi model nộp ngay, tới 10.000 token khi model gọi thêm công cụ → gói free chạy được **khoảng 1–2 lượt mỗi phút** (thêm model dự phòng gpt-oss-20b thì gấp đôi): **đủ để phát triển**, không đủ cho nhiều giám khảo dùng cùng lúc. Bản nộp cần gói trả theo dùng của Groq hoặc Claude (quyết 01/12).

**Bộ chuyển Claude** (`@anthropic-ai/sdk`, Messages API, streaming):
- `thinking: {type: "adaptive"}`, `output_config.effort` lấy từ `LLM_EFFORT`.
- Opus 5.5 **không cho** `tool_choice` dạng `any` / `tool` → dùng `auto` + hướng dẫn trong prompt.
- Không prefill tin nhắn assistant; không gửi `temperature` / `top_p`. Kiểm `stop_reason` (`refusal`, `max_tokens`, `pause_turn`) trước khi đọc kết quả.
- Chỉ dùng công cụ của mình (không bật `web_search` / `web_fetch` của Anthropic) để hai bộ chuyển cho cùng một hành vi.

**Chung cho mọi nhà cung cấp:**
- Prompt caching: system prompt + danh sách công cụ cố định, đặt đầu; không nhét thời gian / ID vào đó.
- **Giữ ngữ cảnh nhỏ:** công cụ trả JSON gọn (giá, điểm, URL), `read_page` cắt chữ trang còn khoảng 3.000 ký tự. Vừa nhanh hơn vừa đỡ đụng giới hạn token mỗi phút.
- Ghi `usage` (token vào / ra) của mọi lần gọi vào `check_steps`; `cost_usd` tính theo bảng giá model trong cấu hình (gói free = 0 nhưng vẫn đếm token).

**Đòn bẩy độ trễ** (thử theo thứ tự, đo bằng SAA-47):
1. `LLM_EFFORT=low`, ít vòng, ngữ cảnh nhỏ, cache 24h, làm nóng cache cho 3 ví dụ "Thử nhanh".
2. Gói trả theo dùng của Groq (giới hạn token cao hơn nhiều) hoặc Claude.
3. Đổi model: **chỉ khi đội quyết định** sau khi so độ đúng trên bộ đánh giá.

## 5. Hợp đồng dữ liệu (Zod là nguồn gốc; đây là bản đọc)

Code: `lib/schema/check.ts` (kết quả), `lib/schema/events.ts` (sự kiện SSE + hàm mã hóa / tách), `lib/schema/fixtures.ts` (dữ liệu mẫu cho giao diện).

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
    on_platform?: string;              // "4,9★ / 2.300 đánh giá" – code viết từ sổ bằng chứng
    adjusted_rating?: number;          // F1: điểm sau khi bỏ đánh giá agent gắn nhãn đáng ngờ (code tính, ≥ 5 đánh giá)
    independent_summary?: string;      // review ngoài sàn nói gì (agent tóm tắt, có nguồn)
    checked?: string;                  // "Đọc 20 đánh giá trên Tiki · 4 đáng ngờ · bỏ ra thì 20 đánh giá này từ 4,6★ còn 4,2★" – code viết
    read?: number; suspicious?: number; avg_all?: number;
    flagged?: { quote: string; why: string }[];   // ≤ 3 ví dụ: quote do code chép từ đánh giá, why là lý do của agent
    source_ids: string[];
  };
  insight?: {                          // 01/12: phân tích món – mỗi ý có nguồn (thông số / mô tả / đánh giá Tiki, review độc lập)
    pros: { text: string; source_ids: string[] }[];   // 0–3 điểm mạnh
    cons: { text: string; source_ids: string[] }[];   // 0–3 điểm cần lưu ý
    best_for?: string;                 // hợp với ai, ≤ 140 ký tự
  };
  cheaper: {                           // 0–3; đã qua match_product = "chac_chan". Gõ tên (không có giá gốc): "nơi mua uy tín" do agent chọn
    seller: string;
    tier: TrustTier;
    price: Price;
    url: string;
    trust_reason: string;              // "Nhà bán lẻ lớn", "Shopee Mall, 4,9★" – nhãn Mall không có bằng chứng thì code đổi theo mức tin cậy
    source_id: string;
  }[];
  alternatives: { name: string; price?: Price; why_better: string; url?: string; source_ids: string[] }[];  // 0–3
  seller_questions?: string[];         // ≤ 3 câu nên hỏi shop, agent viết theo đúng món (03/12); không chứa giá / link; không có khi Đừng mua
  shop?: {                             // F7: loại người bán của món gốc (agent xếp, lib/agent/verify.ts hạ loại khi thiếu bằng chứng)
    type: "mall_chinh_hang" | "nha_ban_le_lon" | "shop_thuong" | "khong_ro";
    reason: string;
    source_ids: string[];
  };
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

**Chế độ bảo vệ (multi-agent, 01/12):** `AnyResult` thêm `CaseResult` (`mode: "bao_ve"`) cho kiểm thanh toán / lừa đảo, hỗ trợ sau mua và người thân. `POST /api/check` nhận thêm `qr?` (payload QR giải mã trên trình duyệt, ≤ 3) và `hints?`; `input` tối đa 4.000 ký tự. Chi tiết: [10-multi-agent.md](10-multi-agent.md).

## 6. Kiểm chứng (code, theo đúng thứ tự)

Trong suốt lượt chạy, runner ghi lại **mọi URL công cụ trả về** (`search_web`, `read_page`, Tiki, affiliate) và **nội dung trang đã đọc** (`read_page`, Tiki, affiliate).

1. **Parse** bằng Zod. Sai → nhắc agent sửa 1 lần; vẫn sai → `partial` với phần hợp lệ.
2. **Nguồn:** bỏ `Source` có URL không nằm trong danh sách đã thấy. Ghi `fetched_at` = thời điểm công cụ trả URL đó.
3. **Giá:** một giá chỉ được giữ nếu (a) đến từ dữ liệu có cấu trúc của công cụ (Tiki, `ld+json` mà `read_page` đọc được, affiliate), hoặc (b) con số xuất hiện trong chữ trang mà `read_page` trả về. Kết quả `search_web` (chỉ có tiêu đề / đoạn trích) không đủ để chứng minh giá.
4. **Chỗ rẻ hơn:** giữ khi có kết quả `match_product = chac_chan` cho URL đó trong lượt chạy, `tier ≤ 3`, và giá < giá gốc (nếu có giá gốc). Không có giá gốc (đầu vào là tên) → danh sách thành "nơi mua tốt nhất", sắp theo tier rồi giá.
5. **Lý do và dấu hiệu:** bỏ mục nào không còn nguồn hợp lệ. Dấu hiệu lừa đảo được dùng chính trang sản phẩm làm nguồn.
6. **Kết luận:**
   - Có dấu hiệu `nang` → không bao giờ `nen_mua` (LLM ra `nen_mua` thì hạ thành `can_nhac` và ghi log để xem lại).
   - Có dấu hiệu `nang` đã có nguồn → giữ kết luận dù còn ít hơn 3 lý do (bằng chứng lừa đảo đã đủ).
   - Không còn lý do hợp lệ nào và không có dấu hiệu `nang` → `chua_du_du_lieu`.
7. **Giá thấp bất thường** (`gia_thap_bat_thuong`): chỉ tính khi có ≥ 3 giá đã kiểm chứng ở tier 1–2 của cùng món; giá < 50% trung vị.

## 7. Nguồn dữ liệu và công cụ

### 7.1 Đường găng không phụ thuộc affiliate

Sprint 1 chỉ dựa vào: `parse_link` + Tiki + `search_web` / `read_page` trên nhà bán lẻ lớn (kết quả spike: [09-spike-nguon-du-lieu.md](09-spike-nguon-du-lieu.md)). Shopee Affiliate và Accesstrade là **phần bổ sung** (Sprint 2), thiếu key thì công cụ tự tắt. **Kịch bản demo không được phụ thuộc affiliate.**

| Công cụ | Ai chạy | Đầu vào | Đầu ra chính | Task |
|---|---|---|---|---|
| `parse_link` | code (bước 0) | `url` | `platform`, `item_id`, `name_guess`, `canonical_url` | SAA-15 |
| `tiki_search` | agent | `product_id` hoặc `keyword` | giá, điểm, người bán, review có ngày | SAA-16 |
| `search_web` | agent → server (Tavily) | `query` (chỉ tên sản phẩm, không thêm chữ "giá"), `domains?` (mặc định: danh sách tier 1–2), `max_results ≤ 5` | `[{title, url, snippet}]`, `country: vietnam`. Không có kết quả → tìm lại không lọc, lọc tên miền trong code, bỏ `tavily.com`, mạng xã hội, video (spike 09 mục 2.1) | SAA-19, SAA-20 |
| `read_page` | code (bước 0) + agent → server | `url` (phải đã xuất hiện trong lượt chạy) | Có `ld+json` `Product` → `{name, price, rating, review_count, brand}`; không có → chữ trang đã làm sạch + các con số giống giá. Kèm `match` (so khớp bằng code với sản phẩm gốc) và `vs_original` (chênh lệch giá tính sẵn) | SAA-19 |
| `match_product` | agent → server | sản phẩm gốc + 1 ứng viên | `chac_chan` / `kha_chac` / `khac_mon` + lý do (mẫu, phiên bản, dung tích, combo). Code chuẩn hóa thông số; lệnh LLM nhỏ cho ca khó để sau (SAA-21) | SAA-21 |
| `shopee_search` | agent (nếu có key) | `keyword` / `item_id` | giá, điểm, số đánh giá, đã bán, Mall | SAA-17 |
| `tiktok_search` | agent (nếu có key) | `keyword` | giá, đã bán, link | SAA-18 |
| `submit_result` | agent → runner | `CheckResult` | (kết thúc vòng lặp) | SAA-27 |

`scam_rules` (`lib/agent/scam-rules.ts`, SAA-30) là module code, không phải công cụ: chạy sau khi gom bằng chứng (trước vòng model), kết quả đưa vào tin nhắn đầu (`system_scam_signals`) và verify luôn gắn lại vào `scam_signals` (nguồn = trang sản phẩm gốc), model không bỏ được.

**Về `read_page`:** chặn SSRF (chỉ `https`, chỉ tên miền công khai, không IP nội bộ, theo tối đa 3 lần chuyển hướng), timeout 8 giây, tối đa 2 MB, User-Agent ghi rõ, không vượt captcha / Cloudflare: trang bị chặn trả lỗi để agent chọn nguồn khác. Shopee và TikTok không đọc trang (spike: trang trống hoặc bị chặn).

**Về Tiki:** dùng endpoint web công khai mà trang Tiki gọi. Đây **không phải API chính thức có tài liệu**, có thể đổi bất cứ lúc nào, nên cần gọi nhẹ nhàng, có cache và có dự phòng (`read_page` trang sản phẩm).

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
| `hua_chua_benh` | nặng | Luật trên tên + mô tả người bán (Tiki: mô tả từ API; Lazada / trang khác: chữ trang): "chữa khỏi / dứt điểm / tận gốc", "khỏi hẳn / 100%", "chữa / đẩy lùi / đánh bay + tên bệnh nặng", "thay thế thuốc", "cam kết khỏi"; có cả mẫu không dấu cho tên lấy từ đường dẫn Shopee. Bỏ qua câu phủ định ("không có tác dụng thay thế thuốc chữa bệnh" là câu bắt buộc trên nhãn) và "(hỗ trợ) điều trị bệnh X" (cách viết phổ biến trên hàng thật: soi 48 món nhóm sức khỏe trên Tiki, `scripts/live/scam-rules.live.ts`). + LLM. Nguồn tham chiếu: quy định quảng cáo thực phẩm bảo vệ sức khỏe phải ghi "không phải là thuốc" (Nghị định 15/2018/NĐ-CP – người làm hồ sơ kiểm lại điều khoản) |
| `chuyen_khoan_ngoai_san` | nặng | Luật: "chuyển khoản trước", "đặt hàng / thanh toán qua Zalo / Facebook", "mua ngoài sàn", "inbox Zalo để được giá", số Zalo trong mô tả (bỏ câu phủ định) + LLM |
| `gia_thap_bat_thuong` | vừa | Code (mục 6 bước 7) |
| `it_danh_gia_gia_cao` | nhẹ (model nâng lên vừa nếu kèm dấu hiệu khác) | Luật: shop tier 4, < 50 đánh giá, giá ≥ 1 triệu. Hạ từ "vừa" vì trên Tiki nhiều cửa hàng hãng / y tế thật cũng chưa có đánh giá |
| `review_dang_ngo` | vừa | Luật (Tiki): ≥ 3 review giống hệt nhau. LLM: review dồn vào vài ngày, chung chung |
| `review_lech` | nhẹ | Điểm trên sàn cao nhưng review độc lập chê nhiều (không kết luận là review ảo) |
| `tu_nhan_chinh_hang` | vừa | Luật: tự nhận "chính hãng", tier 4, giá < 60% trung vị ≥ 2 giá tier 1–2 cùng món. + LLM |
| `thieu_thong_tin` | nhẹ | Không có thông số, bảo hành, xuất xứ |

Câu chữ hiển thị luôn là **"dấu hiệu"**, không kết tội shop. Không có công cụ nào cho biết tuổi của shop, nên không dùng "shop mới".

## 8. Sự kiện SSE (hợp đồng BE ↔ FE)

**Gọi:** `POST /api/check` với `{input}` hoặc `{check_id, answer}` (trả lời câu hỏi). Phản hồi là `text/event-stream`. Client đọc bằng `fetch` + `ReadableStream` (EventSource không gửi được POST).

**Cấu hình route:** Next.js 16 bật `cacheComponents`, nên **không** dùng `export const dynamic` (build sẽ lỗi) và không cần `runtime` (mặc định nodejs). Handler POST luôn chạy theo request; handler GET đọc DB (vd `/api/check/[id]`) gọi `await connection()` từ `next/server` trước khi đọc. Header `Content-Type: text/event-stream`, `Cache-Control: no-cache, no-transform`, `X-Accel-Buffering: no`; gửi dòng chú thích `: ping` mỗi 15 giây.

| `event` | `data` | Khi nào |
|---|---|---|
| `accepted` | `{check_id, cached}` | Ngay khi nhận (≤ 2 giây). `cached` hiện luôn `false`: cache tra sau khi đọc link, trúng thì thấy qua `step` + `result` ngay |
| `plan` | `{steps: [{id, label}]}` | Runner phát ngay sau khi đọc link (kế hoạch cố định 4 bước) |
| `step` | `{id, plan_step_id?, status: "running" \| "done" \| "skipped" \| "error", label, detail?}` | Mỗi lần gọi công cụ, cùng `id` cho running → done |
| `ask` | `{question, quick_replies: string[], kind?: "ten" \| "ngan_sach" \| "nhu_cau"}` | Cần hỏi lại: thẩm định hỏi tên mẫu tối đa 1 lần; tư vấn (F6) hỏi ngân sách / mục đích tối đa 2 lần, câu trả lời nối nhau trong `checks.answer`. Sau `ask` là `done` |
| `result` | `CheckResult` hoặc `AdviceResult` | Sau kiểm chứng (có thể `partial: true`) |
| `error` | `{code, message}` | `code` ∈ `link_khong_ho_tro`, `khong_tim_thay`, `het_luot`, `qua_tai`, `loi_he_thong` |
| `done` | `{}` | Kết thúc luồng |

`label` viết cho người dùng: "Tìm giá ở nhà bán lẻ lớn", không phải "search_web".

**Khi mất kết nối** (vd iOS chuyển sang Zalo): `GET /api/check/[id]` trả `{id, status: "running" | "ask" | "done" | "error", plan?, steps, question?, result?, error?}` (`steps` đã gộp running → done theo `id`). Client hỏi lại mỗi 2 giây cho tới khi status khác `running`.

**Cài đặt hiện tại** (`lib/check/`): lượt kiểm chạy nền, không phụ thuộc kết nối; sự kiện lưu trong **kho bộ nhớ** (giữ 1 giờ, tối đa 500 lượt) – đủ cho một instance Render free, nhưng mất khi deploy / spin down. SAA-13 thay bằng Postgres (`checks`, `check_steps`) cùng giao diện `CheckStore`. Trả lời `ask`: `POST {check_id, answer}` chạy lại cùng `check_id` với tên người dùng gõ; lượt không ở trạng thái `ask` → 404 `khong_tim_thay`. Mỗi lượt xong ghi một dòng log JSON `check_done` (vòng, token, thời gian, trace; không ghi chữ người dùng).

## 9. Dữ liệu

| Bảng | Cột chính |
|---|---|
| `checks` (có từ SAA-13) | `id`, `cache_key`, `mode`, `input`, `answer` (tên người dùng gõ khi được hỏi), `status`, `verdict`, `result`, `events` (mọi sự kiện SSE – dựng lại màn khi quay lại), `trace` (nhật ký vòng model), `duration_ms`, `rounds`, `tokens_in`, `tokens_out`, `created_at`, `updated_at`, `cache_until` (24h), `evidence` (bằng chứng cho TryOn, mục 14.3 – có từ SAA-67; chỉ đọc trong 24 giờ kể từ `created_at`, quá hạn thì xóa về null, tối đa mỗi giờ một lần khi có lượt kiểm mới) |
| `watches` (có từ SAA-34) | `id`, `check_id`, `product_name`, `email` (xóa về null khi watch kết thúc), `target_vnd`, `targets` (`{url, seller, price_vnd}` – nơi mức 1–3 đọc lại được), `status` (active / hit / cancelled / expired), `cancel_token`, `last_checked_at`, `notified_at`, `expires_at`, `created_at` |
| `usage_daily` (có từ SAA-46) | `day` (giờ VN), `checks` (lượt chạy agent), `cached_checks`, `tokens_in`, `tokens_out`, `searches`, `cost_usd` (ước tính, `lib/limits/cost.ts`) |
| `rate_limits` (có từ SAA-46) | `key` (`ip:<băm>` – không lưu IP thật – hoặc `code:<mã giám khảo>`), `day`, `count` |

- Bảng `check_steps` của bản đầu được thay bằng cột `events` + `trace` trong `checks` (một lượt ≈ 20 sự kiện, đọc một lần là đủ dựng màn).
- Schema: `lib/db/schema.ts` (Drizzle). Đổi schema → `pnpm db:generate` sinh SQL vào `drizzle/` (commit kèm); server tự áp migration khi khởi động (`instrumentation.ts`, vì Render free không có preDeploy).
- Lưu lúc lượt dừng (`ask` / `done` / `error`); lượt đang chạy chỉ ở bộ nhớ. Không có `DATABASE_URL` → app vẫn chạy (không cache, mất lịch sử khi khởi động lại).
- Cache: chỉ kết quả agent chạy đủ (không `partial`, khác `chua_du_du_lieu`) mới được dùng lại; khóa = `sàn:mã` (+ tên người dùng gõ). Runner tra sau khi đọc link (nên link rút gọn cũng trúng cache), trúng thì phát một `step` "Dùng kết quả TuTin đã kiểm tra gần đây" + `result`, không gọi model.
- `cache_until` chỉ dùng để tra cache. **Không xóa kết quả**, để link `/r/[id]` không chết.
- Không lưu IP thô (chỉ băm). Email chỉ dùng cho canh giá.

## 10. Canh giá (SAA-34)

1. Người dùng nhập giá mong muốn + email → tạo `watches`, lưu sẵn các nơi bán mức 1–3 đã tìm được (`lib/watch/targets.ts`: chỗ rẻ hơn + trang gốc nếu người bán mức 1–3; bỏ Shopee / TikTok vì không đọc lại được, D30; tối đa 5). Giá mong muốn phải thấp hơn giá tốt nhất đang có. Email đầu tiên xác nhận đã bật, kèm link hủy (chống việc nhập email người khác). Gửi email lỗi thì không lưu.
2. Workflow GitHub Actions `.github/workflows/dinh-ky.yml` gọi `POST /api/cron/watches` (header `Authorization: Bearer $CRON_SECRET`) mỗi 6 giờ, đánh thức Render bằng `/api/health` trước. Không chạy chồng: mỗi lượt nhận việc bằng `UPDATE … WHERE id IN (SELECT … FOR UPDATE SKIP LOCKED)` và bỏ qua watch vừa đọc trong 1 giờ.
3. Mỗi watch: đọc lại giá ở các URL đã lưu (Tiki API / đọc trang, **không chạy cả vòng agent**). Có giá ≤ mục tiêu → `matchProduct` → `chac_chan` mới gửi email (giá, nơi bán, link, thời điểm) → `status = hit`, xóa email. Gửi email lỗi → giữ `active`, lượt sau thử lại.
4. Giới hạn: 3 watch đang bật mỗi email, 200 watch toàn hệ thống, 5 lần bật mỗi IP mỗi ngày, hết hạn sau 30 ngày (hết hạn thì xóa email).
5. Hủy: link trong email mở `/huy-canh-gia?t=…`, người dùng **bấm nút** mới hủy (`POST /api/watch/cancel`) – trình quét thư hay tự mở link.
6. Demo: chạy workflow `dinh-ky` bằng tay với `force` (đọc lại ngay cả món vừa kiểm) để quay video.
7. Bật khi có đủ `DATABASE_URL`, `RESEND_API_KEY`, `EMAIL_FROM`, `APP_URL`; thiếu thì nút canh giá không hiện và API trả 503 `chua_bat`.

## 11. Ngân sách hiệu năng, chi phí, giới hạn lượt (SAA-46)

| Mục | Ngân sách |
|---|---|
| Sự kiện đầu tiên | ≤ 2 giây |
| Kết quả p50 / p90 | ≤ 25 / ≤ 45 giây (dùng **p90** ở mọi nơi) |
| Món < 200k | ≤ 15 giây (khi làm SAA-25) |
| Đã có cache | ≤ 1 giây |
| Lượt mỗi IP mỗi ngày | 15 (`CHECKS_PER_IP_PER_DAY`); chỉ tính lượt có gọi model / tìm kiếm – trả từ cache, hỏi tên, link lỗi không tính (giữ chỗ lúc bắt đầu, trả lại khi lượt không chạy agent) |
| Giám khảo | Link trong hướng dẫn 1 trang có `/?code=…` → `proxy.ts` lưu cookie httpOnly 30 ngày, trang tự bỏ `code` khỏi thanh địa chỉ. Lượt tính theo mã (100/ngày, `CHECKS_PER_CODE_PER_DAY`), không theo IP (nhiều giám khảo có thể chung mạng). Xóa mã khỏi `JUDGE_CODES` = thu hồi ngay |
| Hạn mức chi phí | `usage_daily.cost_usd` ≥ `DAILY_SPEND_CAP_USD` → mọi người (cả giám khảo) chỉ nhận kết quả đã lưu; không có cache thì `qua_tai`. Chi phí ước tính theo giá trả phí kể cả khi dùng gói free (trần an toàn, không phải hóa đơn); model lạ tính giá cao. Đặt thêm hạn mức chi trên tài khoản nhà cung cấp LLM và Tavily |
| Hết lượt / chạm hạn mức | Không chặn ở cửa: runner vẫn đọc link và tra cache, có thì trả ngay, không có mới báo `het_luot` / `qua_tai` |
| IP | `true-client-ip` → phần đầu `X-Forwarded-For` (Render nối thêm chứ không xóa header client gửi, nên client có thể giả để né giới hạn IP; hạn mức chi vẫn chặn). Kho giới hạn lỗi (DB chết) → vẫn cho chạy, ghi log `limit_store_failed` |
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
/lib/llm              lớp LLM chung + bộ chuyển groq.ts, anthropic.ts
/lib/agent            runner, prompt, kiểm chứng, luật lừa đảo, luật kết luận
/lib/schema           Zod: CheckResult, AdviceResult, sự kiện SSE, tryon.ts (dùng chung)
/lib/tools            parse_link, search_web, read_page, tiki, shopee, tiktok, match_product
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
     pages: { url: string; text: string; fetched_at: string }[];   // nội dung trang đã đọc (read_page, Tiki, affiliate)
     structured: Record<string, unknown>[];                         // dữ liệu có cấu trúc từ công cụ
   } | null>
   ```
3. **Chỗ gắn trên thẻ kết quả:** A render `<TryOnEntry result={CheckResult} checkId={string | undefined} />` (component do B viết) ngay dưới 3 lý do, chỉ khi `TRYON_ENABLED` và `category` là ngành hàng thử được (`isTryOnCategory`). Gắn ở cả trang chính và trang chia sẻ `/r/[id]`. `checkId` để B gọi `POST /api/tryon/size-info` (A thêm prop này ở SAA-67 – **B xác nhận**; không cần thì bỏ qua).

A **không** gọi API của B; B **không** sửa agent hay thẻ kết quả. Trước khi A xong 14.3, B dùng dữ liệu mẫu đúng schema.

**Đã làm (SAA-67) – B dùng như sau:**

| Điểm nối | Ở đâu | Ghi chú |
|---|---|---|
| `image_urls` | `lib/agent/verify.ts` | Server điền, không lấy URL model viết. Nguồn: Tiki API (`images[].large_url`, thiếu thì `thumbnail_url`), trang khác: ld+json `Product.image` rồi `og:image`. Chỉ https, tối đa 4. Không có ảnh thì không có trường. |
| `getCheckEvidence(checkId)` | `lib/check/evidence.ts` | Gọi từ server (`/app/api/tryon/*`). Đọc bộ nhớ tiến trình trước, rồi bảng `checks.evidence`. Không có DB vẫn chạy (chỉ bộ nhớ, mất khi khởi động lại). Quá 24 giờ / không có / DB lỗi → `null`. |
| `pages[]` | | Trang Tiki: tên + thông số (`Tên: giá trị`, gồm kích thước nếu shop ghi) + mô tả (bỏ HTML). Trang khác: chữ trang ≤ 15.000 ký tự (model chỉ thấy 3.000). Không có Shopee / TikTok (D30). `url` đã chuẩn hóa (bỏ utm, hash). |
| `structured[]` | | Các giá có cấu trúc (`StructuredOffer` trong `lib/agent/ledger.ts`: url, name, price_vnd, rating, seller, tier, source). |
| Kiểu dùng chung | `lib/schema/tryon.ts` | `TryOnCategory`, `Dimensions`, `SizeInfo` (Zod, đúng 14.4), `BodyProfile`, `ProfileStore`, `isTryOnCategory`. |
| `TryOnEntry` | `components/tryon/entry.tsx` | Bản giữ chỗ trả `null`. B thay toàn bộ, giữ tên export và props. |
| `TRYON_ENABLED` | `app/page.tsx`, `app/r/[id]/page.tsx` | Đọc ở server. Trang chủ được dựng sẵn lúc build, nên **đổi biến này phải build lại** (trên Render: deploy lại). |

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
