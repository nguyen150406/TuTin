---
name: promo-video
description: Tạo hoặc chỉnh video quảng bá TrustMart (MP4 ngang 16:9 hoặc dọc 9:16) bằng công cụ miễn phí chạy trên máy (Playwright quay app thật, Piper TTS lồng tiếng Việt, Remotion dựng video). Dùng khi người dùng muốn "tạo video quảng bá/giới thiệu/demo", "làm video TikTok/Reels", "đổi lời thoại/cảnh/giọng đọc" của video TrustMart.
---

# Video quảng bá TrustMart

Mọi thứ nằm trong `promo-video/`. Nguồn sự thật duy nhất là **`promo-video/storyboard.json`**; agent sửa file này rồi chạy lại pipeline, không sửa ảnh/âm thanh bằng tay.

## Pipeline

| Bước | Lệnh (chạy trong `promo-video/`) | Ra |
|---|---|---|
| 1. Quay app thật | `node scripts/capture.mjs [id...]` | `public/captures/*.png`, `public/captures.json` (kèm vùng focus) |
| 2. Lồng tiếng | `node scripts/voice.mjs [--engine=edge]` | `public/audio/*`, `public/voice.json` (thời lượng) |
| 3. Dựng video | `node scripts/render.mjs ngang\|doc\|ca-hai` | `out/trustmart-promo-16x9.mp4`, `out/trustmart-promo-9x16.mp4` |
| Cả 3 bước | `node scripts/make.mjs ngang [--skip-capture]` | |
| Xem nhanh 1 khung | `node scripts/render.mjs ngang --still=20` | `out/still-16x9-20s.png` |

Bước 1 cần app đang chạy (`npm run dev` ở `trustmart/`, web :5173, API :4000; kiểm tra bằng `curl -s -o /dev/null -w "%{http_code}" http://localhost:5173`). Nếu app chưa chạy, hỏi người dùng trước khi tự khởi động. Thời lượng mỗi cảnh tự tính theo giọng đọc, không cần chỉnh frame.

## Quy trình khi được yêu cầu làm video

1. Đọc `README.md` của trustmart và `storyboard.json` hiện tại để nắm tính năng và thông điệp.
2. Hỏi (nếu chưa rõ): đối tượng xem (người mua / người bán / ban giám khảo), độ dài, khung ngang hay dọc.
3. Viết/sửa kịch bản trong `storyboard.json`:
   - Cấu trúc gợi ý: vấn đề (hook) → giới thiệu → 3–6 cảnh tính năng → kêu gọi hành động. 30–60 giây.
   - Lời thoại mỗi cảnh 1–2 câu ngắn (~2,5 từ/giây với Piper). Viết số và tên riêng theo cách đọc (vd. "Trust and Safety" thay vì "Trust & Safety") vì TTS đọc nguyên văn.
   - `caption` (chữ trên đầu cảnh) ≤ 45 ký tự.
4. Thêm/sửa `captures` cho cảnh màn hình mới (xem schema dưới). Chạy `capture.mjs <id>` rồi **mở ảnh PNG ra xem** (Read) để chắc trang đã tải xong, không có lỗi, không bị popup che.
5. Chạy `voice.mjs`, rồi xuất 2–3 khung hình bằng `--still=` ở các cảnh quan trọng và xem trước khi render cả video.
6. Render, báo người dùng đường dẫn file MP4 đầy đủ, thời lượng, và các điểm cần họ nghe/xem lại (agent không nghe được âm thanh).

## Schema storyboard.json

- `scenes[]`: `id`, `type` (`title` | `logo` | `screen` | `cta`), `voiceover`, và:
  - `title`: `kicker`, `headline` (xuống dòng bằng `\n`), `sub`
  - `logo` / `cta`: `sub`
  - `screen`: `capture` (id trong `captures`), `caption`, `tag` (vd. "Người mua")
  - tùy chọn `minSeconds`
- `captures[]`: `id`, `url` (đường dẫn trong app), `role` (`buyer` | `shop` | `seller` | `admin`, tài khoản demo mật khẩu `Demo@12345`), `steps[]`, `focus` (chữ trên trang) hoặc `focusSelector` (selector Playwright), `fullPage` (mặc định true).
  - Bước: `{ "click": "Tên nút" }`, `{ "fill": ["#selector", "nội dung"] }`, `{ "waitText": "chữ" }`, `{ "waitGone": "chữ", "timeout": 90000 }`, `{ "wait": 1500 }`.
  - Camera sẽ zoom từ đầu trang tới khối chứa `focus` và khoanh sáng nó. Chọn focus là con số/cảnh báo "đắt" nhất của cảnh.
- `voice.engine`: `piper` (mặc định, open source, offline) hoặc `edge` (edge-tts, giọng tự nhiên hơn nhưng cần internet và gửi lời thoại lên Microsoft; chỉ dùng khi người dùng đồng ý). `piperLengthScale` > 1 để đọc chậm hơn.
- `music`: `null` hoặc `{ "file": "music.mp3", "volume": 0.12 }` (file đặt trong `public/`; chỉ dùng nhạc người dùng cung cấp hoặc có giấy phép rõ ràng).
- `brand`: màu lấy từ `client/tailwind.config.js`; `url` để trống nếu chưa có domain thật.

## Dữ liệu demo hữu ích

- Kiểm tra rủi ro CRITICAL (dụ chuyển khoản ngoài sàn): `/item/6b105ed25fe8725b34ffc530` (LST-0775). Các kịch bản khác: `server/data/seed/fraud_scenarios.json`.
- Trợ lý AI cho kết quả có thẻ sản phẩm với câu: "Tìm tai nghe Bluetooth dưới 1 triệu, pin tốt, dùng với iPhone." (cần Gemini key; nếu hết quota, ảnh sẽ chụp thông báo lỗi, phải xem lại ảnh).
- Kênh người bán: tài khoản `shop`; tab qua `?tab=overview|products|orders|reviews|reconcile|ai`. Quản trị: `admin`, `/admin`.

## Quy tắc

- Toàn bộ dữ liệu TrustMart là mô phỏng: giữ dòng `disclaimer` ở cảnh cuối, không viết lời thoại khẳng định số liệu thật, khách hàng thật, hay liên kết với sàn thật. ShopGo/MuaNhanh là sàn hư cấu.
- Không dùng logo, nhạc, hình ảnh của thương hiệu khác.
- Không commit `out/`, `public/audio`, `public/captures`, `voices/*.onnx` (đã có trong `.gitignore`).
