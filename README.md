# TrustMart — trợ lý mua sắm AI có kiểm chứng (MERN)

MongoDB + Express + React (Vite, TypeScript) + Node. Giao diện kiểu sàn TMDT (mỗi người bán × mỗi sản phẩm là một mục riêng), bảng màu navy/xanh dương.
**Toàn bộ dữ liệu là mô phỏng** (người bán, đánh giá, đơn hàng, thanh toán). Thanh toán không bao giờ chuyển tiền thật.

## Chạy local
Dự án dùng **MongoDB Atlas** cho cả local lẫn Vercel (cùng một database).
1. Tạo cluster miễn phí (M0) tại https://cloud.mongodb.com, tạo database user, thêm `0.0.0.0/0` vào Network Access.
2. Tạo tệp `trustmart/.env` (xem `.env.example`) với `MONGODB_URI=mongodb+srv://<user>:<password>@<cluster>.mongodb.net/`.
```bash
npm install
npm run db:check   # kiểm tra kết nối Atlas, báo lỗi thường gặp bằng tiếng Việt
npm run seed       # nạp dữ liệu mẫu (chỉ cần làm một lần)
npm run dev        # API :4000 + web :5173 (http://localhost:5173)
```
Tài khoản demo (mật khẩu `Demo@12345`): `buyer@` / `seller@` / `admin@trustmart.demo`.

Gian hàng demo cho **Kênh người bán**: `shop@trustmart.demo` (Minh Châu Tech & Home, SLR-900) — 24 sản phẩm có giá bán/giá vốn, tồn kho, lượt bán, mô tả, 20–40 đánh giá mỗi sản phẩm (đủ 1–5★), ~5.000 đơn trong 120 ngày với nhiều tình huống (bán chạy sắp hết, đã hết hàng, đang tăng, giảm/tồn nhiều, bán chậm, sản phẩm bị chê). Lịch sử tự "trượt" theo ngày hiện tại. Tạo lại: `npm run seed:shop -- --reset`.

### Kênh người bán (`/seller`) + AI
- Tổng quan (doanh thu/đơn/sản phẩm so với kỳ trước, biểu đồ 90 ngày, cảnh báo tồn kho, câu hỏi khách được AI chuyển cho shop), Sản phẩm & tồn kho (dự báo cần nhập theo 14/30/60/90 ngày, sửa giá/tồn kho, chi tiết sản phẩm), Đơn hàng, Đánh giá (lọc sao, phản hồi), Trợ lý AI.
- **Seller Copilot Agent**: tự gọi công cụ phân tích (`server/src/services/seller-analytics.js`) — dự báo nhập hàng từ lịch sử bán, chẩn đoán vì sao doanh thu tăng/giảm + kế hoạch tăng doanh thu, phân tích đánh giá, đơn hàng, giá đối thủ. Mọi con số do máy chủ tính.
- **Ảnh → niêm yết**: gửi ảnh trong chat hoặc nút "Tạo niêm yết từ ảnh" → AI soạn tiêu đề, mô tả, thuộc tính, hướng dẫn dùng; bộ kiểm tra cố định đánh dấu từ dễ bị sàn phạt (hàng nhái, liên hệ ngoài sàn, công dụng chữa bệnh, từ tuyệt đối…). Người bán sửa rồi bấm xác nhận mới đăng.
- **Customer Support Agent** (phía người mua): trả lời cách dùng/thông số/bảo hành/còn hàng/đơn hàng sau khi tra dữ liệu thật; câu khó tạo phiếu chuyển cho shop.
- Khi Gemini hết hạn mức/lỗi: trợ lý người bán và câu hỏi sản phẩm vẫn trả lời bằng "chế độ phân tích tự động" từ cùng số liệu.

### Đối soát tài chính nhiều sàn (`/seller?tab=reconcile`)
Tải file quyết toán CSV của các sàn → máy chủ khớp từng đơn với sổ đơn và biểu phí hợp đồng (`server/src/services/reconcile*.js`), phát hiện: đơn hoàn tất chưa được trả, hoa hồng/phí thanh toán/phí dịch vụ thu dư, phí ship trừ sai, tiền hàng khác sổ, đơn hủy/hoàn vẫn bị thu phí, thực nhận sai công thức, trùng dòng, đơn không có trong sổ, tiền về tài khoản thiếu. AI: nhận diện cột của file định dạng lạ (luôn được code kiểm chứng lại), tóm tắt bằng tiếng Việt, soạn thư khiếu nại; Trợ lý AI người bán trả lời "sàn nào trả thiếu", "vì sao đơn X bị trừ nhiều". ShopGo/MuaNhanh là **sàn hư cấu** minh họa định dạng; có 4 file mẫu (đã cài sẵn khoản lệch) tải ngay trong tab.

