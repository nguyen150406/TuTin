# TuTin

Trợ lý mua sắm đứng về phía người mua. Bạn dán link sản phẩm (Tiki, Lazada, Shopee, TikTok Shop hoặc web nhà bán lẻ), hoặc gõ tên món. Khoảng 10–20 giây sau, TuTin trả lời ba câu:

- **Có nên mua không?** Nên mua / Cân nhắc / Đừng mua, kèm 3 lý do ngắn.
- **Mua ở đâu rẻ mà uy tín?** Chỉ lấy nhà bán lẻ lớn hoặc gian hàng chính hãng, có link và giá đọc được lúc kiểm.
- **Có dấu hiệu đáng ngờ không?** Ví dụ hứa chữa khỏi bệnh, kéo sang chuyển khoản ngoài sàn, giá rẻ bất thường so với nơi chính hãng.

Mỗi câu trong kết quả đều có nguồn bấm được. Thiếu bằng chứng thì TuTin nói "chưa đủ dữ liệu", không đoán.

Sau đó TuTin làm tiếp việc thay bạn: **canh giá** (đặt giá mong muốn, TuTin kiểm lại mỗi 6 giờ và gửi email khi có nơi uy tín bán rẻ hơn) và **gửi người thân xem** (link riêng, có ảnh xem trước khi dán vào Zalo).

Dự án dự thi MoMo Tech Contest 2026, chủ đề Trợ lý AI và Chống lừa đảo.

> **Link chạy thật:** _(điền khi deploy xong – SAA-48)_. Giám khảo dùng link có `?code=…` để có nhiều lượt hơn.

## Cách TuTin kiểm tra một món

```
link ──► đọc link ──► gom bằng chứng (code) ──► luật dấu hiệu ──► model viết kết luận ──► kiểm chứng (code) ──► thẻ kết quả
          Tiki API     tìm giá ở nhà bán lẻ       hứa chữa bệnh,     (dùng công cụ nếu       bỏ câu không có
          / tên món    đọc trang, so khớp         chuyển khoản…      cần thêm dữ liệu)       nguồn, sửa giá sai
```

1. **Đọc link.** Tiki đọc qua API. Lazada và web nhà bán lẻ đọc trang. Shopee và TikTok Shop chặn đọc tự động, nên TuTin hỏi tên món một lần (docs/06, D30). Gõ tên không kèm link thì TuTin tìm theo tên.
2. **Gom bằng chứng bằng code, chưa gọi model.** Tìm món ở các nhà bán lẻ lớn, đọc giá trên trang, so khớp "cùng một món" theo dung tích, phiên bản, combo (`lib/agent/match.ts`).
3. **Luật dấu hiệu lừa đảo chạy bằng code** (`lib/agent/scam-rules.ts`). Dấu hiệu luật tìm ra luôn có trong kết quả, model không bỏ được. Có dấu hiệu nặng thì không bao giờ kết luận "Nên mua".
4. **Model viết kết luận** từ bằng chứng đã gom. Model được gọi thêm công cụ khi cần (tìm web, đọc trang, so khớp), có giới hạn số vòng và thời gian.
5. **Kiểm chứng bằng code** (`lib/agent/verify.ts`). Mọi URL phải nằm trong sổ bằng chứng. Giá phải khớp dữ liệu đọc được hoặc có trong chữ trang. "Uy tín" do server xếp hạng, không lấy từ lời model. Câu nào không qua thì bị bỏ, model được viết lại một lần.

Màn hình hiện từng bước theo thời gian thực (SSE). Đóng tab hay mất mạng thì lượt kiểm vẫn chạy trên server và kết quả hiện khi mở lại. Kết quả có link riêng `/r/<id>` để gửi người thân qua Zalo, kèm ảnh xem trước tiếng Việt.

Canh giá chạy theo lịch bằng workflow GitHub Actions `dinh-ky.yml`. Workflow này cũng làm nóng cache cho các ví dụ Thử nhanh. Cần secret `CRON_SECRET` và variable `APP_URL` trong GitHub.

Chi tiết: [docs/02-kien-truc.md](docs/02-kien-truc.md).

## Đánh giá

Bộ đánh giá gồm sản phẩm thật kèm kết quả kỳ vọng, chạy bằng `pnpm eval` ([eval/README.md](eval/README.md), cách đo ở [docs/04-danh-gia.md](docs/04-danh-gia.md)). Bộ hiện có 9 món, nhãn còn là nháp. Số liệu chính thức sẽ lấy từ báo cáo đánh giá khi đủ 30 món.

## Chi phí, giới hạn, quyền riêng tư

