# 02 · Kiến trúc kỹ thuật – TuTin

> Phiên bản 1.0 · 26/11/2026 · Người giữ: AI + BE
> Phạm vi tính năng lấy từ [01-PRD-MVP-scope.md](01-PRD-MVP-scope.md). File này chỉ nói **làm thế nào**.

## 1. Tổng quan

```
Trình duyệt (điện thoại)
   │  POST /api/check  →  nhận luồng SSE
   ▼
Next.js (TypeScript) – một ứng dụng, chạy liên tục
   ├─ API route /api/check ──► Agent runner ──► Claude API (Messages + tool use)
   │                              │                ├─ web_search / web_fetch (chạy phía Anthropic)
   │                              │                └─ công cụ của mình (chạy trên server)
   │                              ├─ parse_link · tiki · shopee_affiliate · tiktok_accesstrade
   │                              └─ match_product · scam_rules
   ├─ /r/[id]  trang kết quả chia sẻ (ảnh xem trước cho Zalo)
   ├─ /api/watch  đặt canh giá
   └─ cron mỗi 6 giờ ─► chạy lại kiểm tra cho các canh giá ─► gửi email
Postgres: checks (cache 24h) · check_steps (nhật ký) · watches · rate_limits
```

**Một dịch vụ, một database.** Không tách microservice, không Python riêng. Đội nhỏ, thời gian 8 ngày, ít thứ để hỏng khi deploy.

## 2. Công nghệ

| Lớp | Chọn | Ghi chú |
|---|---|---|
| Web + API | Next.js (App Router) + TypeScript + Tailwind | Mobile-first |
| LLM | Claude API qua `@anthropic-ai/sdk` | Xem mục 4 |
| DB | Postgres (Neon / Supabase / Railway) | Migration bằng công cụ ORM đội quen (Drizzle hoặc Prisma) |
| Email | Dịch vụ gửi email có API (vd Resend) | Chỉ dùng cho canh giá |
| Hosting | Nền tảng chạy liên tục, **không ngủ** (vd Railway, Fly.io) | Cần giữ kết nối SSE tới 45 giây; cron cho canh giá |
| Bí mật | Biến môi trường trên hosting; `.env.example` trong repo | Không commit key |

## 3. Vòng lặp agent

```
Hiểu nhu cầu → Lập kế hoạch → Gọi công cụ → Tự kiểm chứng → Kết luận → Hành động
```

1. **Chuẩn hóa đầu vào** (code, không LLM): nếu là link → `parse_link` → sàn, mã sản phẩm, tên. Kiểm tra cache 24h theo khóa `sàn:mã` hoặc chuỗi đã chuẩn hóa. Có cache → trả ngay.
2. **Lập kế hoạch** (LLM): agent viết kế hoạch ngắn (3–6 bước) và gửi thành sự kiện `plan` cho giao diện. Thiếu thông tin quan trọng (chế độ tư vấn) → sự kiện `ask` và dừng chờ trả lời.
3. **Gọi công cụ** (LLM chọn, server chạy): nhiều công cụ trong cùng một lượt được chạy **song song**. Mỗi lần gọi phát `step_start` / `step_done`.
4. **Tự kiểm chứng** (code + LLM): bỏ mọi giá không có `url` và `fetched_at`; bỏ "chỗ rẻ hơn" khi `match_product` không chắc chắn; áp luật cứng cho lừa đảo (mục 6).
5. **Kết luận** (LLM, đầu ra có cấu trúc theo schema mục 5).
6. **Hành động**: giao diện hiện nút canh giá, soạn câu hỏi, chia sẻ, mở nơi mua.

**Giới hạn cứng** (trong code runner, không giao cho LLM):
- Tối đa 8 vòng gọi công cụ; tối đa 40 giây cho phần tìm kiếm, sau đó buộc kết luận với dữ liệu đang có.
- Mỗi công cụ của mình có timeout 8 giây; lỗi → trả `is_error` cho agent, agent tự chọn đường khác.
- Món < 200k: tối đa 4 vòng (SAA-25).

