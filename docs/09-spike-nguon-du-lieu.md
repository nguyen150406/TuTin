# 09 · Spike nguồn dữ liệu (SAA-11) – TuTin

> Phiên bản 1.1 · 28/11/2026 (theo D29: LLM không gắn nhà cung cấp, tìm kiếm tự làm) · Người giữ: A
> Trả lời: mỗi nguồn lấy được gì, nhanh hay chậm, giới hạn ra sao; nguồn nào là chính, nguồn nào dự phòng.
> Chạy lại: `node scripts/spike/sources.mts` (danh sách link trong `scripts/spike/links.json`).

## 1. Cách thử

- 13 link thật: 3 Shopee, 2 Lazada, 2 Tiki, 1 TikTok Shop, 5 trang nhà bán lẻ lớn (Thế Giới Di Động, FPT Shop, CellphoneS, Điện Máy Xanh, Guardian).
- Gọi từ máy ở Việt Nam bằng `fetch` thường, User-Agent trình duyệt, **gọi tuần tự, nghỉ 1 giây**. Không vượt captcha, không gọi API nội bộ của sàn (đúng D5 và 02 mục 12).
- Mỗi link ghi: mã HTTP, thời gian, có bị chặn không, tên lấy từ URL, tên / giá / điểm lấy từ trang (thẻ `og:title`, dữ liệu `ld+json` loại `Product`, chữ trên trang).
- **Chưa thử được:** API tìm kiếm (Tavily) + LLM Groq (chưa có key, xem mục 4), API affiliate (SAA-10 chưa nộp đơn), link rút gọn từ app (chưa có link thật, xem mục 5).

## 2. Kết quả (28/11/2026)

| Nguồn | HTTP | Thời gian | Lấy được | Không lấy được |
|---|---|---|---|---|
| **Tiki** (endpoint công khai `/api/v2/products`, `/api/v2/reviews`) | 200 | ~0,3 s mỗi lệnh | Tên, giá, giá gốc, điểm, số review, **người bán** (vd Tiki Trading), số đã bán, nhãn chính hãng, **review có ngày và cờ "đã mua"** | — |
| **Shopee**, link dạng `/Ten-san-pham-i.<shop>.<item>` | 200 | ~0,1–0,2 s | Mã shop + mã sản phẩm, **tên từ URL** (đúng, có dấu) | Trang chỉ có khung JS: không có tên, giá, điểm |
| **Shopee**, link dạng `/product/<shop>/<item>` | 200 | ~0,1 s | Mã shop + mã sản phẩm | **Không có tên** → phải hỏi người dùng |
| **Lazada** `/products/<slug>-i<id>.html` | 200 | ~0,3–0,5 s | Tên chuẩn (`ld+json`), thương hiệu, danh mục, mô tả, **giá** (`pdt_price` trong dữ liệu trang), nhãn LazMall | Điểm, số đánh giá, tên người bán. Tên từ URL không dấu |
| **TikTok Shop** | 200 nhưng trang "Security Check" | ~0,1 s | — | **Bị chặn hoàn toàn**. Tên chỉ có nếu nằm sẵn trong link (chờ link thật, mục 5) |
| Thế Giới Di Động | 200 | ~0,2 s | Tên, giá trong chữ trên trang | Không có `ld+json`; giá phải lấy theo vị trí (trang có cả sản phẩm gợi ý) |
| FPT Shop | 200 | ~0,2 s | Tên, **giá, điểm, số đánh giá** (`ld+json`) | — |
| CellphoneS | 200 | 0,1–2 s | Tên, **giá, điểm, số đánh giá** (`ld+json`) | — |
| Điện Máy Xanh | 200 | ~0,3 s | Tên, **giá, điểm, số đánh giá** (`ld+json`) | — |
| Guardian | 403 "Just a moment…" | ~0,2 s | — | **Bị Cloudflare chặn** |

Ghi chú:
- Lần chạy đầu, Thế Giới Di Động và Điện Máy Xanh lỗi kết nối một lần rồi chạy lại được ngay. Script đã thêm một lần thử lại.
- Cùng sản phẩm Redmi Buds 6 Play: Tiki 302.000 đ (Tiki Trading), FPT Shop 269.000 đ, CellphoneS 275.000 đ, Tiki shop khác 490.000 đ. Đúng loại "chỗ rẻ hơn, uy tín hơn" mà TuTin cần tìm.

