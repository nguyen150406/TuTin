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

## Nguồn dữ liệu
- Sản phẩm thật từ **DummyJSON** (API dữ liệu mẫu công khai, dùng cho nguyên mẫu; giá đổi USD→VND tỉ giá 25.000) — kèm ảnh.
- Nhóm DummyJSON không có (máy lọc không khí, bàn phím/chuột, tai nghe/loa, đồ thú cưng…): sản phẩm thương hiệu hư cấu, ảnh minh họa loại hàng từ **Wikimedia Commons** (CC BY / CC BY-SA / CC0), tác giả và giấy phép hiển thị trên trang sản phẩm.
- Người bán, đánh giá (1–5★ đa dạng), đơn hàng lịch sử, tình huống rủi ro: tự sinh bằng `server/src/seed/` (seed cố định). Nguồn + SHA-256: `server/data/seed/sources_manifest.csv`, trang Quản trị.
- Không thu thập dữ liệu từ Shopee/Lazada/Tiki. Lấy lại dữ liệu/ảnh: `node server/scripts/fetch-real-data.mjs` rồi `node server/scripts/curate-images.mjs`.

## Deploy
Xem [docs/DEPLOY.md](docs/DEPLOY.md) (Vercel + MongoDB Atlas).

## Giới hạn đã biết
- Chưa chạy AI với Gemini thật (chưa có key); test AI dùng provider giả lập. Model mặc định `gemini-3.8-flash` lấy từ spec, cần xác nhận key của bạn gọi được.
- Số niêm yết (~790) vượt mức 350–500 của spec vì mỗi sản phẩm phải có ≥ 2 người bán (6 sản phẩm kịch bản "không có niêm yết so sánh" là ngoại lệ có chủ đích).
- Chưa có test E2E trình duyệt và test frontend tự động; luồng UI mới được duyệt thủ công một phần.