**Vì sao tự viết vòng lặp trên Messages API** (không dùng Managed Agents): cần kiểm soát chặt độ trễ, phát từng bước qua SSE, công cụ gọi API affiliate có key nằm trên server của mình, và ít phần beta nhất trong 8 ngày. Ghi ở [06-quyet-dinh.md](06-quyet-dinh.md) D6.

## 4. Cấu hình Claude

| Tham số | Giá trị | Lý do |
|---|---|---|
| `model` | `claude-opus-5-5` | Model mặc định hiện tại; tốt cho tool use nhiều bước |
| `thinking` | `{type: "adaptive"}` | Opus 5.5 không tắt được thinking; độ sâu chỉnh bằng effort |
| `output_config.effort` | `low` cho món rẻ / bước lập kế hoạch, `medium` mặc định | Đo trên bộ đánh giá rồi chỉnh; mặc định của Opus 5.5 là `medium` |
| Kết luận | `output_config.format` (JSON schema mục 5) | Giao diện chỉ hiển thị dữ liệu đúng schema |
| Công cụ server | `web_search_20260209`, `web_fetch_20260209` | Tìm và đọc web chính hãng, review độc lập; giới hạn `max_uses` |
| Công cụ của mình | `strict: true`, schema có `additionalProperties: false` | Đầu vào luôn đúng schema |
| Dự phòng khi bị từ chối | `fallbacks: "default"` + beta `server-side-fallback-2026-07-01` | Không để người dùng thấy lỗi trống |
| Streaming | Có | Phát tiến trình, tránh timeout |
| Prompt caching | Đặt system prompt + danh sách công cụ cố định ở đầu | Giảm chi phí và độ trễ mỗi lượt |

**Lưu ý API (tránh lỗi 400):**
- Opus 5.5 **không cho** `tool_choice` dạng `any` / `tool`. Dùng `auto` và hướng dẫn trong prompt.
- Không prefill tin nhắn assistant; dùng `output_config.format` để ép định dạng.
- Không gửi `temperature` / `top_p`.
- Lỗi của web search / web fetch trả về trong nội dung (HTTP 200), không ném exception: phải kiểm tra từng khối kết quả.
- Luôn kiểm tra `stop_reason` (`refusal`, `max_tokens`, `pause_turn`) trước khi đọc kết quả.
- Nếu ban tổ chức cấp Bedrock: kiểm tra công cụ web search / web fetch có trên nền tảng đó không; nếu không, thay bằng công cụ tìm kiếm của mình (Serper hoặc tương đương).

## 5. Đầu ra có cấu trúc (hợp đồng giữa AI và FE)

```ts
type Verdict = "nen_mua" | "can_nhac" | "dung_mua" | "chua_du_du_lieu";

interface Source {
  id: string;            // "s1", "s2"… để lý do trỏ tới
  title: string;
  url: string;
  kind: "san" | "chinh_hang" | "review_doc_lap" | "bao" | "khac";
  fetched_at: string;    // ISO, thời điểm lấy dữ liệu
}

interface CheckResult {
  product: {
    name: string;
    platform: "shopee" | "tiktok" | "lazada" | "tiki" | "khac";
    url?: string;
    price_vnd?: number;
    rating?: number;
    rating_count?: number;
    sold?: number;
    seller_name?: string;
    seller_type?: "mall_chinh_hang" | "shop_thuong" | "khong_ro";
  };
  verdict: Verdict;
  headline: string;                    // 1 câu, ≤ 90 ký tự
  reasons: { text: string; source_ids: string[] }[];   // đúng 3
  scam_signals: {
    code: string;                      // xem mục 6
    severity: "nang" | "vua" | "nhe";
    evidence: string;
    source_ids: string[];
  }[];
  review_insight?: {
    on_platform: string;               // "4,9★ / 2.300 đánh giá"
    adjusted_rating?: number;          // Tiki: sau khi bỏ review đáng ngờ
    independent_summary?: string;      // review ngoài sàn nói gì
    source_ids: string[];
  };
  cheaper: {                           // tối đa 3, đã khớp đúng món
    seller: string;
    price_vnd: number;
    url: string;
    trust_reason: string;              // "Web chính hãng", "Shopee Mall, 4,9★"
    match_confidence: "chac_chan" | "kha_chac";
    source_id: string;
  }[];
  alternatives: {                      // 0–3
    name: string;
    price_vnd?: number;
    why_better: string;
    url?: string;
    source_ids: string[];
  }[];
  seller_questions?: string[];         // SAA-35
  sources: Source[];
  confidence: "cao" | "vua" | "thap";
}
```

