# 08 · Vận hành (DevOps) – TuTin

> Phiên bản 1.1 · 28/11/2026 (chuyển hosting sang Render free, D28) · Người giữ: A
> Trả lời: code đi từ nhánh tới production thế nào, Jira tự cập nhật ra sao, bí mật để đâu, lỗi khi giám khảo đang chấm thì làm gì.

## 1. Luồng tổng thể

```
nhánh saa-<số>-...  ──push──►  PR  ──CI xanh + 1 người duyệt──►  main  ──CI xanh──►  Render (bản giám khảo dùng)
   │ Jira: In Progress        │ Jira: In Review                 │ Jira: Done
```

- **Chỉ một môi trường** (D28): gói free của Render cho mỗi workspace đúng một Postgres free, nên không tách staging / production. `main` chính là bản chạy thật.
- Render tự deploy mỗi lần `main` đổi, **chỉ sau khi CI xanh**. Vì vậy chỉ merge vào `main` khi đã chạy thử trên máy. Từ 12:00 ngày 02/12 (khóa tính năng) chỉ merge bản sửa lỗi.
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
- Test trong CI **không gọi API thật** (LLM, Tavily, Tiki, Resend): dùng dữ liệu mẫu đúng schema ở 02.
- Biến môi trường được kiểm bằng Zod lúc khởi động; CI đặt `SKIP_ENV_VALIDATION=1` khi build.

**Bảo vệ nhánh `main`** (bật sau khi SAA-12 xong, không bật trước để còn đẩy tài liệu): Settings → Branches → Add rule cho `main`: bắt buộc PR, bắt buộc check `ci` xanh, 1 người duyệt, cấm force-push. Nếu GitHub báo cần gói Pro cho repo private thì giữ thành quy ước của đội.

## 4. CD (Render, gói free)

Toàn bộ cấu hình nằm trong `render.yaml` (Blueprint): một web service `tutin` + Postgres `tutin-db`, cùng vùng Singapore.

**Tạo lần đầu (chủ repo, làm một lần):** render.com → đăng nhập bằng GitHub → **New → Blueprint** → cho Render quyền đọc repo `TuTin` → chọn nhánh `main` → điền `GROQ_API_KEY`, `SEARCH_API_KEY`, `JUDGE_CODES` khi được hỏi (để trống được, thêm sau) → **Apply**. Render tự tạo DB, gắn `DATABASE_URL`, sinh `CRON_SECRET`, build và cấp địa chỉ `https://tutin-xxxx.onrender.com`.

| Mục | Cách làm trên Render free |
|---|---|
| Deploy | `autoDeployTrigger: checksPass`: `main` đổi và CI xanh thì tự deploy |
| Build / chạy | `corepack enable pnpm && pnpm install --frozen-lockfile && pnpm build`, rồi `next start` (Next tự đọc `PORT`). Node 24 theo `.node-version` |
| Health check | `GET /api/health` → `{ok, db: true \| false \| "khong_cau_hinh", commit}`; bản mới không qua health check thì không thay bản đang chạy. DB lỗi vẫn trả 200 (app chạy tiếp bằng bộ nhớ) – xem `db` |
| Migration DB | Tự chạy khi server khởi động (`instrumentation.ts`), log `db_migrated` / `db_migrate_failed`. Đổi schema: sửa `lib/db/schema.ts` → `pnpm db:generate` → commit thư mục `drizzle/` |
| `APP_URL` | Không cần đặt: lấy từ `RENDER_EXTERNAL_URL`. Đặt khi có tên miền riêng |
| Migration | Gói free **không có** Pre-deploy command → khi SAA-13 thêm `db:migrate`, đổi `startCommand` thành chạy migration rồi mới `next start`. Migration chỉ được **thêm** (cột / bảng), không xóa hay đổi tên trong tuần thi để luôn quay lại bản cũ được |
| Cron | Gói free **không có** cron job → workflow GitHub Actions theo lịch gọi `POST $APP_URL/api/cron/watches` (6 giờ / lần) với header `Authorization: Bearer $CRON_SECRET`. Đã có: `.github/workflows/dinh-ky.yml` – cần secret `CRON_SECRET` và variable `APP_URL` trong GitHub (Settings → Secrets and variables → Actions); thiếu thì job bỏ qua. Lịch của GitHub có thể trễ 5–15 phút, chấp nhận được cho canh giá |
| Tên miền + email | Gắn tên miền riêng vào service (free vẫn được); thêm DNS của Resend (SPF, DKIM), chờ xác minh trước 01/12 (Q6). Gói free chặn cổng SMTP, nên gửi email qua **API** Resend, không qua SMTP |
| Quay lại bản cũ | Dashboard → service → Events / Deploys → bản trước → Rollback. Gói free chỉ quay về được **2 bản gần nhất**. Sau đó sửa trên `main` như bình thường |
| CLI (không bắt buộc) | `render login` (mở trình duyệt), `render blueprints validate` để kiểm `render.yaml` |

