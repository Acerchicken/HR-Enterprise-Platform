# Tuần 12 bổ sung – TV3 (Bảo): đưa staging lên AWS, dashboard, chi phí, diễn tập lỗi

Vai trò: cloud, IaC, CI/CD. **Staging là đường găng của cả nhóm**: load test, diễn tập lỗi, dashboard, chi phí thật đều chờ
`apply`. Danh sách lỗ hổng trước khi `apply`: [`staging-readiness.md`](../../cloud/staging-readiness.md).

TV1 đã nhận thay hai việc của TV3 để TV3 tập trung vào hạ tầng lõi: hạ tầng trợ lý (F4, nhánh `infra/assistant-staging`) và e2e
trong CI (N9). TV3 review hai PR này.

## Hạn chót

| Hạn | Việc |
|---|---|
| **T5 (26/11), 21:00** | Mở PR `infra/idp-hardening` (B1 + Keycloak) và `infra/profile-files` (F3 + F2); gửi dòng `Plan: N to add` cho TV1 |
| **T6 (27/11), 21:00** | `terraform apply` staging xong, Deploy Staging chạy xanh với `run_seed = true`, gửi URL cho nhóm. **Quá hạn này TV1 báo giảng viên, nhóm demo ở local** |
| Trong 24 giờ sau khi F4 merge | `apply` phần trợ lý |
| **T7 (28/11), 21:00** | Mở PR `infra/idp-mfa` (N8) |
| **CN (29/11), 12:00** | Mở PR `docs/slo-dashboard-cost` (N5b) |
| **T2 (30/11)** | Diễn tập lỗi cùng TV4 (N6) |
| Trong 24 giờ kể từ khi PR mở | Review `infra/assistant-staging`, `ci/e2e`, `feat/mail-ses-trust-proxy`, `feat/observability-basics` của TV1 |

<a id="n1"></a>
## N1 – Sửa Terraform và đưa staging lên

