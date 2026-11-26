# 08 · Vận hành (DevOps) – TuTin

> Phiên bản 1.0 · 26/11/2026 · Người giữ: A
> Trả lời: code đi từ nhánh tới production thế nào, Jira tự cập nhật ra sao, bí mật để đâu, lỗi khi giám khảo đang chấm thì làm gì.

## 1. Luồng tổng thể

```
nhánh saa-<số>-...  ──push──►  PR  ──CI xanh + 1 người duyệt──►  main  ──Railway──►  staging
   │ Jira: In Progress        │ Jira: In Review                 │ Jira: Done
                                                                 └─ git push origin main:production ──►  production
```

- **staging** tự deploy mỗi lần `main` đổi (chỉ sau khi CI xanh).
- **production** chỉ deploy khi đẩy `main` sang nhánh `production` (fast-forward). Từ 12:00 ngày 02/12 (khóa tính năng) chỉ đẩy bản sửa lỗi.
- Hai người duyệt chéo: A duyệt PR của B và ngược lại. PR chỉ sửa tài liệu thì tự merge được.

## 2. Liên kết GitHub ↔ Jira

### 2.1 Tự chuyển trạng thái (đã có trong repo)

`.github/workflows/jira-sync.yml` + `.github/scripts/jira-transition.sh`:

| Sự kiện trên GitHub | Trạng thái Jira |
|---|---|
| Tạo nhánh có `saa-<số>` trong tên | **In Progress** |
| Mở PR (không phải draft), hoặc draft chuyển sang "Ready for review" | **In Review** |
| PR được merge | **Done** |

- Key lấy từ tên nhánh và tiêu đề PR (`SAA-15`, `saa-15` đều được; một PR có thể đóng nhiều task).
- Chỉ chuyển tới, không kéo lùi (task đã Done không bị về In Review).
- **Vì sao "mở PR" chứ không phải "commit" mới sang In Review:** commit đầu tiên xảy ra ngay sau khi tạo nhánh, nên nếu dùng commit thì task gần như nhảy thẳng sang In Review và cột In Progress vô nghĩa. Muốn đẩy code sớm mà chưa cần duyệt thì mở **draft PR**, task vẫn ở In Progress.
- Thiếu secret thì workflow chỉ cảnh báo, không đỏ.

**Việc cần làm một lần (chủ repo / chủ Jira):**
1. Trên board Jira SAA: thêm cột **In Review** giữa In Progress và Done (Board → dấu `+` cạnh cột cuối). Hiện project chỉ có To Do / In Progress / Done.
2. Tạo API token Jira: id.atlassian.com → Security → API tokens. Dùng tài khoản có quyền chuyển trạng thái trong SAA.
3. Thêm 3 secret vào repo (Settings → Secrets and variables → Actions, hoặc `gh secret set <TÊN>` rồi dán giá trị khi được hỏi):
   - `JIRA_BASE_URL` = `https://nguyentd06.atlassian.net`
   - `JIRA_EMAIL` = email của tài khoản tạo token
   - `JIRA_API_TOKEN` = token vừa tạo
4. Thử: tạo nhánh `saa-12-khoi-tao-repo` → SAA-12 phải sang In Progress trong khoảng 30 giây.

### 2.2 Hiện nhánh / commit / PR trong Jira (khuyên cài)

Cài app **GitHub for Jira** (miễn phí, của Atlassian): Jira → Apps → Explore more apps → "GitHub for Jira" → kết nối tài khoản GitHub, chọn repo `TuTin`. Sau đó mỗi task có khung **Development** hiện nhánh, commit, PR, trạng thái build; có nút "Create branch" ngay trong task.

App này chỉ hiển thị; việc chuyển trạng thái vẫn do workflow ở 2.1 làm. Không bật thêm Jira Automation cho cùng 3 sự kiện để tránh chuyển hai lần. (Jira Automation cũng làm được, nhưng gói Free giới hạn số lượt chạy rule mỗi tháng, còn GitHub Actions thì không phụ thuộc gói Jira.)

## 3. CI

| Workflow | Khi nào | Làm gì |
|---|---|---|
| `ci.yml` | Mọi PR, mỗi lần push `main` | `pnpm install --frozen-lockfile` → lint → typecheck → Vitest → build. Chưa có `package.json` thì bỏ qua và vẫn xanh |
| `eval.yml` | Bấm tay (Actions → eval → Run) | Chạy `pnpm eval --split dev|holdout`, tải báo cáo lên artifact. Tốn tiền API nên không tự chạy |
| `jira-sync.yml` | Tạo nhánh, mở / merge PR | Mục 2.1 |

Quy ước cho SAA-12 để CI chạy được:
- `package.json` có `"packageManager": "pnpm@<phiên bản>"` và các script `lint`, `typecheck` (`tsc --noEmit`), `test` (`vitest run`), `build`, `eval`, `db:migrate`.
- Test trong CI **không gọi API thật** (Claude, Tiki, Resend): dùng dữ liệu mẫu đúng schema ở 02.
- Biến môi trường được kiểm bằng Zod lúc khởi động; CI đặt `SKIP_ENV_VALIDATION=1` khi build.

**Bảo vệ nhánh `main`** (bật sau khi SAA-12 xong, không bật trước để còn đẩy tài liệu): Settings → Branches → Add rule cho `main`: bắt buộc PR, bắt buộc check `ci` xanh, 1 người duyệt, cấm force-push. Nếu GitHub báo cần gói Pro cho repo private thì giữ thành quy ước của đội.

## 4. CD (Railway)

