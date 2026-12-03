# TuTin

Trợ lý AI cho mua bán online. Một trang có hai chế độ, đổi bằng công tắc **Người mua | Người bán** ở đầu trang.

Dự án dự thi MoMo Tech Contest 2026, chủ đề Trợ lý AI. Sàn mô phỏng Chợ Mẫu (bản trước) đã bỏ ngày 03/12/2026; link cũ chuyển về trang chủ.

> **Link chạy thật:** https://tutin-one.vercel.app. Giám khảo mở link có `?code=…` trong hướng dẫn: mã đúng thì trình duyệt giữ cookie 30 ngày, lượt dùng tính theo mã (100 lượt mỗi ngày) thay vì theo IP (15 lượt), và trang tự bỏ `code` khỏi thanh địa chỉ. Kênh người bán không cần mã.

## Người mua (`/`)

Menu trái chia ba nhóm (`lib/ui/buyer-nav.ts`). Bốn mục đầu cùng nằm ở trang chủ, đổi bằng `/?muc=tu-van`, `chuyen-tien`, `doi-tra`.

| Mục | Làm gì |
|---|---|
| Kiểm một món | Dán link, gõ tên món, gửi ảnh chụp màn hình (Gemini đọc ảnh) hoặc nói. TuTin so giá ở nhà bán lẻ uy tín, soi đánh giá và người bán, báo dấu hiệu lừa đảo, kết luận Nên mua / Cân nhắc / Đừng mua. Mọi giá, link, số sao đều có nguồn. Có kết quả rồi thì hỏi tiếp được về món đó |
| Tư vấn mua sắm | Nói cần mua gì, tầm giá bao nhiêu. TuTin chọn tối đa 3 món trên Tiki đã thẩm định, dùng hồ sơ trên máy nếu bạn bật, hiện "Size gợi ý cho bạn" |
| Trước khi chuyển tiền | Dán đoạn chat, thêm ảnh mã QR (giải mã ngay trên máy). Thông tin riêng bị che trước khi gửi model. TuTin soi dấu hiệu lừa trước khi bạn bấm chuyển |
| Đổi trả, khiếu nại | Kể đặt gì, nhận gì. TuTin chỉ ra chỗ lệch, tính hạn đổi trả khi biết ngày nhận và số ngày được đổi, soạn sẵn bản nháp khiếu nại để bạn tự gửi |
| Hồ sơ, Ngân sách | Số đo, sở thích, hạn mức tháng. Chỉ lưu trong trình duyệt |
| Đã kiểm | Các món đã kiểm khi đăng nhập tài khoản TuTin (email + mật khẩu) |

Kết quả có link riêng `/r/<id>` để gửi người thân qua Zalo, kèm ảnh xem trước tiếng Việt. Nút "Chữ lớn" ở đầu trang phóng to chữ.

## Cách TuTin kiểm tra một món

```
link ──► đọc link ──► gom bằng chứng (code) ──► luật dấu hiệu ──► model viết kết luận ──► kiểm chứng (code) ──► thẻ kết quả
          Tiki API     tìm giá ở nhà bán lẻ       hứa chữa bệnh,     (dùng công cụ nếu       bỏ câu không có
          / tên món    đọc trang, so khớp         chuyển khoản…      cần thêm dữ liệu)       nguồn, sửa giá sai
```