**`infra/idp-hardening` (B1, [staging-readiness mục 2](../../cloud/staging-readiness.md#2-chặn-phải-sửa-trước-terraform-apply-lần-đầu)):**
phải xong **trước** lần `apply` đầu, vì Cognito không cho bật MFA `ON` sau khi đã tạo pool.

- `cognito.tf`: `mfa_configuration = "ON"` + `software_token_mfa_configuration { enabled = true }`; `user_pool_tier = "ESSENTIALS"`;
  `allow_admin_create_user_only = true`; `require_uppercase = true`; `temporary_password_validity_days = 7`;
  `account_recovery_setting` theo `verified_email`; `email_configuration` qua SES (`aws_ses_email_identity.sender`).
- App client: `explicit_auth_flows = ["ALLOW_REFRESH_TOKEN_AUTH"]`; access, ID token 15 phút, refresh 10 giờ; `callback_urls` thêm
  `http://localhost:5173/callback` và `https://<cloudfront>/callback`; domain `managed_login_version = 2`.
- Keycloak local (`keycloak/`): `passwordPolicy` (8 ký tự, hoa, thường, số, không trùng email), `bruteForceProtected` với
  `failureFactor: 5`, khóa 15 phút (NFR-5.2, 5.3).

**`infra/profile-files` (F3, F2):** bucket `hr-platform-staging-profile-files` (chặn public, SSE-KMS, CORS chỉ `PUT` từ CloudFront,
lifecycle xóa object tag `deleted=true` sau 30 ngày); IAM App Runner `s3:GetObject`, `PutObject`, `DeleteObject`, `PutObjectTagging`;
biến `PROFILE_STORAGE_BUCKET`. Task worker thêm `IDP_ADMIN_DRIVER=cognito`, `COGNITO_USER_POOL_ID`; IAM `cognito-idp:AdminCreateUser`,
`AdminUpdateUserAttributes`, `AdminAddUserToGroup`, `AdminRemoveUserFromGroup`, `AdminDisableUser`, `AdminEnableUser`,
`AdminUserGlobalSignOut`, `AdminGetUser` trên ARN user pool.

**App Runner tối thiểu 2 instance khi đo và demo** ([ADR-06](../../architecture/adr/ADR-06-availability-50-rps.md), NFR-3.2): thêm `aws_apprunner_auto_scaling_configuration_version` với
`min_size` là biến (mặc định 1 cho đỡ tiền, đặt 2 trong lúc load test và buổi bảo vệ).

**Apply:** theo [`infra/README.md` mục 7.1](../../../infra/README.md): bootstrap → ECR → push image → `plan` (gửi TV1 dòng `Plan: …`)
→ `apply` → GitHub Variables (mục 6) → Deploy Staging `run_seed = true` → xác minh email người gửi và email thành viên trên SES sandbox.

**Xong khi:** `GET <app-runner-url>/api/v1/health` trả 200; 4 tài khoản demo đăng nhập được trên web CloudFront; HR bị hỏi mã MFA;
ảnh chụp và URL gửi trong nhóm; mô tả PR có dòng `Plan:` và `Apply complete!`.

<a id="n8"></a>
## N8 – MFA TOTP cho HR, ADMIN

Keycloak: Conditional OTP cho role `hr`, `admin`. Cognito: đã `ON` cho mọi tài khoản từ N1 ([ADR-17](../../architecture/adr/ADR-17-authentication.md)). Kiểm bằng tài khoản `hr`: đăng
nhập bị hỏi mã ở cả local và staging; ghi kết quả vào PR (NFR-5.4, FR-8.5).

<a id="n5b"></a>
## N5b – Dashboard CloudWatch và chi phí thật

- `aws_cloudwatch_dashboard` theo 5 SLI ở [SRS 6.13](../../requirements/SRS.md#613-mục-tiêu-dịch-vụ-sli-slo-sla): tỉ lệ request
  không 5xx, p95 App Runner, số request, độ dài queue và DLQ, CPU và kết nối RDS. TV1 thêm metric "event outbox chưa gửi" (N5a), đưa
  vào dashboard khi có.
- Chi phí thật từ Cost Explorer theo ngày, từ ngày `apply`; so với dự toán 56,8 USD/tháng ở [`mapping.md`](../../cloud/mapping.md);
  cộng task assistant (0,5 vCPU, 2 GB, chỉ bật khi demo) và tiền LLM (TV4 đo ở N7b).
- Thống nhất ngân sách: NFR-7.1 trong SRS ghi < 100 USD, `budgets.tf` đặt 50 USD, hạn mức thẻ khoảng 60 USD. Ghi một con số và
  lý do.

**Xong khi:** PR có ảnh dashboard đang chạy, bảng chi phí thật theo ngày, ngân sách thống nhất ở SRS và `budgets.tf`.

<a id="n6"></a>
## N6 – Diễn tập lỗi trên staging (cùng TV4)

TV3 thao tác, TV4 bấm giờ và ghi biên bản `docs/test-report-failure`. Mỗi ca chụp ảnh trước, trong, sau:

| Ca | Cách làm | Mong đợi |
|---|---|---|
| Worker dừng | `aws ecs update-service … --desired-count 0`; nhân viên tạo đơn; bật lại `1` | Đơn tạo được; email tới sau khi bật lại; không gửi trùng |
| Trợ lý tắt | Service assistant `desired-count 0`; hỏi một câu | Trả `fallback` có danh sách tài liệu, chức năng khác bình thường |
| LLM lỗi | ADMIN dán khóa sai trên trang cấu hình trợ lý | `fallback`; log `LLM_AUTH_FAILED` |
| Rollback | Deploy một commit mới, rồi Run workflow Deploy Staging với `image_tag` = SHA cũ | `/health` 200 với bản cũ; bấm giờ (mục tiêu < 15 phút, NFR-3.3) |
| Khôi phục database | RDS "Restore to point in time" sang instance mới; kiểm dữ liệu; xóa instance mới | Bấm giờ từ lúc bắt đầu tới lúc đọc được dữ liệu (RTO ≤ 4 giờ, NFR-4.2) |

## Việc đã làm

- **25/11/2026**:
  - Hoàn thành nhánh và mở PR `infra/idp-hardening` (B1 + Keycloak):
    - Cognito User Pool: `mfa_configuration = "ON"`, `software_token_mfa_configuration { enabled = true }`, `user_pool_tier = "ESSENTIALS"`, `allow_admin_create_user_only = true`, `require_uppercase = true`, `temporary_password_validity_days = 7`, `account_recovery_setting` (verified_email), `email_configuration` qua SES (`aws_ses_email_identity.sender`).
    - Cognito App Client: `explicit_auth_flows = ["ALLOW_REFRESH_TOKEN_AUTH"]`, access/ID token 15 phút, refresh token 10 giờ, `callback_urls` bổ sung `/callback` (localhost và CloudFront), Hosted Domain `managed_login_version = 2`.
    - Keycloak local: `passwordPolicy` (8 ký tự, hoa, thường, số, không trùng email), `bruteForceProtected: true`, `failureFactor: 5`, khóa 15 phút (`waitIncrementSeconds: 900`, `maxFailureWaitSeconds: 900`), phiên tối đa 10 giờ (`ssoSessionMaxLifespan: 36000`).
  - Hoàn thành nhánh và mở PR `infra/profile-files` (F3 + F2 + App Runner Scaling):
    - Profile files bucket `hr-platform-staging-profile-files`: chặn public 100%, SSE-KMS (`aws_kms_key.main`), CORS chỉ cho phép method `PUT` từ domain CloudFront, lifecycle xóa object tag `deleted=true` sau 30 ngày.
    - App Runner IAM: cấp quyền `s3:GetObject`, `PutObject`, `DeleteObject`, `PutObjectTagging` trên bucket profile files; bổ sung biến môi trường `PROFILE_STORAGE_BUCKET`.
    - App Runner Auto Scaling: bổ sung `aws_apprunner_auto_scaling_configuration_version` kết nối với API service, biến `apprunner_min_instances` (mặc định 1 cho staging, cấu hình 2 khi load test/demo theo [ADR-06](../../architecture/adr/ADR-06-availability-50-rps.md), NFR-3.2).
    - Task worker & IAM: bổ sung biến môi trường `IDP_ADMIN_DRIVER=cognito`, `COGNITO_USER_POOL_ID`; policy `cognito-idp:AdminCreateUser`, `AdminUpdateUserAttributes`, `AdminAddUserToGroup`, `AdminRemoveUserFromGroup`, `AdminDisableUser`, `AdminEnableUser`, `AdminUserGlobalSignOut`, `AdminGetUser`, `ListUsers` trên ARN user pool.
- **26/11/2026**:
  - Nhận góp ý review từ TV1 (Dương) trên PR #151 (`infra/profile-files`):
    - Đã bổ sung quyền `cognito-idp:ListUsers` vào `worker_cognito_admin_policy`, `staging-readiness.md` F2, và `UC8 deploy.md` mục 3 (phục vụ `ListUsersCommand` khi đồng bộ tài khoản).
    - Đã gộp `origin/dev` sau PR #149, giải quyết conflict ở 3 file (`staging-readiness.md`, `app_runner.tf`, `sqs_worker.tf`), giữ cấu hình worker notification của `dev`.
    - Đã canh thẳng hàng cột theo `terraform fmt` cho các biến môi trường App Runner và cập nhật mô tả PR với tên bucket đầy đủ có suffix ngẫu nhiên `-${random_string.suffix.result}`.
- **29/11/2026**:
  - Cả hai PR #150 (`infra/idp-hardening`) và #151 (`infra/profile-files`) đã được Trưởng nhóm Dương review và merge vào `dev`.
  - Hoàn thành nhiệm vụ N8 và mở PR `infra/idp-mfa`:
    - Cấu hình luồng xác thực `browser-conditional-otp` trong `keycloak/realm-hr.json` với chính sách chuẩn TOTP (6 số, 30 giây, HmacSHA1).
    - Thiết lập Conditional OTP theo vai trò (`conditional-user-role`): bắt buộc đăng ký và nhập mã TOTP đối với role `hr` và `admin` (AC-8.5.1, AC-8.5.2, NFR-5.4, FR-8.5). Nhân viên thông thường (`employee`) không bị hỏi mã OTP trừ khi tự kích hoạt (AC-8.5.3).
    - Cập nhật tài liệu kiểm thử và hướng dẫn vận hành trong `docs/features/UC8-authentication/deploy.md`.
  - **Hoàn thành N5b – Dashboard CloudWatch, Phân tích Chi phí và Thống nhất Ngân sách (nhánh `docs/slo-dashboard-cost`, PR #164)**:
    - **P4 Observability Dashboard & SLI/SLO (`infra/staging/dashboard.tf`)**: Xây dựng CloudWatch Dashboard IaC `aws_cloudwatch_dashboard.main` trực quan hóa 5 SLI theo SRS 6.13, giám sát ALB TargetResponseTime, lỗi 5xx kèm Metric Math % sẵn sàng, 6 hàng đợi SQS & DLQ, CPU & kết nối RDS, CPU/Memory của ECS Fargate API/Worker, và Outbox backlog `OutboxPending` (N5a).
    - **P4 Báo cáo Thiết kế SLI & Phân tích Chi phí (`docs/cloud/slo-dashboard-cost.md`)**:
      - Thiết lập phương pháp đo đạc 5 SLI theo SRS 6.13 trên staging; ghi rõ các chỉ số hiện tại là baseline thiết kế và sẵn sàng ghi nhận số liệu thực tế sau khi TV4 thực hiện k6 load test (N4).
      - Phân tích chi phí hạ tầng ECS Fargate + ALB: danh định 24/7 ~77,25 USD/tháng, tối ưu tắt ngoài giờ demo còn ~20–26 USD/tháng (số đã sửa ngày 1–2/12 theo `mapping.md`: 94,02 USD/tháng 24/7, 36,25–39,60 USD/tháng khi tắt ngoài giờ).
      - Thống nhất ngân sách: điều chỉnh NFR-7.1 trong SRS ở mức `≤ 50 USD/tháng` hoàn toàn khớp với `budgets.tf` (50 USD) và làm rõ vùng đệm hạn mức thẻ tín dụng (~60 USD).
    - **Tách N7b cho TV4**: Chuyển giao phần runner đánh giá trợ lý và báo cáo đánh giá AI cho TV4 (Duy) thực hiện trên nhánh `docs/assistant-eval-report` theo đúng phân công trong README tuần 12 bổ sung.
- **30/11/2026**:
  - **N1 – Triển khai AWS Staging (ECS Fargate + ALB per L7, PR #165)**:
    - Phát hiện tài khoản AWS mới bị hạn chế App Runner ("App Runner is no longer available to new customers"). Kích hoạt phương án dự phòng L7: chuyển API sang Amazon ECS Fargate (0,5 vCPU / 1 GB, 1–5 task qua autoscaling) sau Application Load Balancer (ALB).
    - Thêm **[ADR-19](../../architecture/adr/ADR-19-api-compute-ecs-alb.md)** ("API chạy trên ECS Fargate sau ALB") thay thế phần App Runner trong [ADR-06](../../architecture/adr/ADR-06-availability-50-rps.md) & [ADR-12](../../architecture/adr/ADR-12-cloud-provider.md).
    - Cấu hình CloudFront multi-origin: thêm ALB origin (`alb-api`, HTTP-only) và behavior `/api/*` với policy `Managed-CachingDisabled` và `Managed-AllViewerExceptHostHeader`. Giải quyết hoàn toàn lỗi Mixed Content và bảo đảm access token luôn truyền qua HTTPS.
    - Giới hạn Security Group của ALB chỉ nhận ingress cổng 80 từ CloudFront managed prefix list `com.amazonaws.global.cloudfront.origin-facing` (`pl-31a34658`).
    - Cấu hình `TRUST_PROXY=2` (CloudFront + ALB) để Express trích xuất chính xác IP gốc của client từ `X-Forwarded-For` phục vụ rate limiting (NFR-5) và audit logs.
    - Bổ sung `health_check_grace_period_seconds = 60` cho service `api` trên ECS.
    - Cập nhật workflow `.github/workflows/deploy-staging.yml`: thêm `aws ecs wait services-stable`, lược bỏ các bước polling App Runner cũ, kiểm tra health check qua endpoint CloudFront.
    - Khởi tạo thành công S3 backend (`hr-platform-tfstate-staging-0nb2cc`) và DynamoDB lock table (`hr-platform-tflocks-staging`).
    - `terraform apply` thành công toàn bộ tài nguyên staging (140+ resources).
    - Kiểm tra endpoint public: `https://d2lu1u91xvflv5.cloudfront.net/api/v1/health` trả `HTTP 200 OK: {"status":"ok","version":"..."}`.
    - Cập nhật tài liệu: `mapping.md`, `SAD-1-system-architecture.md`, `staging-readiness.md`, `SRS.md` (NFR-7.1 50 USD), `infra/README.md`.
  - **N5b – Dashboard CloudWatch và Ngân sách (PR #164)**:
    - Cập nhật `dashboard.tf`: chuyển đổi metric từ App Runner sang `AWS/ApplicationELB` (`RequestCount`, `TargetResponseTime`, `HTTPCode_Target_5XX_Count`) và `AWS/ECS` (`CPUUtilization`, `RunningTaskCount`).
    - Bổ sung Metric Math `100 * (m_req - m_5xx) / m_req` hiển thị trực tiếp SLI 1 Availability % so với ngưỡng SLO 99,5%.
    - Bổ sung widget Row 5 theo dõi backlog `OutboxPending` từ namespace `HRHelper`.
    - Thống nhất ngân sách: chốt NFR-7.1 ở mức 50 USD/tháng khớp `budgets.tf`, làm rõ hạn mức thẻ thanh toán ~60 USD và quy trình tắt hạ tầng ngoài giờ demo.
  - **N8 – Conditional MFA TOTP cho HR và ADMIN (PR #163)**:
    - Đã tạo PR #163 với luồng `browser-conditional-otp` trên Keycloak. Tiếp tục hoàn thiện hợp nhất role composite `mfa-required` theo góp ý review của TV1.
- **30/11 – 01/12/2026**:
  - Cập nhật PR #163 theo góp ý review của Trưởng nhóm Dương:
    - Tách cấu hình Conditional OTP thành **2 subflow `CONDITIONAL` loại trừ nhau** trong `browser-conditional-otp-forms` (dùng composite role `mfa-required` cho `hr` và `admin`):
      1. `otp-by-role`: `conditional-user-role` (`mfa-required`, `REQUIRED`) → `auth-otp-form` (`REQUIRED`).
      2. `otp-self-enrolled`: `conditional-user-role` (`mfa-required`, `negate: true`, `REQUIRED`) + `conditional-user-configured` (`REQUIRED`) → `auth-otp-form` (`REQUIRED`).
      Nhờ 2 nhánh loại trừ nhau, người có cả `hr` và `admin` chỉ bị hỏi OTP đúng 1 lần; nhân viên tự bật TOTP trong Account Console vẫn bị hỏi mã; nhân viên chưa bật OTP vào thẳng (đúng AC-8.5.1 → AC-8.5.3).
    - Sửa tên provider `identity-provider-redirector` và bỏ các trường `id` tĩnh trong `authenticationFlows` / `authenticatorConfig` để Keycloak 26 tự sinh UUID (tránh lỗi cột `ID VARCHAR(36)` khi import realm).
    - Cập nhật tài liệu docs-as-code: `docs/features/UC8-authentication/requirements.md` (AC-8.5.4 chờ kiểm chứng staging), `test.md`, `docs/requirements/SRS.md` (FR-8.5 trạng thái Một phần), và bảng trạng thái trong `docs/progress/tuan-12-bo-sung/README.md`.
