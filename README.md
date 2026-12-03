# TuTin

Trợ lý AI cho mua bán online, một trang có hai chế độ (công tắc **Người mua | Người bán** ở đầu trang):

- **Người mua** (`/`): trước khi mua, dán link, tên sản phẩm hoặc tin nhắn đòi chuyển tiền. Agent so giá ở nhà bán lẻ uy tín, soi đánh giá, phân tích sản phẩm và người bán, báo dấu hiệu lừa đảo, kết luận nên mua / cân nhắc / đừng mua. Mọi giá, link, số sao đều có nguồn. Kèm canh giá báo email, chia sẻ kết quả, người thân nhận cảnh báo, thử đồ ảo.
- **Người bán** (`/ban-hang`): kênh cho shop bán trên nhiều sàn (Shopee, TikTok Shop, Lazada, Tiki): gom doanh thu, phí, lãi thật, tồn kho, đối soát, đăng sản phẩm, có trợ lý AI.

Sàn mô phỏng Chợ Mẫu (bản trước) đã bỏ ngày 03/12/2026; link cũ chuyển về trang chủ.

Dự án dự thi MoMo Tech Contest 2026, chủ đề Trợ lý AI.

> **Link chạy thật:** https://tutin.onrender.com (gói free của Render: lần mở đầu sau một lúc không ai dùng có thể mất khoảng 30 giây). Giám khảo dùng link có `?code=…` để có nhiều lượt hơn.

## Cách TuTin kiểm tra một món

```
link ──► đọc link ──► gom bằng chứng (code) ──► luật dấu hiệu ──► model viết kết luận ──► kiểm chứng (code) ──► thẻ kết quả
          Tiki API     tìm giá ở nhà bán lẻ       hứa chữa bệnh,     (dùng công cụ nếu       bỏ câu không có
          / tên món    đọc trang, so khớp         chuyển khoản…      cần thêm dữ liệu)       nguồn, sửa giá sai
```

0. **Chọn độ sâu theo giá trị món** (`depthFor` trong `lib/agent/runner.ts`). Món dưới 200 nghìn kiểm nhanh (ít nhà bán lẻ, ít vòng), món từ 5 triệu kiểm kỹ hơn.
1. **Đọc link.** Tiki đọc qua API. Lazada và web nhà bán lẻ đọc trang. Shopee và TikTok Shop chặn đọc tự động, nên TuTin hỏi tên món một lần (docs/06, D30). Gõ tên không kèm link thì TuTin tìm theo tên.
2. **Gom bằng chứng bằng code, chưa gọi model.** Tìm món ở các nhà bán lẻ lớn, đọc giá trên trang, so khớp "cùng một món" theo dung tích, phiên bản, combo (`lib/agent/match.ts`). Trang nào chặn hoặc quá chậm thì tạm bỏ qua trang đó và đọc nơi khác; không nơi nào đọc được giá thì tìm trên Tiki. Món từ 1 triệu thì tìm thêm review độc lập (Tinh tế, VOZ, báo) song song để model tóm tắt khen / chê, tốn thêm 1 lượt tìm.
3. **Luật dấu hiệu lừa đảo chạy bằng code** (`lib/agent/scam-rules.ts`). Dấu hiệu luật tìm ra luôn có trong kết quả, model không bỏ được. Có dấu hiệu nặng thì không bao giờ kết luận "Nên mua". Với link Tiki, code còn soi các đánh giá đọc được (lặp lại nguyên văn, chung chung, chưa xác nhận mua, dồn một ngày) và tính lại điểm sau khi bỏ đánh giá đáng ngờ (`lib/agent/review-check.ts`).
4. **Model viết kết luận** từ bằng chứng đã gom. Model được gọi thêm công cụ khi cần (tìm web, đọc trang, so khớp), có giới hạn số vòng và thời gian.
5. **Kiểm chứng bằng code** (`lib/agent/verify.ts`). Mọi URL phải nằm trong sổ bằng chứng. Giá phải khớp dữ liệu đọc được hoặc có trong chữ trang. "Uy tín" do server xếp hạng, không lấy từ lời model. Câu nào không qua thì bị bỏ, model được viết lại một lần.

Màn hình hiện từng bước theo thời gian thực (SSE). Đóng tab hay mất mạng thì lượt kiểm vẫn chạy trên server và kết quả hiện khi mở lại. Kết quả có link riêng `/r/<id>` để gửi người thân qua Zalo, kèm ảnh xem trước tiếng Việt.