0. **Chọn độ sâu theo giá trị món** (`depthFor` trong `lib/agent/runner.ts`). Món dưới 200 nghìn kiểm nhanh (ít nhà bán lẻ, ít vòng), món từ 5 triệu kiểm kỹ hơn.
1. **Đọc link.** Tiki đọc qua API. Lazada và web nhà bán lẻ đọc trang. Shopee và TikTok Shop chặn đọc tự động, nên TuTin hỏi tên món một lần (docs/06, D30). Gõ tên không kèm link thì TuTin tìm theo tên. Gửi ảnh chụp màn hình thì Gemini đọc ảnh một lượt ra tên, giá, shop, câu đáng ngờ (`lib/agent/screenshot.ts`), rồi kiểm như gõ tên.
2. **Gom bằng chứng bằng code, chưa gọi model.** Tìm món ở các nhà bán lẻ lớn, đọc giá trên trang, so khớp "cùng một món" theo dung tích, phiên bản, combo (`lib/agent/match.ts`). Trang nào chặn hoặc quá chậm thì tạm bỏ qua trang đó và đọc nơi khác; không nơi nào đọc được giá thì tìm trên Tiki. Món từ 1 triệu thì tìm thêm review độc lập (Tinh tế, VOZ, báo) song song để model tóm tắt khen / chê, tốn thêm 1 lượt tìm.
3. **Luật dấu hiệu lừa đảo chạy bằng code** (`lib/agent/scam-rules.ts`). Dấu hiệu luật tìm ra luôn có trong kết quả, model không bỏ được. Có dấu hiệu nặng thì không bao giờ kết luận "Nên mua". Với link Tiki, code còn soi các đánh giá đọc được (lặp lại nguyên văn, chung chung, chưa xác nhận mua, dồn một ngày) và tính lại điểm sau khi bỏ đánh giá đáng ngờ (`lib/agent/review-check.ts`).
4. **Model viết kết luận** từ bằng chứng đã gom. Model được gọi thêm công cụ khi cần (tìm web, đọc trang, so khớp), có giới hạn số vòng và thời gian.
5. **Kiểm chứng bằng code** (`lib/agent/verify.ts`). Mọi URL phải nằm trong sổ bằng chứng. Giá phải khớp dữ liệu đọc được hoặc có trong chữ trang. "Uy tín" do server xếp hạng, không lấy từ lời model. Câu nào không qua thì bị bỏ, model được viết lại một lần.

Màn hình hiện từng bước theo thời gian thực (SSE). Đóng tab hay mất mạng thì lượt kiểm vẫn chạy trên server và kết quả hiện khi mở lại. Hỏi tiếp về món vừa kiểm (`lib/agent/followup.ts`) trả lời từ kết quả và bằng chứng 24 giờ của lượt đó, tìm / đọc thêm tối đa 2 lần, qua cùng lớp chặn bịa. Chi tiết: [docs/02-kien-truc.md](docs/02-kien-truc.md).

Chế độ tư vấn (`lib/agent/advice.ts`) dùng cùng các công cụ và cùng bước kiểm chứng. Model chỉ viết câu tìm và chọn trong danh sách Tiki mà code đã lọc theo ngân sách. Giá, người bán, nơi bán rẻ hơn và kết luận từng món đều do code lấy. Size gợi ý do code tính trên trình duyệt từ số đo trong hồ sơ (`lib/personal/size.ts`).

Trước khi chuyển tiền và Đổi trả chạy nhiều agent (`lib/agents/`, [docs/10-multi-agent.md](docs/10-multi-agent.md)). Code che thông tin riêng và giải mã nội dung mã QR (VietQR) trước mọi bước. Định tuyến bằng luật, câu mơ hồ mới hỏi model một lượt. Các agent thanh toán, sau mua, mua sắm, người thân chạy song song; code kiểm bằng chứng và áp chính sách rủi ro rồi mới ra phiếu kiểm. Chưa có key model thì các agent vẫn chạy bằng luật. TuTin không chuyển tiền, không chặn giao dịch, không tự gửi khiếu nại.

Workflow GitHub Actions `dinh-ky.yml` chạy mỗi 6 giờ: canh giá, làm nóng cache cho các ví dụ Thử nhanh, chia lại tồn kho cho các shop ở kênh người bán. Cần secret `CRON_SECRET` và variable `APP_URL` trong GitHub; thiếu thì job bỏ qua.

## Người bán (`/ban-hang`)