| Môi trường | Nhánh | Deploy | Database |
|---|---|---|---|
| staging | `main` | Tự động, bật **Wait for CI** để chỉ deploy khi CI xanh | Postgres riêng của staging |
| production | `production` | Khi đẩy `git push origin main:production` | Postgres riêng của production |

- **Migration:** đặt Pre-deploy command = `pnpm db:migrate` (Drizzle). Migration chỉ được **thêm** (thêm cột / bảng), không xóa hay đổi tên cột trong tuần thi để luôn quay lại bản cũ được.
- **Health check:** `GET /api/health` trả 200 khi kết nối được DB; đặt làm healthcheck path trên Railway để bản lỗi không thay bản đang chạy.
- **Cron:** service cron trên Railway gọi `POST /api/cron/watches` mỗi 6 giờ và cron làm nóng cache "Thử nhanh" mỗi ngày, header `Authorization: Bearer $CRON_SECRET`.
- **Tên miền + email:** gắn tên miền vào service production; thêm bản ghi DNS của Resend (SPF, DKIM) và chờ xác minh trước 01/12 (Q6).
- **Quay lại bản cũ:** Railway → Deployments → bản trước → Redeploy (khoảng 1 phút). Sau đó sửa trên `main` như bình thường.

## 5. Biến môi trường và bí mật

Bí mật chỉ nằm ở Railway Variables (theo từng môi trường) và GitHub Secrets. `.env.example` liệt kê đủ tên, không có giá trị. Bảng dưới là đề xuất; SAA-12 chốt tên cuối cùng và cập nhật bảng này.

| Biến | Dùng cho | staging | production | GitHub |
|---|---|---|---|---|
| `DATABASE_URL` | Postgres | ✓ (tự cấp) | ✓ (tự cấp) | |
| `ANTHROPIC_API_KEY` | Agent | ✓ key riêng | ✓ key riêng | ✓ (chỉ cho eval) |
| `APP_URL` | Link chia sẻ, email | ✓ | ✓ | |
| `CRON_SECRET` | Bảo vệ API cron | ✓ | ✓ | |
| `RESEND_API_KEY`, `EMAIL_FROM` | Email canh giá | ✓ | ✓ | |
| `JUDGE_CODES` | Mã `?code=` cho giám khảo | ✓ | ✓ | |
| `DAILY_SPEND_CAP_USD` | Hạn mức chi mỗi ngày | thấp | theo ngân sách | |
| `TRYON_ENABLED` | Công tắc TryOn | `true` | theo quyết định 02/12 | |
| `CLAUDE_EFFORT`, `CLAUDE_FAST_MODE` | Chỉnh độ sâu / bật fast mode không cần sửa code (02 mục 3) | ✓ | ✓ | |
| `SHOPEE_*`, `ACCESSTRADE_*` | Affiliate (nếu được duyệt) | tùy | tùy | |
| `JIRA_BASE_URL`, `JIRA_EMAIL`, `JIRA_API_TOKEN` | Mục 2.1 | | | ✓ |

- Dùng **key Claude riêng** cho staging và production, mỗi key đặt hạn mức chi trên Console, để staging chạy eval không ăn hết tiền của production.
- Lộ key → thu hồi ngay trên trang của nhà cung cấp, tạo key mới, cập nhật Railway / GitHub. Không chỉ xóa khỏi git.

## 6. Giám sát

| Theo dõi | Cách làm | Báo cho ai |
|---|---|---|
| Sống / chết | Uptime monitor gọi `/api/health` mỗi 5 phút | Email / điện thoại của cả hai |
| Lỗi | Log JSON một dòng mỗi sự kiện (`check_id`, bước, thời gian, lỗi) → xem trên Railway Logs | — |
| Độ trễ, chi phí | Bảng `checks` (`duration_ms`, `cost_usd`) + `usage_daily`; một truy vấn SQL xem p50 / p90 và tiền mỗi ngày | Xem mỗi tối trong tuần thi |
| Tiền API | Hạn mức chi trên Console + `DAILY_SPEND_CAP_USD` | Console gửi email khi gần chạm |

Không thêm Sentry hay công cụ giám sát riêng trong MVP: log Railway + bảng `checks` là đủ cho 2 người và ít thứ phải cấu hình.

## 7. Sao lưu dữ liệu

- Trước mỗi lần deploy production trong tuần thi và trước khi quay video: `pg_dump` production ra file, lưu ngoài repo (không đưa lên git vì có email người dùng).
- Dữ liệu có thể mất mà không sao: cache kết quả, bằng chứng 24h. Dữ liệu cần giữ: `watches` (email + cam kết báo giá), các kết quả đã chia sẻ link.

## 8. Khi giám khảo đang chấm (04/12 – 11/12)

| Sự cố | Làm ngay |
|---|---|
| Trang không mở | Railway → Redeploy bản trước; kiểm `/api/health` |
| Agent chậm hoặc lỗi hàng loạt | Bật fast mode / hạ `effort` qua biến môi trường; kiểm trạng thái API Claude; các ví dụ "Thử nhanh" vẫn trả từ cache |
| Hết tiền / chạm hạn mức | Nâng hạn mức trên Console và `DAILY_SPEND_CAP_USD`; trong lúc chờ, app tự trả kết quả đã lưu (`qua_tai`) |
| TryOn lỗi | Đặt `TRYON_ENABLED=false`, redeploy; phần lõi không bị ảnh hưởng |
| Nguồn dữ liệu (Tiki, trang bán lẻ) đổi cấu trúc | Agent vẫn chạy bằng web_search / web_fetch; ghi lỗi, sửa sau |

Mỗi ngày trong tuần chấm có một người trực (ghi tên trong nhóm chat), tối xem log + chi phí 5 phút.
