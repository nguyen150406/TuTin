# 10 · Chế độ bảo vệ multi-agent – TuTin

> Phiên bản 1.0 · 01/12/2026 · Triển khai từ `TuTin_MVP_MultiAgent_Architecture.md` và `TuTin_Data_Strategy_Tavily_VietQR.md` (thư mục workspace), dựng trên khung hiện có (docs/02). Luồng thẩm định món hàng và tư vấn **giữ nguyên**.

## 1. Tổng quan

```
POST /api/check {input, qr?, hints?}
  └─ lib/check/service.ts  startCheck
       └─ routeByRules (lib/agents/orchestrator.ts, đồng bộ, không gọi mạng)
            ├─ product → runCheck   (luồng cũ = Shopping Agent)
            ├─ advice  → runAdvice  (luồng cũ)
            └─ case / ambiguous → runCase (Orchestrator Agent)
                 1. Input Gateway: scanPii (che STK, SĐT, OTP, CCCD, thẻ, email; link bỏ query) + decodeQrPayload
                 2. ambiguous (chữ ≥ 60 ký tự có dáng tin nhắn; tên sản phẩm dài vẫn là product) → LLM route_request (1 lượt nhỏ) → có thể chuyển về runCheck / runAdvice; LLM lỗi → có dấu hiệu tiền / link thì kiểm thanh toán, còn lại kiểm món hàng
                 3. Agent nghiệp vụ SONG SONG: payment_scam · after_sales · shopping (khi có link sản phẩm)
                 4. Agent đề nghị agent khác (requests) → Orchestrator gọi thêm 1 đợt (agent không gọi chéo)
                 5. Vòng xác minh bổ sung (≤ SEARCH_MAX_ROUNDS, ngân sách credit) qua search gateway
                 6. Evidence Validator + Risk Policy Engine (code)
                 7. Family Guardian khi: kiểm giúp người thân / câu có "bố mẹ, con ơi…" / rủi ro ≥ vừa
                 8. CaseResult (mode "bao_ve") → SSE result
```

| Agent | File | LLM làm gì | Code làm gì |
|---|---|---|---|
| Orchestrator | `lib/agents/orchestrator.ts` | Phân loại khi luật không chắc | Định tuyến, song song, timeout, ngân sách, gộp, kết luận |
| Shopping | `lib/agents/shopping.ts` | (như luồng cũ) | Bọc `runCheck`, chuyển tiếp bước tiến trình |
| Payment & Scam | `lib/agents/payment-scam.ts`, `payment-rules.ts` | Thêm tín hiệu ngữ cảnh – **trích dẫn phải có nguyên văn**, không gỡ được tín hiệu luật | Luật, QR, danh bạ ngân hàng, tra cứu (nếu có quyền), kiểm link, khớp kịch bản |
| After-Sales | `lib/agents/after-sales.ts` | Trích thuộc tính khác (giá trị phải có trong mô tả) | Màu/size, checklist, chính sách, hạn, nháp khiếu nại |
| Family Guardian | `lib/agents/family.ts` | – (cố ý) | Hướng dẫn theo rủi ro; consent + gửi ở `lib/family/service.ts` |

LLM lỗi / thiếu key → mọi agent chạy bằng luật (`UnavailableLlm`), không bao giờ tự hạ mức rủi ro.

## 2. Shared services (`lib/services/`)

| Service | Ghi chú |
|---|---|
| `pii.ts` | Che PII; giá trị thô chỉ trong bộ nhớ lượt chạy. Lượt bảo vệ lưu `checks.input` **đã che** |
| `vietqr.ts` | Giải mã EMVCo/NAPAS, kiểm CRC-16, giữ số 0 đầu STK. Ảnh QR giải mã **trên trình duyệt** (`lib/ui/qr-decode.ts`, jsQR) |
| `banks.ts` | `GET api.vietqr.io/v2/banks` (cache 24h) → lỗi thì bản chụp |
| `account-lookup.ts` | Casso lookup – **tắt mặc định**; agent chỉ nhận `lookup_status`, `name_match`. Scam indicator: `NOT_AUTHORIZED` (chưa có đối tác) |
| `url-check.ts` | Heuristic (giả thương hiệu, punycode, IP, rút gọn, TLD) + Safe Browsing / Web Risk khi bật. Không mở link; gửi ra ngoài URL đã bỏ query |
| `search-gateway.ts` | Mọi tìm kiếm Tavily của agent: chặn PII, allowlist theo mục đích (`data/registry/sources.json`), lọc D30 kể cả subdomain, giữ chỗ 2 credit/câu |
| `knowledge.ts` | Scam KB (`data/knowledge/scam_patterns.json`, 20 kịch bản), Policy KB (`policies.json`), Source Registry |