Chế độ tư vấn (`lib/agent/advice.ts`) dùng cùng các công cụ và cùng bước kiểm chứng. Model chỉ viết câu tìm và chọn trong danh sách Tiki mà code đã lọc theo ngân sách. Giá, người bán, nơi bán rẻ hơn và kết luận từng món đều do code lấy.

Canh giá chạy theo lịch bằng workflow GitHub Actions `dinh-ky.yml`. Workflow này cũng làm nóng cache cho các ví dụ Thử nhanh. Cần secret `CRON_SECRET` và variable `APP_URL` trong GitHub.

Chi tiết: [docs/02-kien-truc.md](docs/02-kien-truc.md).

## Đánh giá

Bộ đánh giá gồm sản phẩm thật kèm kết quả kỳ vọng, chạy bằng `pnpm eval` ([eval/README.md](eval/README.md), cách đo ở [docs/04-danh-gia.md](docs/04-danh-gia.md)). Bộ hiện có 9 món, nhãn còn là nháp. Số liệu chính thức sẽ lấy từ báo cáo đánh giá khi đủ 30 món.

## Chi phí, giới hạn, quyền riêng tư

- **Model:** mặc định Groq `openai/gpt-oss-120b`. Gặp 429 thì chuyển sang model dự phòng. Đổi nhà cung cấp chỉ cần sửa biến môi trường (`LLM_PROVIDER=anthropic` dùng Claude).
- **Giới hạn:** kiểm một món: mỗi IP 15 lượt mỗi ngày, mỗi mã giám khảo 100 lượt. Trợ lý: câu cần model tính 60 lượt / IP, 300 lượt / mã mỗi ngày; câu luật xử lý không tính lượt. Có trần chi phí mỗi ngày (`DAILY_SPEND_CAP_USD`). Hết lượt hoặc chạm trần thì vẫn trả kết quả món đã kiểm trong 24 giờ (cache).
- **Quyền riêng tư:**
  - Không ghi chữ người dùng dán vào log.
  - IP chỉ lưu dạng băm.
  - Chữ các trang đã đọc chỉ giữ 24 giờ.
  - Trang chia sẻ không hiện link gốc người dùng đã dán.
  - Hồ sơ, số đo, ngân sách chỉ lưu trong trình duyệt, gửi kèm từng câu hỏi cho trợ lý; server không lưu, không ghi log nội dung chat.
  - Module thử đồ (đang làm) xử lý ảnh trên máy người dùng, không gửi lên server.

## Trang quản trị

`/quan-tri` liệt kê các lượt kiểm gần đây, xem được nhật ký từng vòng của agent. Trang được bảo vệ bằng HTTP Basic: tên đăng nhập gì cũng được, mật khẩu là `ADMIN_SECRET` (không đặt thì dùng `CRON_SECRET`). Không có cả hai biến thì trang trả 404.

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
| `app/` | Trang (Next.js 16 App Router), `api/check` (POST bắt đầu / trả lời, SSE), `api/check/[id]` (xem lại), `r/[id]` (trang chia sẻ + ảnh xem trước), `quan-tri` (quản trị), `chia-se` (nhận link chia sẻ từ app khác), `manifest.ts` (cài như app) |
| `components/` | Giao diện: trang chủ, màn tiến trình, thẻ kết quả, màn lỗi; `tryon/` thuộc module thử đồ |
| `lib/agent/` | Vòng lặp agent, sổ bằng chứng, so khớp, luật dấu hiệu, kiểm chứng, prompt, chế độ tư vấn, câu hỏi gửi shop |
| `lib/tools/` | Công cụ: đọc link, Tiki API, tìm web, đọc trang (chặn địa chỉ nội bộ), danh sách nhà bán lẻ uy tín |
| `lib/llm/` | Lớp LLM không gắn nhà cung cấp (Groq / Anthropic / Gemini), chuyển model khi 429 / 503 |
| `lib/check/` | Chạy lượt kiểm nền, kho sự kiện, lưu Postgres, cache 24 giờ, bằng chứng cho thử đồ |
| `lib/limits/` | Giới hạn lượt, trần chi phí, ước tính chi phí |
| `lib/personal/` | Hồ sơ cá nhân lưu trên máy (hàm thuần) |
| `lib/ban-hang/`, `components/ban-hang/`, `app/ban-hang/`, `app/api/ban-hang/` | Kênh người bán: nhập dữ liệu sàn, lãi thật, thuế, tồn kho, đối soát, đăng sản phẩm, video, thu tiền, trợ lý AI người bán |
| `lib/watch/`, `lib/mail.ts` | Canh giá: chọn nơi canh, đọc lại giá, gửi email (Resend) |
| `lib/db/`, `drizzle/` | Schema Drizzle và migration |
| `eval/`, `lib/eval/`, `scripts/eval/` | Bộ đánh giá |
| `docs/` | PRD, kiến trúc, UX, đánh giá, kế hoạch, quyết định ([docs/README.md](docs/README.md)) |