### Phân quyền 3 vai trò (chặn ở máy chủ, không chỉ ẩn nút)
| Vai trò | Được dùng | Bị chặn (HTTP 403 `ROLE_NOT_ALLOWED`) |
|---|---|---|
| Người mua (`buyer@`) | Trang mua sắm, giỏ hàng, đặt hàng, thanh toán mô phỏng, trả hàng, ngân sách, Bé Tín mua sắm | Kênh người bán, Quản trị |
| Người bán (`shop@`, `seller@`) | Chỉ Kênh người bán: sản phẩm/đơn/doanh thu/đánh giá/đối soát **của shop mình** + Trợ lý AI người bán | Giỏ hàng, đặt hàng, trả hàng, trợ lý mua sắm, Quản trị; trang mua sắm chuyển về `/seller` |
| Quản trị (`admin@`) | Chỉ trang Quản trị: An toàn sàn, dữ liệu, nhật ký AI; widget AI = Trust & Safety Agent | Mua hàng, Kênh người bán; trang mua sắm chuyển về `/admin` |

### An toàn sàn — Trust & Safety Agent (`/admin`, tab mặc định)
Agent **tự quét toàn sàn** (khi khởi động, theo lịch `FRAUD_SCAN_INTERVAL_MINUTES`, Vercel Cron mỗi ngày 08:00, hoặc nút **Quét ngay**) và báo cáo cho quản trị viên.
- **Bộ phát hiện (code, `server/src/services/fraud-detect.js`)**: tự mua đẩy lượt bán (nhiều tài khoản chung SĐT, đánh giá mẫu), kéo khách ra ngoài sàn, lách phí qua phí ship, giảm giá ảo (nâng giá trước sale), nghi hàng giả, nhận tiền không giao, nhiều shop cùng chủ/lách lệnh khóa (hash SĐT/STK), người mua lạm dụng hoàn tiền (dùng lại ảnh bằng chứng), thao túng đánh giá. Mỗi ca có tín hiệu, mã bằng chứng, **thiệt hại ước tính (VND)**.
- **Ca (`FraudCase`)**: mới / nặng thêm / tái diễn / hết tín hiệu giữa các lượt quét; quyết định "báo nhầm" của admin được giữ trừ khi ca nặng hơn.
- **Agent (AI)** đọc ca qua công cụ chỉ-đọc, gộp vụ việc, xếp ưu tiên, viết báo cáo, trả lời câu hỏi. Không có khóa/hết quota → báo cáo tự động từ cùng dữ liệu.
- **Hành động** (ẩn niêm yết, giữ tiền, yêu cầu KYC, tạm ngưng shop + shop liên kết, chặn trả hàng, báo nhầm): agent chỉ đề xuất; admin bấm và xác nhận; ghi `AuditLog`.
- **Fraud lab** (`server/src/seed/fraud-lab.js`, `npm run seed:fraud -- --reset`): 9 shop/2 người mua gian lận + 7 trường hợp "trông đáng ngờ nhưng vô hại" có đáp án → trang hiển thị độ phủ/độ chính xác. Ngưỡng được thiết kế cùng bộ dữ liệu này nên con số trên dữ liệu thật sẽ thấp hơn.
- Biến môi trường: `CRON_SECRET`, `FRAUD_SCAN_INTERVAL_MINUTES`, `FRAUD_ALERT_WEBHOOK_URL`, `PLATFORM_FEE_RATE`, `GEMINI_API_KEYS_ADMIN` (xem `.env.example`).

### Nhiều khóa API theo chức năng
`GEMINI_API_KEYS_BUYER`, `_SELLER`, `_LISTING`, `_SUPPORT` (mỗi biến 1 khóa hoặc danh sách cách nhau dấu phẩy) + tùy chọn `GEMINI_MODEL_<CHỨC_NĂNG>`. Mỗi chức năng có nhóm khóa riêng; khóa bị 429/hết hạn mức được tạm nghỉ và chuyển ngay sang khóa kế tiếp. Trạng thái (khóa đã che): `GET /api/v1/admin/ai-pools`. Lưu ý: hạn mức Gemini tính theo **dự án Google Cloud**, nên các khóa cùng một dự án vẫn dùng chung hạn mức.

AI chat cần `GEMINI_API_KEY` (xem `.env.example`). Không có key thì chat báo "chưa cấu hình"; mọi chức năng còn lại, gồm nút **Kiểm tra rủi ro**, vẫn chạy.

## Lệnh
| Lệnh | Việc |
|---|---|
| `npm run dev` | chạy cả API và web |
| `npm test` | test backend (vitest; tự dùng MongoDB tạm trong bộ nhớ, không đụng tới Atlas) |
| `npm run typecheck` / `npm run build` | kiểm tra kiểu / build production |
| `npm run db:check` | kiểm tra `MONGODB_URI` kết nối được |
| `npm run seed` (`-- --reset`) | nạp lại dữ liệu mẫu vào DB trong `MONGODB_URI` |
| `npm run seed:generate` | sinh lại file seed trong `server/data/seed` (tất định) |