**Giới hạn gói free phải nhớ:**
- **Ngủ sau 15 phút không có request**, lần mở sau mất khoảng 1 phút. Cách chống: uptime monitor gọi `/api/health` mỗi 5 phút (mục 6), vừa báo sập vừa giữ app thức. Một service thức cả tháng tốn khoảng 744 giờ, vẫn dưới hạn 750 giờ free mỗi workspace, nên **không tạo thêm service free nào khác** trong cùng workspace.
- **Postgres free hết hạn 30 ngày sau khi tạo** (thêm 14 ngày gia hạn rồi bị xóa), 1 GB, **không sao lưu tự động**. Tạo ngày 28/11 thì hết hạn khoảng 28/12, sau ngày thi 11/12.
- Render có thể khởi động lại service free bất cứ lúc nào; file ghi trên đĩa mất khi deploy / ngủ (app không ghi file, mọi thứ ở Postgres).
- Không có shell trên Dashboard; xem log ở tab Logs.
- Nếu gần ngày chấm thấy ngủ / chậm gây rủi ro: nâng riêng web service lên gói Starter (7 USD/tháng, không ngủ). Đây là việc tốn tiền, chủ tài khoản quyết.

## 5. Biến môi trường và bí mật

Bí mật chỉ nằm ở Render (service `tutin` → Environment) và GitHub Secrets. `.env.example` liệt kê đủ tên, không có giá trị. Đổi biến trên Render thì service tự deploy lại.

| Biến | Dùng cho | Render | GitHub |
|---|---|---|---|
| `DATABASE_URL` | Postgres | ✓ (Blueprint tự gắn) | |
| `LLM_PROVIDER`, `LLM_MODEL`, `LLM_EFFORT`, `LLM_FALLBACK_MODEL` | Chọn nhà cung cấp / model / độ sâu không cần sửa code (02 mục 4) | ✓ | ✓ (cho eval) |
| `GROQ_API_KEY` | Agent khi `LLM_PROVIDER=groq` | ✓ | ✓ (chỉ cho eval, key riêng) |
| `ANTHROPIC_API_KEY` | Agent khi `LLM_PROVIDER=anthropic` | nếu dùng | nếu dùng |
| `GEMINI_API_KEY` | Agent khi `LLM_PROVIDER=gemini` (key ở aistudio.google.com/apikey). Gói free: hạn mức theo từng model, xem trong AI Studio; Google được dùng nội dung gói free để cải thiện sản phẩm | nếu dùng | nếu dùng |
| `SEARCH_PROVIDER`, `SEARCH_API_KEY` | Công cụ `search_web` (mặc định Tavily) | ✓ | ✓ (cho eval) |
| `APP_URL` | Link chia sẻ, email | tự lấy từ `RENDER_EXTERNAL_URL`; đặt khi có tên miền riêng | ✓ (biến, cho workflow cron) |
| `CRON_SECRET` | Bảo vệ API cron | ✓ (Blueprint tự sinh) | ✓ (chép từ Render, cho workflow cron) |
| `ADMIN_SECRET` | Mật khẩu trang `/quan-tri` (xem nhật ký từng lượt kiểm, SAA-49). Không đặt thì dùng `CRON_SECRET`; tên đăng nhập gõ gì cũng được | tùy chọn | |
| `RESEND_API_KEY`, `EMAIL_FROM` | Email canh giá (thiếu một trong hai → nút canh giá không hiện). `EMAIL_FROM` dạng `TuTin <canh-gia@ten-mien-da-xac-minh>`; chưa có tên miền thì dùng `onboarding@resend.dev` (chỉ gửi được tới email chủ tài khoản Resend). Đổi thì deploy lại (trang chủ đọc lúc build) | ✓ | |
| `JUDGE_CODES` | Mã `?code=` cho giám khảo | ✓ | |
| `DAILY_SPEND_CAP_USD` | Hạn mức chi mỗi ngày | `5`, nâng theo ngân sách | |
| `CHECKS_PER_IP_PER_DAY`, `CHECKS_PER_CODE_PER_DAY` | Lượt chạy agent mỗi ngày theo IP / mã giám khảo (02 mục 11) | `15` / `100` | |
| `TRYON_ENABLED` | Công tắc TryOn | `false`; bật khi module xong, quyết định cuối 02/12 | |
| `CASSO_LOOKUP_ENABLED`, `CASSO_ACCESS_TOKEN` | Tra tên người nhận (Casso VietQR) cho chế độ bảo vệ | `false` / trống; chỉ bật khi Casso xác nhận use case, token chỉ scope lookup (docs/10) | |
| `SCAM_PROVIDER_ENABLED` | Nguồn cảnh báo STK / SĐT của đối tác | `false` (chưa có đối tác → `NOT_AUTHORIZED`) | |
| `URL_REPUTATION_PROVIDER`, `GOOGLE_API_KEY` | Kiểm link nguy hiểm | `disabled`; `safe_browsing` chỉ phi thương mại, `web_risk` khi thương mại | |
| `SEARCH_MAX_CREDITS_PER_SESSION`, `SEARCH_MAX_ROUNDS` | Ngân sách Tavily mỗi lượt bảo vệ | `6`, `2` | |
| `SHOPEE_*`, `ACCESSTRADE_*` | Affiliate (nếu được duyệt) | tùy | |
| `JIRA_BASE_URL`, `JIRA_EMAIL`, `JIRA_API_TOKEN` | Mục 2.1 | | ✓ |