Next.js 16 khác nhiều so với các bản cũ: đọc [AGENTS.md](AGENTS.md) trước khi viết route hay cache.

## Công nghệ, tài sản và công cụ đã dùng

**Công nghệ:** TypeScript, Next.js 16 (App Router, React 19), Tailwind CSS 4, PostgreSQL (Drizzle ORM), Server-Sent Events. Chạy trên Render (gói free), CI bằng GitHub Actions.

**Dịch vụ bên ngoài:**

| Dịch vụ | Dùng để | Bắt buộc? |
|---|---|---|
| Groq (`openai/gpt-oss-120b`, dự phòng `openai/gpt-oss-20b`, `qwen/qwen3.8-27b`) | Model viết kết luận, chọn công cụ | Có (hoặc Anthropic) |
| Tavily | Tìm web | Có |
| API công khai của Tiki | Đọc sản phẩm Tiki, tìm trên Tiki | Không cần key |
| Resend | Gửi email canh giá | Không |
| Web Speech API của trình duyệt | Nhập bằng giọng nói | Không, trình duyệt không hỗ trợ thì ẩn nút |

**Thư viện mã nguồn mở** (đủ danh sách và phiên bản trong `package.json`, `pnpm-lock.yaml`):

| Thư viện | Giấy phép | Dùng để |
|---|---|---|
| next, react, react-dom | MIT | Giao diện và server |
| tailwindcss | MIT | Giao diện |
| zod | MIT | Kiểm dữ liệu vào ra, schema công cụ cho model |
| drizzle-orm, drizzle-kit, postgres | Apache-2.0, MIT, Unlicense | Cơ sở dữ liệu |
| openai (SDK) | Apache-2.0 | Gọi Groq qua API tương thích OpenAI |
| @anthropic-ai/sdk | Apache-2.0 | Gọi Claude khi đặt `LLM_PROVIDER=anthropic` |
| jsqr | Apache-2.0 | Giải mã ảnh mã QR ngay trên trình duyệt (chế độ bảo vệ) |
| vitest, @electric-sql/pglite | MIT, Apache-2.0 | Kiểm thử (PGlite chạy Postgres trong bộ nhớ) |
| eslint, typescript | MIT, Apache-2.0 | Kiểm tra mã |

**Tài sản có sẵn:** giao diện dùng font Plus Jakarta Sans và JetBrains Mono (SIL Open Font License, nạp qua `next/font`); ảnh xem trước dùng Be Vietnam Pro (SIL OFL, `assets/fonts/OFL.txt`). Hệ thiết kế ở [DESIGN.md](DESIGN.md). Biểu tượng là SVG nội tuyến trong `components/icons.tsx`, không dùng thư viện biểu tượng. Không dùng logo hay giao diện của MoMo.

**Công cụ AI dùng khi làm dự án:** Claude Code (Anthropic) hỗ trợ viết mã, kiểm thử và tài liệu. Mọi thay đổi đi qua pull request, CI (lint, typecheck, test) và được xem lại trước khi merge. Model dùng khi app chạy ghi ở bảng dịch vụ phía trên.

## Đóng gói mã nguồn để nộp

```bash
git archive --format=zip -o TuTin.zip HEAD
```

Lệnh này chỉ lấy file đã commit, nên không kèm `.env.local`, `node_modules` hay `.next`. File khoảng 0,5 MB.

Chạy thử trên máy sạch (đã thử ngày 30/11/2026, Node 24, không có key nào):

```bash
unzip TuTin.zip -d TuTin && cd TuTin
corepack enable pnpm
pnpm install --frozen-lockfile
pnpm typecheck && pnpm lint && pnpm test   # không cần mạng, không cần key
pnpm build && pnpm start                   # mở được trang chủ; muốn kiểm món thật thì thêm key vào .env.local
```