## Kiến trúc
- `server/src/ai/` — Orchestrator + 4 agent (Shopping, Fraud & Trust, Finance, Payment & Checkout) dùng **một** model Gemini; function calling với danh sách tool cố định, vòng lặp có giới hạn (`AI_MAX_TOOL_ROUNDS`), log token/độ trễ/lỗi, lỗi phân biệt (quota / timeout / chưa cấu hình / output sai).
- `server/src/services/risk.js` — chỉ số rủi ro xác định bằng mã (không phải xác suất), kèm mã bằng chứng; LLM chỉ giải thích.
- `server/src/services/orders.js` — tạo đơn cần token xác nhận gắn với đúng giỏ và tổng tiền, idempotency key, giữ/hoàn tồn kho nguyên tử, thanh toán mô phỏng chống xử lý trùng. **AI không thể tự tạo đơn hay thanh toán.**
- Review/mô tả của bên thứ ba bị coi là dữ liệu không tin cậy: lọc prompt-injection trước khi tới model.

### Trợ lý TuTin (phía người mua)
Khung chat Bé Tín và trang Trợ lý hỏi **TuTin** trước: bộ luật của repo TuTin chạy ngay trong máy chủ (không gọi model, ≈ vài chục ms). Câu TuTin chưa lo được (câu lạ, kiểm link ngoài sàn) mới chuyển cho các agent Gemini như cũ.
- `server/src/tutin/engine.mjs` — engine TuTin đóng gói sẵn (file sinh ra, đừng sửa tay). Đổi luật thì sửa ở repo TuTin rồi chạy `node scripts/build-tutin-engine.mjs /đường/dẫn/TuTin`.
- `server/src/tutin/catalog.js` — đưa 781 món Chợ Mẫu vào MongoDB lúc khởi động (`CM-<id>`, shop hư cấu `CM-SHOP-…`, 7 danh mục mới); chạy lại không nhân bản. Tắt bằng `TUTIN_CATALOG=off`.
- `server/src/tutin/bridge.js` + `POST /api/v1/tutin/chat` — đọc giỏ, đơn, ngân sách tháng thật của người dùng; đổi câu trả lời về đường dẫn / quy trình TrustMart: trả hàng dùng đúng `previewReturn` (thẻ xác nhận có ô ảnh), soi tin nhắn đòi chuyển tiền bằng luật (che số tài khoản trước), "món này có đáng mua không" dùng báo cáo rủi ro của TrustMart, chính sách là chính sách TrustMart.
- `client/src/tutin/` — vẽ các khối trả lời (giỏ soạn theo ngân sách, gợi ý size, phiếu đặt hàng, đơn, ngân sách, so sánh…) và làm việc bằng API TrustMart khi người dùng bấm. Việc đảo ngược được (thêm giỏ, sửa giỏ, mở trang) làm ngay; đặt đơn, trả hàng, chuyển tiền luôn chờ người dùng xác nhận.
- Giỏ và đơn có thêm phân loại (size / màu): chọn ở trang sản phẩm, đổi trong giỏ, lưu vào đơn; thiếu phân loại thì chưa thanh toán được.
- Số đo cơ thể và hạn mức từng danh mục chỉ lưu trên máy người dùng (localStorage), gửi kèm từng lượt; máy chủ không lưu, không ghi log nội dung tin nhắn.

## Nguồn dữ liệu
- Sản phẩm thật từ **DummyJSON** (API dữ liệu mẫu công khai, dùng cho nguyên mẫu; giá đổi USD→VND tỉ giá 25.000) — kèm ảnh.
- Nhóm DummyJSON không có (máy lọc không khí, bàn phím/chuột, tai nghe/loa, đồ thú cưng…): sản phẩm thương hiệu hư cấu, ảnh minh họa loại hàng từ **Wikimedia Commons** (CC BY / CC BY-SA / CC0), tác giả và giấy phép hiển thị trên trang sản phẩm.
- Người bán, đánh giá (1–5★ đa dạng), đơn hàng lịch sử, tình huống rủi ro: tự sinh bằng `server/src/seed/` (seed cố định). Nguồn + SHA-256: `server/data/seed/sources_manifest.csv`, trang Quản trị.
- Hàng **Chợ Mẫu** (781 món, đi kèm trợ lý TuTin): dữ liệu sản phẩm công khai lấy từ Tiki ngày 03/12/2026 (tên, giá lúc lấy, ảnh qua CDN Tiki có ghi nguồn, phân loại, vài đánh giá đã bỏ tên người viết). Người bán thật không xuất hiện: mỗi món gán một shop hư cấu. Ngoài phần này không thu thập dữ liệu từ Shopee/Lazada/Tiki.
- Lấy lại dữ liệu/ảnh của nhóm DummyJSON/Wikimedia: `node server/scripts/fetch-real-data.mjs` rồi `node server/scripts/curate-images.mjs`.

## Deploy
Xem [docs/DEPLOY.md](docs/DEPLOY.md) (Vercel + MongoDB Atlas).

## Giới hạn đã biết
- Chưa chạy AI với Gemini thật (chưa có key); test AI dùng provider giả lập. Model mặc định `gemini-3.8-flash` lấy từ spec, cần xác nhận key của bạn gọi được.
- Số niêm yết (~790) vượt mức 350–500 của spec vì mỗi sản phẩm phải có ≥ 2 người bán (6 sản phẩm kịch bản "không có niêm yết so sánh" là ngoại lệ có chủ đích).
- Chưa có test E2E trình duyệt và test frontend tự động; luồng UI mới được duyệt thủ công một phần.