- Dùng **key LLM riêng** cho Render và cho eval trên GitHub (gói free của Groq tính giới hạn theo tổ chức, nên eval chạy cùng tổ chức sẽ ăn vào hạn mức của bản giám khảo dùng; nếu được thì tạo tổ chức riêng cho eval). Key trả phí thì đặt hạn mức chi trên trang nhà cung cấp.
- Lộ key → thu hồi ngay trên trang của nhà cung cấp, tạo key mới, cập nhật Render / GitHub. Không chỉ xóa khỏi git.

## 6. Giám sát

| Theo dõi | Cách làm | Báo cho ai |
|---|---|---|
| Sống / chết (và giữ app thức) | Uptime monitor miễn phí (vd UptimeRobot) gọi `/api/health` mỗi 5 phút | Email / điện thoại của cả hai |
| Lỗi | Log JSON một dòng mỗi sự kiện (`check_id`, bước, thời gian, lỗi) → xem ở tab Logs của Render | — |
| Độ trễ, chi phí | Bảng `checks` (`duration_ms`, `rounds`, `tokens_in/out`) + `usage_daily` (lượt, token, lượt tìm kiếm, `cost_usd` ước tính); log `check_done` có `cost_usd`, `limited`. Một truy vấn SQL xem p50 / p90 và tiền mỗi ngày | Xem mỗi tối trong tuần thi |
| Tiền API | Hạn mức chi trên Console + `DAILY_SPEND_CAP_USD` | Console gửi email khi gần chạm |

Không thêm Sentry hay công cụ giám sát riêng trong MVP: log Render + bảng `checks` là đủ cho 2 người và ít thứ phải cấu hình.

## 7. Sao lưu dữ liệu

- Postgres free **không có sao lưu tự động**. Trước mỗi lần merge vào `main` trong tuần thi và trước khi quay video: `pg_dump "<External Database URL>"` ra file (lấy URL ở trang `tutin-db` → Connect → External), lưu ngoài repo (không đưa lên git vì có email người dùng).
- Dữ liệu có thể mất mà không sao: cache kết quả, bằng chứng 24h. Dữ liệu cần giữ: `watches` (email + cam kết báo giá), các kết quả đã chia sẻ link.

## 8. Khi giám khảo đang chấm (04/12 – 11/12)

| Sự cố | Làm ngay |
|---|---|
| Trang không mở | Mở `/api/health` (lần đầu có thể chờ khoảng 1 phút nếu app đang ngủ); vẫn lỗi thì Render → Rollback bản trước; xem tab Logs |
| Agent chậm hoặc lỗi hàng loạt | Xem log có lỗi 429 (hết giới hạn tốc độ) không; hạ `LLM_EFFORT`, hoặc đổi `LLM_PROVIDER` / `LLM_MODEL` qua biến môi trường; kiểm trang trạng thái của nhà cung cấp; các ví dụ "Thử nhanh" vẫn trả từ cache |
| Hết tiền / chạm hạn mức | Nâng hạn mức trên Console và `DAILY_SPEND_CAP_USD`; trong lúc chờ, app tự trả kết quả đã lưu (`qua_tai`) |
| TryOn lỗi | Đặt `TRYON_ENABLED=false`, redeploy; phần lõi không bị ảnh hưởng |
| Nguồn dữ liệu (Tiki, trang bán lẻ) đổi cấu trúc | `read_page` tự lùi về đọc chữ trang; agent chọn nguồn khác qua `search_web`; ghi lỗi, sửa sau |

Mỗi ngày trong tuần chấm có một người trực (ghi tên trong nhóm chat), tối xem log + chi phí 5 phút.