Không cần đăng ký: bấm "Dùng thử ngay với shop mẫu" để có một shop riêng ("Gốm Lam Hà – Bát Tràng"; dòng "Tài khoản mẫu khác" có "Minh Châu Home") với dữ liệu mẫu 90 ngày trên Shopee, TikTok Shop, Lazada, Tiki. Tài khoản dùng thử quá 7 ngày thì bị xóa. Shop thật thì đăng ký bằng email và mật khẩu.

| Mục | Làm gì |
|---|---|
| Việc hôm nay | Luật trong code quét số liệu cả 4 sàn, liệt kê việc cần làm kèm số tiền ảnh hưởng. Bấm "Giao trợ lý xử lý" là trợ lý tự làm (soạn thư khiếu nại, chia lại tồn kho, sửa giá…) |
| Tổng quan, Sản phẩm | Doanh thu, phí, lãi gộp từng sàn; kết quả bán của từng sản phẩm trên từng sàn |
| Lãi thật & đối soát | Lãi sau phí sàn, quảng cáo, chi phí, thuế ước tính (tham khảo); so từng dòng quyết toán với đơn và biểu phí để tìm khoản sàn trả thiếu |
| Kho & nguồn hàng | Tồn kho, phiếu nhập / xuất, nhà cung cấp, so giá nhập; chia hạn mức tồn kho giữa các sàn theo tốc độ bán |
| Thu tiền MoMo | Đơn bán ngoài sàn (Facebook, Zalo, tại chỗ): tạo mã QR thanh toán qua cổng thanh toán MoMo; khách trả xong thì đơn tự vào sổ và trừ tồn kho |
| Đăng sản phẩm & video | AI soạn tiêu đề, mô tả cho từng sàn từ ảnh sản phẩm, xuất file đăng hàng loạt; làm video quảng cáo ngắn (trình duyệt ghép hình, lồng tiếng, nhạc) |
| Nhập dữ liệu | Tải file đơn hàng, quyết toán, tồn kho xuất từ sàn (CSV, Excel). AI và luật từ khóa cùng ánh xạ cột, code kiểm trên chính dữ liệu file, người bán xem trước rồi mới lưu |

Khung trợ lý AI nhận lệnh bằng lời, kèm ảnh hoặc file. Gemini gọi công cụ đọc số liệu của shop và công cụ làm việc (tối đa 8 vòng); mọi con số do code tính. Thay đổi nào cũng ghi trước / sau và hoàn tác được. TuTin chưa có quyền ghi vào sàn: chia tồn kho hay soạn niêm yết xong thì người bán tải file lên sàn.

## Đánh giá

Bộ đánh giá gồm sản phẩm thật kèm kết quả kỳ vọng, chạy bằng `pnpm eval` ([eval/README.md](eval/README.md), cách đo ở [docs/04-danh-gia.md](docs/04-danh-gia.md)). Bộ hiện có 9 món, nhãn còn là nháp, chưa có người thứ hai duyệt. Vì bộ còn nhỏ, README không đưa số liệu độ chính xác.

## Chi phí, giới hạn, quyền riêng tư

