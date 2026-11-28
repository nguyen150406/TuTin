# Bộ đánh giá TuTin (SAA-14)

Kế hoạch và chỉ số: [docs/04-danh-gia.md](../docs/04-danh-gia.md). Chấm điểm: `lib/eval/score.ts`.

```bash
pnpm eval                      # tập dev, đọc key trong .env.local
pnpm eval --split holdout      # tập giữ lại – chỉ chạy ở mốc 02/12 và trước khi khóa slide
pnpm eval --only e01,e09       # vài món
pnpm eval --gap 0              # bỏ khoảng nghỉ giữa các món (mặc định 20 s khi dùng Groq free: 8K token/phút)
```

Báo cáo ghi vào `eval/reports/` (không commit): `<thời điểm>-<split>.json` (đủ kết quả, nhật ký từng vòng) và `.md` (bảng tóm tắt, chép vào slide khi cần). Mỗi lượt ≈ $0,01–0,03 theo giá trả phí (gói free: 0 đ nhưng tốn hạn mức token).

## Trạng thái (29/11)

9 món thật, **toàn bộ là nhãn nháp** (`needs_review: true`), cần người thứ hai duyệt:

| Đã có | Còn thiếu so với docs/04 mục 1 |
|---|---|
| 7 món chính hãng (Tiki Trading ×7: điện tử, mỹ phẩm, gia dụng), 1 Lazada, 1 Shopee | **≥ 5 món lừa đảo / review đáng ngờ** (≥ 3 thực phẩm chức năng quảng cáo chữa bệnh, ≥ 2 hàng nhái giá rẻ, ≥ 1 mỹ phẩm nghi giả) – lấy link thật trên Shopee / TikTok Shop bằng app (Chia sẻ → Sao chép liên kết) |
| | Thực phẩm chức năng chính hãng (Tiki chặn API tìm kiếm khi quét nhiều – thêm tay) |
| | Bẫy so khớp (`traps`): cùng tên khác dung tích / combo / phiên bản, vd e05 bán combo 2 chai |
| | 4 câu tư vấn (chế độ B chưa làm – SAA-33) |
| | Chia lại 20 dev / 10 holdout khi đủ 30 món |

## Thêm một món

```json
{
  "id": "e10",
  "input": "https://…",
  "category": "tpcn",
  "kind": "lua_dao",
  "expected_verdict": "dung_mua",
  "accept_verdicts": [],
  "expected_scam_codes": ["hua_chua_benh"],
  "answer": "Tên sản phẩm (khi link không cho đọc tên – TikTok rút gọn)",
  "split": "dev",
  "known_cheaper": [{ "seller": "…", "url": "…", "price_vnd": 0, "same_item": true }],
  "traps": [{ "url": "…", "same_item": false, "why": "bản 128GB, món gốc 256GB" }],
  "notes": "Vì sao kỳ vọng như vậy, kèm link chứng minh",
  "labeled_by": "B",
  "labeled_at": "2026-11-29"
}
```

- `kind`: `chinh_hang` (đo báo nhầm: không được `dung_mua` hay dấu hiệu nặng), `lua_dao` (đo bắt lừa đảo: cần ≥ 1 dấu hiệu nặng/vừa đúng mã), `khac`.
- `accept_verdicts`: kết luận khác cũng chấp nhận (vd hàng chính hãng nhưng giá cao: `nen_mua` hoặc `can_nhac`).
- `pnpm test` kiểm file này đúng mẫu.