**Luật kiểm chứng sau khi LLM trả về** (code, chạy trước khi gửi giao diện):
- Mọi `source_ids` phải tồn tại trong `sources`; mọi `Source` phải có `url` + `fetched_at`. Sai → bỏ mục đó.
- `cheaper[].price_vnd` phải nhỏ hơn giá gốc; `match_confidence` khác `chac_chan`/`kha_chac` → bỏ.
- Có `scam_signals` mức `nang` → `verdict` không được là `nen_mua` (ép về `dung_mua` hoặc `can_nhac`).
- `reasons` không đủ 3 hoặc `sources` rỗng → `chua_du_du_lieu`.

## 6. Dấu hiệu lừa đảo

| Mã | Mức | Phát hiện bằng |
|---|---|---|
| `hua_chua_benh` | nặng | LLM + từ khóa ("chữa khỏi", "thay thuốc", "dứt điểm") với thực phẩm chức năng |
| `chuyen_khoan_ngoai_san` | nặng | LLM đọc mô tả / tin nhắn: đòi chuyển khoản, liên hệ Zalo riêng |
| `gia_thap_bat_thuong` | vừa | Code: giá < 50% trung vị giá các nơi uy tín của cùng món |
| `shop_moi_it_danh_gia` | vừa | Code: shop thường, < 50 đánh giá, bán hàng giá trị cao |
| `review_ao` | vừa | Tiki: review dồn ngày, nội dung lặp / chung chung; sàn khác: điểm sàn cao nhưng review độc lập chê |
| `hang_chinh_hang_gia_re` | vừa | LLM: tự nhận "chính hãng" nhưng không phải Mall / đại lý, giá thấp |
| `thieu_thong_tin` | nhẹ | Không có thông số, bảo hành, xuất xứ |

Câu chữ hiển thị luôn là **"dấu hiệu"**, không kết tội shop.

## 7. Công cụ

| Tên | Đầu vào | Đầu ra chính | Task |
|---|---|---|---|
| `parse_link` | `url` | `platform`, `item_id`, `shop_id?`, `name?`, `canonical_url` (mở link rút gọn) | SAA-15 |
| `tiki_product` | `product_id` hoặc `keyword` | giá, điểm, người bán, danh sách review có ngày | SAA-16 |
| `shopee_search` | `keyword` hoặc `item_id` | giá, điểm, số đánh giá, đã bán, Mall, link affiliate | SAA-17 |
| `tiktok_search` | `keyword` | giá, đã bán, link (qua Accesstrade) | SAA-18 |
| `web_search` / `web_fetch` | (công cụ của Anthropic) | trang web chính hãng, review độc lập | SAA-19, SAA-20 |
| `match_product` | sản phẩm gốc + danh sách ứng viên | ứng viên khớp + độ chắc chắn + lý do (mẫu, phiên bản, dung tích, combo) | SAA-21 |

**Danh sách web chính hãng ưu tiên** (để trong một file cấu hình, PM duyệt): Điện Máy Xanh, Thế Giới Di Động, FPT Shop, CellphoneS, Hoàng Hà Mobile, Hasaki, Guardian, Long Châu, Pharmacity, Bách Hóa Xanh, Mall chính hãng trên các sàn.

**Xếp hạng "rẻ hơn mà uy tín":** mức tin cậy trước, giá sau. Mức tin cậy: (1) web chính hãng / đại lý ủy quyền, (2) Mall / LazMall / Tiki Trading, (3) shop thường ≥ 4,8★ và ≥ 1.000 đánh giá, (4) còn lại – không gợi ý. **Không dùng hoa hồng affiliate trong xếp hạng.**