- **Model:** code mặc định Groq `openai/gpt-oss-120b`. Bản chạy thật đặt `LLM_PROVIDER=gemini`, model `gemini-3.5-flash-lite`. Model báo 429 hoặc 503 thì thử model dự phòng cùng nhà cung cấp (Gemini: `gemini-3.8-flash`, rồi `gemini-4-hydrogen`), không tự chuyển sang nhà cung cấp khác. Đọc ảnh chụp màn hình chỉ bật khi dùng Gemini. Kênh người bán luôn dùng Gemini (`GEMINI_MODEL`); Gemini lỗi hoặc hết hạn mức thì trợ lý trả lời bằng mẫu từ số liệu của shop và báo chưa làm được việc được giao. Đổi nhà cung cấp chỉ cần sửa biến môi trường (`groq`, `gemini`, `anthropic`).
- **Báo cho người dùng:** ô nhập Kiểm một món và Tư vấn, ô gửi ảnh, form trước khi chuyển tiền và đổi trả, ô hỏi tiếp, trang hồ sơ và các trang AI của kênh người bán đều ghi rõ phần nào được gửi cho Google Gemini.
- **Giới hạn** (ngày tính theo giờ Việt Nam):
  - Kiểm một món, tư vấn, trước khi chuyển tiền, đổi trả tính chung: mỗi IP 15 lượt, mỗi mã giám khảo 100 lượt (`CHECKS_PER_IP_PER_DAY`, `CHECKS_PER_CODE_PER_DAY`). Lượt trả từ cache hoặc không gọi model thì được trả lại.
  - Hỏi tiếp: 30 câu mỗi IP, 200 câu mỗi mã.
  - Trần chi phí mỗi ngày `DAILY_SPEND_CAP_USD` (bản chạy thật: 5 USD), ước tính theo giá trả phí (`lib/limits/cost.ts`). Hết lượt hoặc chạm trần thì vẫn trả kết quả món đã kiểm trong 24 giờ (cache).
  - Kênh người bán: giới hạn theo IP cho từng thao tác tốn tài nguyên, ví dụ trợ lý 200 lệnh, tạo shop mẫu 20 lần mỗi ngày (`lib/ban-hang/http.ts`). Phần này không tính vào trần chi phí ở trên.
- **Quyền riêng tư:**
  - Không ghi chữ người dùng dán vào log. IP chỉ lưu dạng băm. Chữ các trang đã đọc chỉ giữ 24 giờ. Trang chia sẻ không hiện link gốc người dùng đã dán.
  - Trước khi chuyển tiền, đổi trả: OTP, mật khẩu, số thẻ, CCCD, số điện thoại, email, số tài khoản bị che bằng code trước khi gửi model, gửi tìm kiếm hay lưu DB (`lib/services/pii.ts`). Ảnh mã QR được giải mã trên trình duyệt (`lib/ui/qr-decode.ts`), chỉ chuỗi trong mã được gửi đi.
  - Ảnh chụp màn hình chỉ nằm trong bộ nhớ của lượt kiểm, không lưu, không ghi log; số tài khoản, số điện thoại đọc được trên ảnh bị che.
  - Hồ sơ, số đo chỉ lưu trong trình duyệt, chỉ gửi kèm câu tư vấn khi bạn bật cá nhân hóa; server không lưu. Ngân sách không rời trình duyệt. Câu hỏi tiếp không được lưu.
  - Kênh người bán: khi nhập file, cột tên, số điện thoại, địa chỉ người mua chỉ gửi tên cột cho Gemini, không gửi giá trị. Mật khẩu băm bằng scrypt.

## Tính năng cần thêm biến môi trường

Thiếu biến thì tính năng tự tắt, nút không hiện, phần còn lại vẫn chạy.

- Canh giá báo email và Người thân nhận cảnh báo: cần `RESEND_API_KEY`, `EMAIL_FROM`, `APP_URL` (canh giá cần thêm `DATABASE_URL`). Bản chạy thật chưa đặt các biến email nên hai tính năng này đang tắt.
- Thu tiền MoMo: cần `MOMO_PARTNER_CODE`, `MOMO_ACCESS_KEY`, `MOMO_SECRET_KEY`. Mặc định gọi môi trường thử nghiệm của MoMo (tiền không thật); thiếu khóa thì trang báo chưa bật.
- Tra tên người nhận (Casso), nguồn cảnh báo số tài khoản của đối tác, kiểm link nguy hiểm: mặc định tắt (`CASSO_LOOKUP_ENABLED`, `SCAM_PROVIDER_ENABLED`, `URL_REPUTATION_PROVIDER`) tới khi có quyền dùng đúng mục đích.
- Thử đồ ảo (`TRYON_ENABLED=false`, kể cả trên bản chạy thật): mới có chỗ giữ trong `components/tryon/`, chưa có tính năng.

## Trang quản trị