- **Model:** mặc định Groq `openai/gpt-oss-120b`. Gặp 429 thì chuyển sang model dự phòng. Đổi nhà cung cấp chỉ cần sửa biến môi trường (`LLM_PROVIDER=anthropic` dùng Claude).
- **Giới hạn:** mỗi IP 15 lượt mỗi ngày, mỗi mã giám khảo 100 lượt. Có trần chi phí mỗi ngày (`DAILY_SPEND_CAP_USD`). Hết lượt hoặc chạm trần thì vẫn trả kết quả món đã kiểm trong 24 giờ (cache).
- **Quyền riêng tư:**
  - Không ghi chữ người dùng dán vào log.
  - IP chỉ lưu dạng băm.
  - Chữ các trang đã đọc chỉ giữ 24 giờ.
  - Trang chia sẻ không hiện link gốc người dùng đã dán.
  - Module thử đồ (đang làm) xử lý ảnh trên máy người dùng, không gửi lên server.

## Chạy trên máy

Cần Node ≥ 24 và pnpm (`corepack enable pnpm`).

```bash
pnpm install
cp .env.example .env.local   # điền key; để trống thì tính năng đó tắt
pnpm dev                     # http://localhost:3000
```

Cần tối thiểu `GROQ_API_KEY` (miễn phí tại console.groq.com) và `SEARCH_API_KEY` (Tavily, miễn phí 1.000 lượt/tháng). Canh giá cần thêm `DATABASE_URL`, `RESEND_API_KEY`, `EMAIL_FROM`, `APP_URL`; thiếu thì nút canh giá không hiện. Không có `DATABASE_URL` thì app vẫn chạy, nhưng cache, link chia sẻ và bộ đếm lượt chỉ nằm trong bộ nhớ, mất khi khởi động lại. Giải thích từng biến: [docs/08-van-hanh.md](docs/08-van-hanh.md) mục 5.

| Lệnh | Việc |
|---|---|
| `pnpm lint` / `pnpm typecheck` / `pnpm test` | Kiểm tra giống CI (test không gọi mạng; DB chạy bằng PGlite) |
| `pnpm test:live` | Thử công cụ với mạng thật (Tiki, Tavily, trang bán lẻ). Cần key trong `.env.local`, không chạy trong CI |
| `pnpm build && pnpm start` | Chạy bản production |
| `pnpm eval [--split holdout] [--only e01]` | Chạy bộ đánh giá với model và mạng thật (tốn token), ghi `eval/reports/` |
| `pnpm db:generate` | Sinh migration SQL vào `drizzle/` sau khi sửa `lib/db/schema.ts`. Server tự áp migration khi khởi động |

Deploy: Render (gói free) theo `render.yaml`. Quy trình nhánh, CI, deploy: [docs/08-van-hanh.md](docs/08-van-hanh.md).

## Cấu trúc mã nguồn

| Thư mục | Nội dung |
|---|---|
| `app/` | Trang (Next.js 16 App Router), `api/check` (POST bắt đầu / trả lời, SSE), `api/check/[id]` (xem lại), `r/[id]` (trang chia sẻ + ảnh xem trước) |
| `components/` | Giao diện: trang chủ, màn tiến trình, thẻ kết quả, màn lỗi; `tryon/` thuộc module thử đồ |
| `lib/agent/` | Vòng lặp agent, sổ bằng chứng, so khớp, luật dấu hiệu, kiểm chứng, prompt |
| `lib/tools/` | Công cụ: đọc link, Tiki API, tìm web, đọc trang (chặn địa chỉ nội bộ), danh sách nhà bán lẻ uy tín |
| `lib/llm/` | Lớp LLM không gắn nhà cung cấp (Groq / Anthropic), chuyển model khi 429 |
| `lib/check/` | Chạy lượt kiểm nền, kho sự kiện, lưu Postgres, cache 24 giờ, bằng chứng cho thử đồ |
| `lib/limits/` | Giới hạn lượt, trần chi phí, ước tính chi phí |
| `lib/watch/`, `lib/mail.ts` | Canh giá: chọn nơi canh, đọc lại giá, gửi email (Resend) |
| `lib/db/`, `drizzle/` | Schema Drizzle và migration |
| `eval/`, `lib/eval/`, `scripts/eval/` | Bộ đánh giá |
| `docs/` | PRD, kiến trúc, UX, đánh giá, kế hoạch, quyết định ([docs/README.md](docs/README.md)) |

Next.js 16 khác nhiều so với các bản cũ: đọc [AGENTS.md](AGENTS.md) trước khi viết route hay cache.

## Đóng gói mã nguồn để nộp

```bash
git archive --format=zip -o TuTin.zip HEAD
```

Lệnh này chỉ lấy file đã commit, nên không kèm `.env.local`, `node_modules` hay `.next`.