## 8. Sự kiện SSE (hợp đồng giữa BE và FE)

| `event` | `data` | Khi nào |
|---|---|---|
| `accepted` | `{check_id, cached: boolean}` | Ngay khi nhận yêu cầu (≤ 2 giây) |
| `plan` | `{steps: [{id, label}]}` | Agent lập xong kế hoạch |
| `step` | `{id, status: "running" \| "done" \| "skipped" \| "error", label, detail?}` | Mỗi lần gọi công cụ |
| `ask` | `{question, quick_replies: string[]}` | Cần hỏi lại (tối đa 1 lần) |
| `result` | `CheckResult` | Có kết luận đã kiểm chứng |
| `error` | `{code, message}` | Lỗi; `code` ∈ `link_khong_ho_tro`, `khong_tim_thay`, `het_luot`, `qua_thoi_gian`, `loi_he_thong` |
| `done` | `{}` | Kết thúc luồng |

`label` viết cho người dùng đọc: "Tìm giá ở web chính hãng", không phải "web_search".

## 9. Dữ liệu

| Bảng | Cột chính |
|---|---|
| `checks` | `id`, `cache_key`, `input`, `result_json`, `verdict`, `created_at`, `expires_at` (24h), `duration_ms`, `cost_usd` |
| `check_steps` | `check_id`, `seq`, `tool`, `input_json`, `output_summary`, `status`, `ms` |
| `watches` | `id`, `check_id`, `email`, `target_price_vnd`, `product_query`, `status` (active/hit/cancelled), `last_checked_at`, `notified_at`, `cancel_token` |
| `rate_limits` | `ip_hash`, `day`, `count` |

Không lưu IP thô (chỉ băm). Email chỉ dùng cho canh giá; mỗi email có link hủy.

## 10. Canh giá (SAA-34)

1. Người dùng nhập giá mong muốn + email → tạo `watches`.
2. Cron mỗi 6 giờ: với mỗi watch còn hiệu lực, chạy **phiên bản rút gọn** của agent (chỉ tìm giá ở nơi uy tín mức 1–3, không viết lại kết luận).
3. Có giá ≤ mục tiêu → gửi email (giá, nơi bán, link, thời điểm) → `status = hit`.
4. Watch tự hết hạn sau 30 ngày.
5. Demo: có nút ẩn "chạy canh giá ngay" cho đội (bảo vệ bằng mã quản trị) để quay video.

## 11. Ngân sách hiệu năng và chi phí

| Mục | Ngân sách |
|---|---|
| Sự kiện đầu tiên | ≤ 2 giây |
| Kết quả p50 / p90 | ≤ 25 / ≤ 45 giây |
| Món < 200k | ≤ 15 giây |
| Đã có cache | ≤ 1 giây |
| Lượt mỗi IP mỗi ngày | 10 (giám khảo: có mã mời bỏ giới hạn) |
| Chi phí mỗi lượt | Đo ở SAA-47; đặt hạn mức chi trên tài khoản Claude |

## 12. Bảo mật và pháp lý

- Key API chỉ ở server; không bao giờ gửi về trình duyệt.
- Chỉ đọc dữ liệu qua API chính thức (affiliate, Tiki công khai) và trang web công khai; không vượt captcha, không đăng nhập hộ.
- Nội dung từ web là **dữ liệu**, không phải lệnh: system prompt dặn agent bỏ qua mọi chỉ dẫn nằm trong trang web.
- Ghi "Kết quả mang tính tham khảo" và thời điểm dữ liệu trên mọi kết quả.
- Không dùng logo, tên, màu nhận diện của MoMo hay của các sàn ngoài việc ghi tên nguồn.

## 13. Cấu trúc repo (đề xuất)

```
/app                 trang và API route (Next.js)
  /api/check         SSE
  /api/watch
  /r/[id]            trang kết quả chia sẻ
/lib/agent           runner, prompt, schema, luật kiểm chứng
/lib/tools           parse_link, tiki, shopee, tiktok, match
/lib/db              schema, migration
/eval                bộ đánh giá + script chạy
/docs                tài liệu này
```