`/quan-tri` liệt kê các lượt kiểm gần đây, xem được nhật ký từng vòng của agent. Trang được bảo vệ bằng HTTP Basic: tên đăng nhập gì cũng được, mật khẩu là `ADMIN_SECRET` (không đặt thì dùng `CRON_SECRET`). Không có cả hai biến thì trang trả 404.

## Chạy trên máy

Cần Node 24 (`.node-version`) và pnpm (`corepack enable pnpm`).

```bash
pnpm install
cp .env.example .env.local   # điền key; để trống thì tính năng đó tắt
pnpm dev                     # http://localhost:3000
```

Không có key nào thì trang vẫn mở nhưng chưa kiểm món, chưa tư vấn được; Trước khi chuyển tiền và Đổi trả chạy bằng luật. Muốn chạy giống bản chạy thật: đặt `LLM_PROVIDER=gemini`, `GEMINI_API_KEY` (aistudio.google.com/apikey) và `SEARCH_API_KEY` (Tavily, miễn phí 1.000 lượt/tháng). Kênh người bán dùng cùng `GEMINI_API_KEY`. Dùng Groq thì giữ `LLM_PROVIDER=groq` và đặt `GROQ_API_KEY`; khi đó không đọc được ảnh chụp màn hình. Không có `DATABASE_URL` thì phần người mua giữ cache, link chia sẻ và bộ đếm lượt trong bộ nhớ (mất khi khởi động lại); phần người bán chạy `pnpm dev` dùng Postgres nhúng (PGlite) trong `.data/ban-hang`, còn chạy bản production (`pnpm start`) thì cần `DATABASE_URL`. Giải thích từng biến: `.env.example` và [docs/08-van-hanh.md](docs/08-van-hanh.md) mục 5.

| Lệnh | Việc |
|---|---|
| `pnpm lint` / `pnpm typecheck` / `pnpm test` | Kiểm tra giống CI (test không gọi mạng; DB chạy bằng PGlite) |
| `pnpm test:live` | Thử công cụ với mạng thật (Tiki, Tavily, trang bán lẻ). Cần key trong `.env.local`, không chạy trong CI |
| `pnpm build && pnpm start` | Chạy bản production |
| `pnpm eval [--split holdout] [--only e01]` | Chạy bộ đánh giá với model và mạng thật (tốn token), ghi `eval/reports/` |
| `pnpm db:generate` | Sinh migration SQL vào `drizzle/` sau khi sửa `lib/db/schema.ts`. Server tự áp migration khi khởi động |

Deploy: bản chạy thật ở Vercel, đưa lên bằng Vercel CLI từ bản `git archive` (không nối Git), dùng Postgres trên Render. Render (`render.yaml`) vẫn tự deploy từ `main` nhưng Google Gemini không cho gọi từ vùng máy chủ của Render, nên phần AI không chạy ở đó; chỉ là bản dự phòng. Quy trình nhánh, CI: [docs/08-van-hanh.md](docs/08-van-hanh.md).

## Cấu trúc mã nguồn