## 3. Hợp đồng dữ liệu

`CaseResult` trong `lib/schema/check.ts` (cùng `AnyResult`). Kết luận theo nhiệm vụ: thanh toán `chua_thay_dau_hieu | can_xac_minh | rui_ro_cao`, sau mua `co_co_so | can_bo_sung | chua_xac_dinh`, chung `chua_du_du_lieu`. `risk_level: low` chỉ nghĩa là chưa thấy tín hiệu đáng kể – giao diện dùng màu trung tính, không dùng màu "nên".

Mỗi `Finding` trỏ tới `EvidenceItem` (user_text / user_qr / api / public_web / knowledge_base / rule). Finding không có bằng chứng hợp lệ bị bỏ (trừ `unverified`/`info` mức nhẹ).

Yêu cầu: `POST /api/check {input ≤ 4000, qr?: string[] ≤ 3, hints?}` – `hints` xem `CaseHintsSchema` trong `lib/check/service.ts`. Mọi mã VietQR đều tham gia kết luận và có bằng chứng riêng. `payment` tóm tắt mã VietQR đầu tiên. Tên và nội dung chuyển khoản trong mã chỉ dùng nội bộ. Với mã QR thiếu nguồn xác minh, phiếu trả `chua_du_du_lieu` nếu chưa có dấu hiệu rủi ro, kể cả khi người dùng ghi kèm số tiền.

## 4. Người thân (Family Guardian)

- Bảng `family_links`, `family_alerts` (migration `drizzle/0004_nguoi_than.sql`).
- Không có tài khoản: khóa thiết bị ngẫu nhiên trong localStorage, server chỉ lưu HMAC.
- Người nhận tự bấm đồng ý (`/nguoi-than/xac-nhan`); chủ thu hồi ở `/nguoi-than`.
- `POST /api/family/alert` chỉ khi người dùng bấm; kiểm consent lúc gửi; email chỉ có kết luận + dấu hiệu do code viết + link phiếu đã che; idempotency key chống gửi lặp; chỉ báo "đã gửi" khi Resend nhận.
- API trả số người nhận theo `sent`, `duplicate`, `pending` và `failed`. `pending` nghĩa là lần gửi trước chưa có xác nhận; lượt kẹt "đang gửi" quá 10 phút (`STALE_SENDING_MS`) thì gửi lại được.
- Lời mời chưa trả lời hết hạn sau 7 ngày (`INVITE_TTL_MS`): không đồng ý được nữa, không chiếm chỗ trong 3 liên kết, mời lại được. Mỗi IP tối đa 5 lời mời/ngày; không xác định được IP thì dùng chung một ô đếm.
- Bật khi có `RESEND_API_KEY`, `EMAIL_FROM`, `APP_URL`, và trên production phải có `CRON_SECRET` (khóa HMAC); thiếu thì chỉ còn nút "Gửi người thân xem" (link `/r/[id]`).

## 5. Chưa làm / phụ thuộc bên ngoài

| Việc | Trạng thái |
|---|---|
| Đọc ảnh chụp màn hình chat (OCR/VLM, A1 cho tin nhắn) | Chưa: lớp LLM hiện chỉ có chữ. Người dùng dán chữ + ảnh QR |
| Video / ASR (B3 qua video) | P2, chưa làm |
| Casso lookup | Code có, **tắt** tới khi Casso xác nhận use case + có token |
| nTrust / đối tác cảnh báo STK | Chưa có quyền → `NOT_AUTHORIZED`, hướng dẫn tra thủ công |
| Scam KB / Policy KB | Toàn bộ `draft` – cần gắn nguồn chính thức và đổi `review_status` → `reviewed`. Giao diện luôn dán nhãn bản nháp |
| Benchmark E0–E3 (Data Strategy mục 12) | Chưa chạy; test hiện có là kiểm hành vi, không phải đo độ chính xác |

## 6. Kiểm thử

`lib/services/services.test.ts`, `lib/agents/agents.test.ts` (kịch bản D02–D08, LLM bịa trích dẫn, LLM lỗi, định tuyến mơ hồ, vòng xác minh), `lib/family/family.test.ts` (kể cả PGlite + migration thật).
