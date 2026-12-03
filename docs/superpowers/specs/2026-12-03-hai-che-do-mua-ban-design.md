# TuTin hai chế độ: Người mua · Người bán — thiết kế

Ngày: 03/12/2026 · Nhánh nền: `feat/ban-hang-tutin` (worktree `tutin-banhang`) · Trạng thái: đã duyệt 03/12

## 1. Mục đích

Bỏ sàn mô phỏng Chợ Mẫu. TuTin còn **một trang, hai chế độ**:

- **Người mua**: trước khi mua, dán link / tên / ảnh chụp màn hình → TuTin so giá ở nhiều nơi, lọc đánh giá ảo, phân tích sản phẩm và người bán, báo dấu hiệu lừa, rồi kết luận nên mua / cân nhắc / đừng mua. Phần suy luận do **agent (Gemini) làm**, code chỉ lấy dữ liệu, làm toán và chặn bịa.
- **Người bán**: Kênh người bán nhiều sàn của Cẩm Tú (đã có ở `/ban-hang`), hoàn thiện và làm đẹp.

Cả hai dùng chung một giao diện, bộ màu xanh dương "Xanh tin cậy" trong `DESIGN.md` (#0F2854 → #1C4D8D → #4988C4 → #BDE8F5, Plus Jakarta Sans, thẻ trắng bo tròn, bento, nút viên thuốc). Xanh lá / cam-đỏ chỉ dùng cho kết luận.

Lý do (theo lời người dùng): sàn giả lập không phải hướng muốn đi; muốn quay lại thế mạnh ban đầu là kiểm tra trước khi mua, "bớt dùng code lại dùng agent nhiều hơn", và gộp phần bán của Tú thành một sản phẩm thống nhất.

## 2. Mục tiêu / không làm / tuyệt đối tránh

**Mục tiêu**
- Một khung chung có công tắc **Người mua | Người bán**, chạy tốt trên điện thoại.
- Luồng người mua chạy end-to-end trên Gemini (gói free). Kết quả có nguồn cho mọi giá, link, số sao.
- 8 tính năng mới cho người mua (mục 5). Giữ 4 tính năng cũ: canh giá báo email, chia sẻ kết quả `/r/[id]`, người thân bảo vệ, thử đồ ảo.
- Phần bán: mọi tab chạy được, cùng giao diện, test xanh.

**Không làm**
- Không giỏ hàng / đặt hàng / đổi trả mô phỏng nữa.
- Không vượt chặn bot của sàn (Shopee, TikTok Shop, Tiki khi chặn). Đọc không được thì nói thẳng "không đọc được trang này".
- Không API trả phí mới. Không lưu ảnh chụp, câu hỏi tiếp hay hồ sơ cá nhân của người dùng trên server.

**Tuyệt đối tránh** (làm ra mà dính là hỏng)
- Giá, link, số sao, "shop Mall / chính hãng" không có trong dữ liệu công cụ trả về.
- Kết luận chắc nịch khi thiếu dữ liệu: phải về `chua_du_du_lieu` hoặc nói rõ phần nào thiếu.
- Một lượt kiểm tra > 60 giây không có gì hiện ra.
- Logo / màu MoMo trên giao diện.

## 3. Ràng buộc

- Next 16 (`cacheComponents`), pnpm, Postgres (Drizzle), deploy Render. Merge vào `main` là tự deploy, nên phải báo trước mỗi lần merge.
- Prod hiện chạy Groq (`render.yaml` ghim `LLM_PROVIDER: groq`). Chuyển prod sang Gemini cần sửa `render.yaml` và đặt `GEMINI_API_KEY` trên Render: **hỏi trước**. Code phải chạy được với cả Groq lẫn Gemini. Riêng đọc ảnh chỉ có khi dùng Gemini; dùng Groq thì ẩn nút.
- Gemini free: giới hạn lượt / phút theo project, Google được dùng nội dung để cải thiện sản phẩm. Phải ghi rõ trên giao diện chỗ nào gửi ảnh / chữ cho Google. Phần bán của Tú đã dùng `GEMINI_API_KEY` qua `@google/genai` (`lib/ban-hang/ai/gemini.ts`), nên dùng chung một khóa.
- Không đụng DB theo kiểu không đảo ngược được: bảng `cho_mau_*` để nguyên trong DB, chỉ bỏ code. Không viết migration DROP.
- Quy tắc an toàn của repo vẫn giữ: quét bí mật trước commit, không commit `.env*`, không commit `app/xem-truoc-ui`.

## 4. Cách làm đã chọn

Đã cân nhắc ba cách:
1. **Làm tiếp trên `feat/ban-hang-tutin` (đã chọn).** Nhánh này đã gộp phần bán của Tú với `main`, nên có sẵn agent kiểm tra cũ, công cụ, canh giá, người thân, thử đồ và chia sẻ. Việc còn lại là xóa Chợ Mẫu, rồi đổi bộ não và giao diện.
2. Lấy nhánh của Tú làm nền rồi chuyển phần mua sang: phải chuyển nhiều hơn, mà người dùng đã đánh giá DB của Tú không ổn.
3. Viết agent mua mới từ đầu: bỏ phí bộ công cụ lấy dữ liệu đang chạy tốt (tiki, tìm web, đọc trang, khớp sản phẩm).

Người dùng đã duyệt cách 1 ngày 03/12.

### 4.1 Bộ não người mua: agent làm suy luận, code làm dữ liệu + toán + chặn bịa

Hiện tại `lib/agent/runner.ts` chạy theo bước: code gom bằng chứng → model gọi thêm công cụ rồi nộp `submit_result` → code kiểm chứng. Quanh đó có khoảng 1.100 dòng luật quyết định nội dung kết luận. Chia lại như sau:

| Giữ ở code | Chuyển cho agent | Bỏ / thu nhỏ |
|---|---|---|
| Công cụ lấy dữ liệu (`lib/tools/*`, `tools.ts`), `ledger.ts` (sổ ghi mọi thứ công cụ trả về), timeout / cache 24h / hạn mức chi / rate limit, kiểm schema | Kết luận + lý do, ưu / nhược, "hợp với ai", câu hỏi nên hỏi người bán, đánh giá dấu hiệu lừa, gắn nhãn từng đánh giá đáng ngờ, nhận định người bán, hỏi lại khi tên mơ hồ (qua công cụ `ask_user`) | `vague.ts`, `facts.ts`, `seller-questions.ts`, phần lớn `advice.ts`. `scam-rules.ts` thôi làm "luật quyết định", chỉ còn là gợi ý đưa cho agent |
| **Lớp chặn bịa** (`verify.ts`, thu gọn lại): mọi URL / giá / số sao / số đánh giá / nhãn Mall trong kết quả phải khớp sổ `ledger`; sai thì bỏ trường đó và yêu cầu agent sửa một lần | | |
| Toán: điểm sau lọc, % giảm giá, chênh giá, tổng tiền | | |

Mô hình: chuỗi `smart` của Gemini (flash-lite → 3.8-flash → 4-hydrogen), `reasoning_effort: medium`. Gặp quá tải thì `RoutedLlm` chuyển sang model sau. Mục tiêu tối đa 4 lượt gọi model cho một lần kiểm tra thường.

### 4.2 Khung giao diện

- `AppShell` dùng chung: thanh trên có logo TuTin, công tắc **Người mua | Người bán** (segmented control, là link giữa `/` và `/ban-hang`) và vùng nội dung. Trên điện thoại công tắc nằm ngay dưới logo.
- `/` là trang người mua (thay storefront Chợ Mẫu). `/kiem-tra` chuyển hướng về `/`.
- `/ban-hang` là trang người bán. Bỏ header gradient kiểu TrustMart và link "← Trang người mua", vì công tắc đã thay.
- Phần bán đang dùng class kiểu TrustMart (`.tm .card / .btn-* / .chip / .input`). Cách rẻ nhất: **đổi CSS của các class đó sang token xanh dương** để 15 component của Tú tự đổi màu mà không phải viết lại, rồi sửa tay những chỗ còn lệch.

## 5. Tính năng người mua

Mỗi tính năng ghi: nguồn dữ liệu → agent làm gì → code làm gì → hiển thị. Chỗ nào dữ liệu mỏng thì nói thật trên giao diện.

**F1. Lọc đánh giá ảo**
- Dữ liệu:
  - Tiki: tối đa 20 đánh giá, kèm ngày, "đã mua", và số đánh giá theo ngày (`review_days`).
  - Sàn khác: chữ đánh giá trên trang nếu đọc được, cộng bài review độc lập (`REVIEW_DOMAINS`).
- Agent: nhận danh sách đánh giá có id, kèm gợi ý của code (trùng nguyên văn, dồn ngày, chưa mua). Trả về nhãn `{id, dang_ngo, ly_do}` cho từng đánh giá, cùng 2–3 ưu và 2–3 nhược mà người mua thật hay nhắc.
- Code: tính "điểm sau lọc" từ nhãn của agent (dưới 5 đánh giá thì không tính). Chặn: chỉ chấp nhận id có thật.
- Hiển thị: "Đọc N đánh giá · M đáng ngờ · còn X★ (gốc Y★)", kèm ưu / nhược có trích dẫn. Sàn không đọc được đánh giá thì ghi đúng như vậy.

**F2. Hỏi tiếp trên kết quả**
- `POST /api/check/[id]/hoi`: nhận `{question, history (≤6 lượt, client gửi)}`.
- Agent trả lời dựa trên kết quả và bằng chứng đã lưu, được gọi thêm tối đa 2 công cụ (`search_web` / `read_page`) khi thiếu, có trích nguồn.
- Bằng chứng (`checks.evidence`) hiện bị xóa sau 24 giờ. Quá hạn thì nút đổi thành "Kiểm tra lại".
- Lịch sử hỏi đáp chỉ lưu trên máy (localStorage theo id). Server không ghi câu hỏi.

**F3. So sánh 2–3 món**
- Ô nhập nhận 2–3 link / tên ("A vs B", hoặc nút "So sánh với món khác" trên kết quả).
- Chạy các lượt kiểm tra (dùng cache, độ sâu "nhanh"), sau đó một lượt agent dựng bảng: giá thấp nhất, thông số chính, điểm sau lọc, người bán, và kết luận "hợp với ai".
- Kết quả là chế độ mới `so_sanh` trong `lib/schema/check.ts`, chia sẻ được qua `/r/[id]`.

**F4. Dán ảnh chụp màn hình**
- Ảnh từ livestream, TikTok, Facebook, Zalo. Client nén ảnh (JPEG, ≤ 1 MB, cạnh dài ≤ 1600 px), gửi kèm `POST /api/check`.
- Gemini đọc ra `{tên sản phẩm, giá thấy trên ảnh, tên shop, nền tảng, chữ đáng ngờ như "chuyển khoản trước", STK, SĐT}`. Kết quả đó vào luồng kiểm tra như tên + đoạn chữ.
- Ảnh chỉ nằm trong bộ nhớ của request, không lưu, không ghi log. Giao diện ghi rõ: "Ảnh được gửi cho Google Gemini để đọc".
- Cần thêm phần nội dung ảnh vào kiểu `Message` của `lib/llm` (chỉ `GeminiClient` hỗ trợ, dùng data URI qua lớp tương thích OpenAI).

**F5. Cảnh báo giá gạch ảo**
- Bảng mới `price_points (product_key, store, price_vnd, list_price_vnd, seen_at)`. Ghi từ mọi lượt kiểm tra và mọi lần chạy canh giá. Mỗi khóa / ngày chỉ giữ một điểm.
- Code tính: % giảm theo giá gạch; giá gạch so với (a) giá cao nhất TuTin thấy trong 30 ngày và (b) giá ở các nhà bán lẻ khác. Giá gạch cao hơn cả hai quá 15% thì gắn cờ "giá gốc có thể bị đẩy lên".
- Agent: diễn giải bằng một câu.
- Hiển thị: biểu đồ nhỏ khi có ≥ 3 điểm, và câu thật thà "TuTin mới thấy giá món này N lần".

**F6. Tư vấn theo nhu cầu**
- Nâng chế độ `tu_van` có sẵn.
- Agent hỏi lại tối đa 2 câu bằng công cụ `ask_user` (ví dụ ngân sách, dùng để làm gì). Giao diện hiện câu hỏi kèm vài lựa chọn nhanh.
- Sau đó agent tìm và trả 3 lựa chọn có giá và link thật (qua lớp chặn bịa).
- Hồ sơ trên máy (`lib/personal/profile`) gửi kèm từng request nếu người dùng bật, server không lưu.

**F7. Shop chính hãng hay không**
- Dữ liệu:
  - Tiki: `seller.official` / `authentic`.
  - Sàn khác: chữ trên trang ("Mall", "LazMall", "Chính hãng", số năm, chính sách đổi trả).
  - Nhà bán lẻ lớn: `retailers.ts`.
- Agent: xếp loại shop là `mall_chinh_hang | nha_ban_le_lon | shop_thuong | khong_ro`, kèm lý do có trích dẫn.
- Chặn: không có chữ chứng minh trong sổ thì không được ghi "Mall / chính hãng".

**F8. Tổng tiền thật**
- Agent trích phí ship, ngưỡng freeship và voucher **nếu trang có ghi**.
- Code cộng ra "ước tính phải trả" và xếp danh sách nơi bán theo số này khi có. Chỗ không có thì ghi "chưa thấy phí ship".
- Dữ liệu này mỏng: phí ship phụ thuộc địa chỉ, nhiều trang không hiện. Làm cuối, và chấp nhận chỉ một phần nơi bán có số.

**Giữ từ bản cũ**: canh giá (`lib/watch`, email), chia sẻ `/r/[id]` và ảnh OG, người thân (`lib/family`), thử đồ ảo (`components/tryon`, ảnh chỉ ở trên máy). Tất cả chuyển vào khung mới và đổi giao diện sang xanh dương nếu còn lệch.

## 6. Người bán

- Giữ toàn bộ tab: Trợ lý AI, Tổng quan, Lãi thật & thuế, Sản phẩm theo sàn, Tồn kho & nhập hàng, Thu tiền, Đăng sản phẩm, Video quảng cáo, Đối soát, Nhập dữ liệu.
- "Hoàn thiện":
  1. Chạy hết test của `lib/ban-hang`.
  2. Đi tay từng tab với tài khoản demo, sửa chỗ lỗi hoặc trống.
  3. Đổi giao diện sang xanh dương.
  4. Chữ MoMo theo mục 8: giữ tên phương thức thanh toán, bỏ logo/màu, đổi "Vay Nhanh MoMo" → "Vay vốn nhanh".
- Không đổi tên bảng DB hay tên biến nội bộ có chữ `momo` (đổi thì phải migration). Chỉ đổi chữ người dùng nhìn thấy.

## 7. Thứ tự làm (mỗi giai đoạn chạy được, báo trước khi merge)

1. **Nền**: xóa Chợ Mẫu và trợ lý luật (`lib/cho-mau`, `lib/assistant`, `components/cho-mau`, `components/assistant`, các trang `/sp /gio-hang /thanh-toan /don /shop /yeu-thich /ngan-sach /ho-so`, `/api/cho-mau/*`, `/api/tro-ly`). Gỡ phần phụ thuộc trong `lib/check/service.ts`, `lib/agents/after-sales.ts`, `lib/agents/types.ts`, `lib/schema/check.ts`, `lib/ui/*`. Thêm `AppShell` + công tắc, đưa người mua về `/`. Mang phần Gemini của PR #50 (`lib/llm/gemini.ts`…) sang. Test xanh.
2. **Người bán**: đổi giao diện, xử lý MoMo, sửa lỗi các tab.
3. **Bộ não agent-first**: cắt luật (4.1), lớp chặn bịa, F1 lọc đánh giá, F7 loại shop, công cụ `ask_user`. Chạy thật trên Gemini, so với bộ đánh giá cũ trong `lib/eval`.
4. **F2 hỏi tiếp + F4 dán ảnh.**
5. **F5 giá gạch + F8 tổng tiền.**
6. **F3 so sánh + F6 tư vấn.**

## 8. Người dùng đã quyết (03/12)

- **Chữ MoMo trong phần bán**: giữ tên "MoMo" như tên một phương thức thanh toán (tab "Thu tiền MoMo" là tích hợp thật cổng thanh toán MoMo, môi trường thử `test-payment.momo.vn`), **không logo, không màu hồng MoMo**. "Vay Nhanh MoMo" (chỉ là nút mở trang giới thiệu, chưa kết nối) đổi thành "Vay vốn nhanh".
- **Chuyển prod sang Gemini** (sửa `render.yaml` + đặt khóa trên Render): vẫn hỏi lại lúc merge giai đoạn 1.

## 9. Để người làm tự quyết (đã ghi là quyết định của Claude)

- Tên file, cách chia component, tên route API mới (`/api/check/[id]/hoi`).
- Ngưỡng 15% cho giá gạch, số đánh giá tối thiểu (5), giới hạn ảnh 1 MB, tối đa 4 lượt model. Chỉnh được sau khi chạy thật.
- Giữ hay bỏ `lib/personal/budget|spend|size` (chỉ Chợ Mẫu dùng): giữ cái nào F6 hoặc thử đồ còn dùng, bỏ phần còn lại.
- Có giữ chế độ "bảo vệ" multi-agent (`lib/agents`: thanh toán, sau mua, gia đình) hay không: giữ, chỉ gỡ phần gắn với đơn Chợ Mẫu.