## 3. Kết luận

**Link TikTok / Lazada lấy được tên không?** (câu hỏi của task)
- Lazada: **có**, tên chuẩn từ trang, kèm giá.
- TikTok: **không** đọc được trang. Mặc định sự kiện `ask` hỏi tên sản phẩm. Nếu link chia sẻ từ app có sẵn tên thì lấy từ đó (cần kiểm bằng link thật).
- Shopee: **có** với link dạng thường (tên nằm trong URL), **không** với link dạng `/product/<shop>/<item>`.

**Nguồn chính và dự phòng:**

| Việc | Nguồn chính | Dự phòng |
|---|---|---|
| Hiểu món người dùng dán | `parse_link`: tên từ URL (Shopee, Tiki, Lazada) + `ld+json` / `og:title` khi trang đọc được (Lazada, nhà bán lẻ) | Hỏi người dùng (`ask`): TikTok, Shopee `/product/…`, link không nhận ra |
| Giá + review trên sàn | Tiki API (chỉ khi link là Tiki hoặc tìm thấy trên Tiki) | Shopee / TikTok qua affiliate khi được duyệt (SAA-17, 18, Backlog) |
| Chỗ bán khác, uy tín hơn | `search_web` (Tavily, lọc tên miền tier 1–2) tìm trang nhà bán lẻ lớn → `read_page` lấy giá | Tiki search (`/api/v2/products?q=`) |
| Đọc giá trên trang nhà bán lẻ | `ld+json` `Product` (FPT Shop, CellphoneS, Điện Máy Xanh: có giá + điểm) | Chữ trên trang (Thế Giới Di Động); trang bị chặn (Guardian) thì bỏ, không đoán |

**Đã chốt (D29, D30, đã sửa 02 mục 4 và 7):**
1. **Công cụ của mình `read_page(url)`** (chạy trên server): tải trang, có `ld+json` thì trả tên / giá / điểm, không có thì trả chữ trang đã làm sạch. Lý do:
   - Nhanh (0,2–0,5 s).
   - Giá là dữ liệu có cấu trúc, qua thẳng bước kiểm chứng giá (02 mục 6).
   - Đọc được cả giá nằm trong dữ liệu trang (Lazada `pdt_price`).
   - Model nào cũng dùng được (D29), không cần `web_fetch` của Anthropic.
2. **Bỏ Guardian khỏi danh sách đọc trang**, chỉ dùng kết quả tìm kiếm có link, hoặc thay bằng nhà bán lẻ mỹ phẩm khác đọc được. Hasaki và Long Châu: trang tìm kiếm trả 403 / 404, trang sản phẩm chưa thử.
3. **Shopee không đọc trang.** Chỉ lấy mã + tên từ URL; số liệu trên Shopee để trống cho tới khi có affiliate. Đúng D15: demo không phụ thuộc affiliate.

## 4. Việc còn lại trước khi đóng SAA-11

| Việc | Cần gì | Ai |
|---|---|---|
| Đo Tavily trên 5 món: tìm ra trang nhà bán lẻ tier 1–2 nào, mất bao lâu, tốn bao nhiêu lượt | `SEARCH_API_KEY` (Tavily, miễn phí 1.000 lượt/tháng) trong `.env.local` (không dán vào chat) | A |
| Đo Groq free: số token một lượt kiểm, thời gian, có đụng giới hạn token mỗi phút không | `GROQ_API_KEY` trong `.env.local`. Làm cùng SAA-22 khi có vòng agent | A |
| Thử link rút gọn: `s.shopee.vn`, `vt.tiktok.com`, `s.lazada.vn`, `ti.ki` | 3–5 link chia sẻ thật từ app điện thoại | Bất kỳ ai |
| Affiliate Shopee / Accesstrade | Nộp đơn SAA-10 (đang To Do) | PM |

## 5. Link rút gọn (chờ link thật)

`parse_link` sẽ mở link rút gọn bằng cách đi theo chuyển hướng (`redirect: follow`) rồi đọc URL cuối như bảng trên. Điều cần kiểm bằng link thật:
- `vt.tiktok.com` chuyển tới URL nào, URL đó có sẵn tên sản phẩm không.
- `s.shopee.vn` chuyển tới dạng có tên (`-i.<shop>.<item>`) hay dạng `/product/…`.