| Thư mục | Nội dung |
|---|---|
| `app/` | Trang (Next.js 16 App Router): trang chủ người mua, `ho-so`, `ngan-sach`, `nguoi-than`, `tai-khoan`, `r/[id]` (trang chia sẻ + ảnh xem trước), `quan-tri`, `chia-se` (nhận link chia sẻ từ app khác), `manifest.ts` (cài như app). API: `api/check` (SSE), `api/check/[id]/hoi` (hỏi tiếp), `api/cron`, `api/family`, `api/watch`, `api/health` |
| `components/` | Giao diện người mua: khung menu trái, các form, màn tiến trình, thẻ kết quả, `personal/` (hồ sơ, ngân sách); `icons.tsx`; `tryon/` (chỗ giữ) |
| `lib/agent/` | Vòng agent kiểm một món: sổ bằng chứng, so khớp, luật dấu hiệu, kiểm chứng, đọc ảnh, prompt, tư vấn, hỏi tiếp |
| `lib/agents/`, `lib/services/`, `data/` | Chế độ bảo vệ nhiều agent: orchestrator, agent thanh toán / sau mua / mua sắm / người thân, chính sách rủi ro; che PII, giải mã VietQR; kho mẫu lừa đảo và chính sách (JSON) |
| `lib/tools/` | Công cụ: đọc link, Tiki API, tìm web, đọc trang (chặn địa chỉ nội bộ), danh sách nhà bán lẻ uy tín |
| `lib/llm/` | Lớp LLM không gắn nhà cung cấp (Groq / Gemini / Anthropic), thử model dự phòng khi 429 / 503 |
| `lib/check/` | Chạy lượt kiểm nền, kho sự kiện, lưu Postgres, cache 24 giờ, bằng chứng cho hỏi tiếp |
| `lib/limits/`, `lib/judge.ts` | Giới hạn lượt, trần chi phí, ước tính chi phí, mã giám khảo |
| `lib/personal/`, `lib/ui/` | Hồ sơ, ngân sách, size (hàm thuần); logic giao diện: menu, trạng thái lượt kiểm, giải mã QR, lưu trên máy |
| `lib/account/`, `lib/family/`, `lib/watch/`, `lib/mail.ts` | Món đã kiểm của tài khoản; người thân nhận cảnh báo; canh giá; gửi email (Resend) |
| `lib/ban-hang/`, `components/ban-hang/`, `app/ban-hang/`, `app/api/ban-hang/` | Kênh người bán: nhập file sàn, lãi thật, thuế, đối soát, kho và nguồn hàng, chia tồn kho, niêm yết, video, thu tiền MoMo, trợ lý AI (`lib/ban-hang/ai/`), dữ liệu shop mẫu |
| `lib/db/`, `drizzle/` | Schema Drizzle và migration |
| `eval/`, `lib/eval/`, `scripts/eval/` | Bộ đánh giá |
| `docs/` | PRD, kiến trúc, UX, đánh giá, kế hoạch, quyết định, multi-agent, vận hành ([docs/README.md](docs/README.md)) |

Next.js 16 khác nhiều so với các bản cũ: đọc [AGENTS.md](AGENTS.md) trước khi viết route hay cache.

## Công nghệ, tài sản và công cụ đã dùng

**Công nghệ:** TypeScript, Next.js 16 (App Router, React 19), Tailwind CSS 4, PostgreSQL (Drizzle ORM), Server-Sent Events. Chạy trên Vercel, Postgres trên Render, CI và việc định kỳ bằng GitHub Actions.

**Dịch vụ bên ngoài:**

| Dịch vụ | Dùng để | Bắt buộc? |
|---|---|---|
| Google Gemini (`gemini-3.5-flash-lite`, dự phòng `gemini-3.8-flash`, `gemini-4-hydrogen`) | Model của bản chạy thật: kết luận, đọc ảnh, tư vấn, bảo vệ; toàn bộ AI kênh người bán (lồng tiếng `gemini-2.5-flash-preview-tts`, ảnh cảnh video `gemini-2.5-flash-image`) | Có, hoặc thay bằng Groq / Anthropic cho phần người mua |
| Groq (`openai/gpt-oss-120b`, dự phòng `openai/gpt-oss-20b`, `qwen/qwen3.8-27b`), Anthropic Claude | Thay Gemini cho phần người mua. Groq là mặc định trong code khi không đặt `LLM_PROVIDER` | Không |
| Tavily (hoặc Exa) | Tìm web | Có |
| API công khai của Tiki | Đọc sản phẩm Tiki, tìm trên Tiki | Không cần key |
| Resend | Email canh giá, người thân | Không (bản chạy thật chưa đặt) |
| Cổng thanh toán MoMo, môi trường thử nghiệm | Thu tiền đơn ngoài sàn ở kênh người bán | Không |
| Web Speech API của trình duyệt | Nhập bằng giọng nói | Không, trình duyệt không hỗ trợ thì ẩn nút |

