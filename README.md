# TuTin

Agent đứng về phía người mua: dán link sản phẩm (Shopee, TikTok Shop, Lazada, Tiki) hoặc hỏi một câu, TuTin tự tìm trên các sàn và web chính hãng, đọc review thật, rồi cho biết **có nên mua không, mua ở đâu rẻ mà uy tín, có món nào tốt hơn không**, và canh giá giúp bạn.

Dự án dự thi MoMo Tech Contest 2026 (chủ đề: Trợ lý AI, Chống lừa đảo).

## Tài liệu

Bắt đầu từ [docs/README.md](docs/README.md). Phạm vi MVP: [docs/01-PRD-MVP-scope.md](docs/01-PRD-MVP-scope.md).

## Chạy trên máy

Cần Node ≥ 24 và pnpm (`corepack enable pnpm`).

```bash
pnpm install
cp .env.example .env.local   # điền key nếu có; để trống thì tính năng đó tắt
pnpm dev                     # http://localhost:3000
```

| Lệnh | Việc |
|---|---|
| `pnpm lint` / `pnpm typecheck` / `pnpm test` | Kiểm tra giống CI |
| `pnpm test:live` | Thử công cụ với mạng thật (Tiki, Tavily, trang bán lẻ); cần key trong `.env.local`, không chạy trong CI |
| `pnpm build && pnpm start` | Chạy bản production |
| `pnpm eval [--split holdout] [--only e01]` | Chạy bộ đánh giá agent với model + mạng thật (tốn token), ghi `eval/reports/` – xem [eval/README.md](eval/README.md) |
| `pnpm db:generate` | Sinh migration SQL vào `drizzle/` sau khi sửa `lib/db/schema.ts` (server tự áp khi khởi động). Không có `DATABASE_URL` thì app vẫn chạy, chỉ mất cache 24h và lịch sử |

Next.js 16 có thay đổi lớn so với các bản cũ: đọc [AGENTS.md](AGENTS.md) và tài liệu trong `node_modules/next/dist/docs/` trước khi viết route / cache.

Quy trình nhánh, CI, deploy: [docs/08-van-hanh.md](docs/08-van-hanh.md). Backlog: Jira project `SAA`.
