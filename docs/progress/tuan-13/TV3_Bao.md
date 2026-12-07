# Tuần 13 – TV3 (Bảo): staging chạy `dev`, xác minh, diễn tập lỗi, số liệu vận hành

Vai trò: cloud, IaC, CI. Staging đã chạy (ECS + ALB sau CloudFront, #165); tuần này biến nó thành **bằng chứng** cho slide.

## Hạn chót

| Hạn | Việc |
|---|---|
| **T4 2/12, 23:00** | M1: chạy Deploy Staging từ `dev`; bật lại `push: [dev]` (L4); rebase #164; `terraform apply` thay đổi L1 |
| **T5 3/12, 08:00** | Gửi URL staging và 4 tài khoản demo cho TV2, TV4 (M2); bật assistant `desired_count = 1` |
| **T5 3/12, 21:00** | M3: PR `docs/staging-verify` |
| T5 3/12 | M4: thao tác diễn tập lỗi cùng TV4 |
| **T6 4/12** | M5: `api_min_tasks = 2` trong lúc TV4 đo; dừng một task lượt B |
| **T6 4/12, 18:00** | M10: gửi TV1 nội dung câu 6, 8, 10, 11 |
| **T7 5/12, 21:00** | M7: PR `docs/slo-dashboard-cost-2` |
| **T2 7/12, tối** | M12: tắt staging |

<a id="m1"></a>
## M1 – Staging chạy code của `dev`

Sau #165: Deploy Staging với ref `dev`. Vì `sub` OIDC đã cho `ref:refs/heads/dev`, chạy tay được ngay. Sau một lần xanh, thêm lại
`push: branches: [dev]` trong `deploy-staging.yml` (L4, PR nhỏ). Kiểm `/api/v1/health` trả SHA của `dev`.

`terraform plan` sau khi kéo `dev` sẽ có thay đổi L1 (bucket tài liệu sang SSE-KMS, CORS chỉ `PUT`). Chỉ 2 resource đổi tại chỗ, không tạo lại bucket; `apply` rồi tải lên một tài liệu, kiểm `aws s3api head-object` trả `ServerSideEncryption: aws:kms`. Ghi ảnh vào M3.

<a id="m3"></a>
## M3 – Xác minh trên staging

Mỗi dòng một ảnh, ghi vào `deploy.md` mục 5 của UC tương ứng và cột trạng thái của `staging-readiness.md`:

| Mục | Cách kiểm | Ảnh cần có |
|---|---|---|
| AC-8.5.4 Cognito MFA | Đăng nhập staging bằng tài khoản demo: lần đầu quét QR, lần sau nhập mã, mã sai bị từ chối | 2 ảnh; sửa AC-8.5.4 và SRS FR-8.5 sang "Đạt" |
| F1 email SES | Tạo đơn, quản lý duyệt; hộp thư đã xác minh trong SES sandbox nhận email | Ảnh hộp thư; nhớ xác minh địa chỉ người nhận trước |
| F5 IP trong audit | Một thao tác từ máy mình, mở `/audit`: cột IP là IP công khai của mình, không phải IP của CloudFront/ALB | Ảnh dòng audit (`TRUST_PROXY=2`) |
| F7 X-Ray | Một request tạo đơn: bản đồ X-Ray có API → queue → notification | Ảnh service map |
| F3 file hồ sơ | Tải lên, tải xuống một file hồ sơ | Ảnh |
| F4 trợ lý | Hỏi một câu có trong tài liệu: có trích dẫn, `fallback = false` | Ảnh |

<a id="m4"></a>
## M4 – Diễn tập lỗi (N6)

TV3 thao tác, TV4 bấm giờ, chụp ảnh, ghi Đạt/Không đạt theo [SRS 6.14](../../requirements/SRS.md#614-kịch-bản-lỗi-và-cách-chịu-lỗi):

| Ca | Thao tác | Mong đợi |
|---|---|---|
| 1 | Notification `desired_count = 0`, tạo và duyệt đơn, rồi bật lại | Đơn vẫn tạo được; email tới sau khi bật lại, không trùng |
| 2 | Đặt khóa LLM sai trên trang cấu hình trợ lý, hỏi một câu | `fallback` trong ≤ 10 s, các chức năng khác bình thường |
| 3 | Assistant `desired_count = 0`, hỏi một câu, tải lên một tài liệu, rồi bật lại | Câu hỏi trả `fallback`; event tài liệu chờ trong queue rồi được index |
| 4 | Dừng 1 trong 2 task API khi có tải nhẹ (`aws ecs stop-task`) | ECS tạo task mới; lỗi < 1% (NFR-3.2) |
| 5 | Rollback: Deploy Staging với `image_tag` là SHA cũ | Xong < 15 phút (NFR-3.3); `/health` trả SHA cũ; ghi số phút |
| 6 | Khôi phục RDS về một thời điểm sang instance mới (không ghi đè DB đang chạy) | Đo RTO; kiểm dữ liệu tới thời điểm chọn; xóa instance sau khi đo |

**Xong khi:** PR `docs/test-report-failure` có bảng 6 ca với giờ bắt đầu, kết thúc, kết quả, ảnh, commit.

## M5 – Hỗ trợ load test

Trước khi TV4 đo trên staging: `api_min_tasks = 2` (giữ autoscaling tới 5), tắt rate limit cho tài khoản đo theo
`tests/load/README.md`. Lượt B: dừng một task API giữa chừng (thay cho "deploy trong lúc chạy" của App Runner trước đây). Đo xong
đưa về 1 task.

<a id="m7"></a>
## M7 – Dashboard và chi phí thật

- Ảnh dashboard `hr-platform-staging-slo-dashboard` **trong lúc** TV4 chạy tải (request/giây, p95, 5xx, CPU ECS, RDS, queue).
- Cost Explorer theo ngày từ 30/11 tới 6/12 (ảnh hoặc CSV), so với dự toán trong `mapping.md`.
- Cập nhật `docs/cloud/slo-dashboard-cost.md` mục 2 (cột "Trạng thái hiện tại" thành số đo) và mục 3.

<a id="m12"></a>
## M12 – Tắt staging sau bảo vệ

Tối T2 7/12: scale mọi service ECS về 0, dừng RDS, NAT instance; hoặc `terraform destroy` nếu TV1 đồng ý (lưu ảnh dashboard, Cost
Explorer, log cần cho báo cáo trước). Ghi lại trong `infra/README.md`.

## M10 – Bảo vệ

Câu 6 (cách scale và cấu hình), 8 (deploy, rollback, có số phút từ M4), 10 (dashboard, alarm), 11 (chi phí thật). Tập T6, CN 20:00.

## Việc đã làm

| Ngày | Việc |
|---|---|
| 02/12 | Kiểm chứng M3 trên staging (`https://d2lu1u91xvflv5.cloudfront.net`): AC-8.5.4 Cognito TOTP (QR + từ chối mã sai + đăng nhập thành công), F3 file hồ sơ SSE-KMS, L1/UC5 file tài liệu SSE-KMS, F5 `/audit` IP thật (`TRUST_PROXY=2`, `2402:800:…:xxxx`), F7 X-Ray trace (`hr-api` → SQS → `notification` và `hr-assistant`), bật ECS `assistant` (`desiredCount=1`, `embeddinggemma-300m`). Sửa IAM `worker_ses_policy` (`ses_alarms.tf`), `oidc_logout_url` (`outputs.tf` + `VITE_OIDC_LOGOUT_URL`), bật default branding Managed Login v2, cấp `LOGIN` cho `assistant_svc` và `notification_svc`, gửi lại xác minh SES `<email người gửi staging>`. Ghi nhận lỗi Frontend `AssistantPanel` crash (`TypeError: n is not a function`) khi trả `fallback: true` để TV1 xử lý (đã sửa ở PR #175). |
| 02/12 | **Hoàn thành M1:** (1) Xác minh Deploy Staging từ `dev` chạy tự động xanh qua run [#46892439562](https://github.com/Acerchicken/HR-Enterprise-Platform/actions/runs/46892439562) (PR #170 bật L4), `GET https://d2lu1u91xvflv5.cloudfront.net/api/v1/health` trả `200 OK` đúng SHA `fd9e8d7`; (2) Chạy `terraform apply` trên `dev` áp dụng thành công **L1** (`0 added, 3 changed, 0 destroyed`): bucket `hr-platform-staging-docs-cvvomt` chuyển sang `aws:kms` (`bucket_key_enabled = true`) và CORS chỉ còn `PUT`, kiểm chứng `head-object` trả về `ServerSideEncryption: aws:kms`; (3) Mở quyền đăng nhập DB cho `assistant_svc` và `notification_svc` (`ALTER ROLE ... LOGIN PASSWORD` khớp Secrets Manager, xác minh `rolcanlogin = true` và 24 `user_account` đã seed trên RDS); (4) Xuất số liệu Cost Explorer thực tế theo ngày ra [`cost-explorer-daily.csv`](../../cloud/cost-explorer-daily.csv) và cập nhật `staging-readiness.md`, `UC5 deploy.md`. |
| 03/12 | Đặt lại TOTP của `hr@hr.local` (`admin-delete-software-token`) và đăng ký lại, che QR/IP/email cá nhân trong ảnh & tài liệu, bổ sung ảnh trang Sign in (`cognito-login-no-signup.png`) và sau đăng nhập TOTP (`cognito-mfa-3-success.png`). Tạo tài khoản staging riêng trên Cognito + RDS cho TV2 (`tv2.thanh@hr.local`, `tv2.fin@hr.local`) và TV4 (`tv4.duy@hr.local`) để tự quét QR MFA khi chạy M2/M5. Xác minh thành công `<email người gửi staging>` (`Success`) và kiểm chứng F1 gửi email qua SQS → ECS `notification` → SESv2 (`SentLast24Hours = 1.0`). |
| 07/12 | **Hoàn tất M7, diễn tập M4 (6 ca) & hỗ trợ tải M5:** (1) Thêm `OTEL_TRACES_SAMPLER=parentbased_traceidratio` + `OTEL_TRACES_SAMPLER_ARG=0.1` vào `infra/staging/tracing.tf` và áp dụng live lên ECS (`5.086` traces / `50.511` ALB req = `10,07%`); (2) Xuất `cost-explorer-daily.csv` tới `07/12` (`$0.94/ngày` khi tắt `04–05/12`, AWS Budgets `$22.58 / $50.00`, dự kiến tới 11/12 `≈ $34,4`), cập nhật `slo-dashboard-cost.md`, `mapping.md`, `SRS.md` (`NFR-7.1..7.3`), `UC8/test.md` và thu 5 ảnh CloudWatch (`docs/cloud/evidence/slo-*.png`); (3) Tách riêng p95 đọc/ghi qua X-Ray lượt A2 (`GET p95 = 48,0 ms`, `POST p95 = 164,0 ms`; ALB nguyên lượt `p50 = 18,5 ms`, `p95 = 75,9 ms`, `p99 = 274,6 ms`), làm rõ SQS chưa đạt trong tải (`max age = 4.006s` do SES Sandbox chặn `@hr.local`) và ghi đúng trạng thái SLI 5 theo review PR #187; (4) Chạy đủ 6 ca diễn tập M4 (Ca 1 `notification` chống trùng `14:48:33Z`, Ca 2 key AI sai `fallback` `2,68s ≤ 10s`, Ca 3 tắt `assistant` xếp hàng SQS → index lại, Ca 4 kill ECS API task thay thế Steady sau `49s < 5m`, Ca 5 rollback SHA `adc6b9e` trong `3,80 phút < 15m` rồi roll-forward về `875cc87`, Ca 6 RDS PITR sang `hr-platform-staging-db-pitr` `28m08s < 60m` kiểm đủ `2003` NV rồi xóa) và gửi biên bản lên PR #182; (5) Hỗ trợ TV4 chạy lại k6 Turn A1/B/C/A2 (`api_min_tasks=2`, `RATE_LIMIT_OVERRIDES`), tìm ra 2 bug client (`refreshToken: null` sau `900s` và `Date.UTC(2026,0,5)` gây `409`) và gửi số liệu lên PR #181; dọn đơn `k6 load test`, khôi phục `api` về `1` task & purge SQS thử nghiệm. |