**Thư viện mã nguồn mở** (đủ danh sách và phiên bản trong `package.json`, `pnpm-lock.yaml`):

| Thư viện | Giấy phép | Dùng để |
|---|---|---|
| next, react, react-dom | MIT | Giao diện và server |
| tailwindcss | MIT | Giao diện |
| zod | MIT | Kiểm dữ liệu vào ra, schema công cụ cho model |
| drizzle-orm, drizzle-kit, postgres | Apache-2.0, MIT, Unlicense | Cơ sở dữ liệu |
| openai (SDK) | Apache-2.0 | Gọi Groq và Gemini (người mua) qua API tương thích OpenAI |
| @google/genai | Apache-2.0 | Gọi Gemini cho kênh người bán |
| @anthropic-ai/sdk | Apache-2.0 | Gọi Claude khi đặt `LLM_PROVIDER=anthropic` |
| jsqr, qrcode | Apache-2.0, MIT | Giải mã ảnh mã QR ngay trên trình duyệt; vẽ mã QR thanh toán |
| papaparse, xlsx (SheetJS CE, tải từ cdn.sheetjs.com) | MIT, Apache-2.0 | Đọc file CSV / Excel của sàn, xuất file đăng hàng loạt |
| react-markdown, remark-gfm, lucide-react | MIT, MIT, ISC | Hiện câu trả lời của trợ lý người bán; biểu tượng ở kênh người bán |
| vitest, @electric-sql/pglite | MIT, Apache-2.0 | Kiểm thử (PGlite chạy Postgres trong bộ nhớ); PGlite còn làm DB nhúng khi chạy máy dev |
| eslint, typescript | MIT, Apache-2.0 | Kiểm tra mã |

**Tài sản có sẵn:** phần người mua dùng font Plus Jakarta Sans và JetBrains Mono, kênh người bán dùng Be Vietnam Pro (đều SIL Open Font License, nạp qua `next/font`); ảnh xem trước dùng Be Vietnam Pro đóng gói trong `assets/fonts` (kèm `OFL.txt`). Ảnh sản phẩm của shop mẫu gốm lấy từ kho ảnh mở (The Met Open Access CC0, Flickr qua Openverse CC0 / CC BY 2.0), tác giả và nguồn từng ảnh ghi ở `public/ban-hang/demo/gom/NGUON-ANH.md`. Hệ thiết kế ở [DESIGN.md](DESIGN.md). Biểu tượng phần người mua là SVG nội tuyến trong `components/icons.tsx`; kênh người bán dùng lucide-react. Không dùng logo hay giao diện của MoMo; mục Thu tiền MoMo chỉ gọi API cổng thanh toán của MoMo.

**Công cụ AI dùng khi làm dự án:** Claude Code (Anthropic) hỗ trợ viết mã, kiểm thử và tài liệu. Mọi thay đổi đi qua pull request, CI (lint, typecheck, test) và được xem lại trước khi merge. Model dùng khi app chạy ghi ở bảng dịch vụ phía trên.

## Đóng gói mã nguồn để nộp

```bash
git archive --format=zip -o TuTin.zip HEAD
```

Lệnh này chỉ lấy file đã commit, nên không kèm `.env.local`, `node_modules`, `.next` hay `.data`.

File khoảng 2,3 MB. Đã chạy thử trên máy sạch ngày 03/12/2026 (Node 24, pnpm 12, không có key nào): cài đặt, typecheck, lint, test (773 test) và build đều đạt; `pnpm start` mở được trang chủ và trang người bán.

```bash
unzip TuTin.zip -d TuTin && cd TuTin
corepack enable pnpm
pnpm install --frozen-lockfile
pnpm typecheck && pnpm lint && pnpm test   # không cần mạng, không cần key
pnpm build && pnpm start                   # mở được trang chủ; muốn kiểm món thật thì thêm key vào .env.local
```
