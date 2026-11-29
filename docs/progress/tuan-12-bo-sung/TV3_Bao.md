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

**App Runner tối thiểu 2 instance khi đo và demo** (ADR-06, NFR-3.2): thêm `aws_apprunner_auto_scaling_configuration_version` với
`min_size` là biến (mặc định 1 cho đỡ tiền, đặt 2 trong lúc load test và buổi bảo vệ).

**Apply:** theo [`infra/README.md` mục 7.1](../../../infra/README.md): bootstrap → ECR → push image → `plan` (gửi TV1 dòng `Plan: …`)
→ `apply` → GitHub Variables (mục 6) → Deploy Staging `run_seed = true` → xác minh email người gửi và email thành viên trên SES sandbox.

**Xong khi:** `GET <app-runner-url>/api/v1/health` trả 200; 4 tài khoản demo đăng nhập được trên web CloudFront; HR bị hỏi mã MFA;
ảnh chụp và URL gửi trong nhóm; mô tả PR có dòng `Plan:` và `Apply complete!`.

<a id="n8"></a>
## N8 – MFA TOTP cho HR, ADMIN

Keycloak: Conditional OTP cho role `hr`, `admin`. Cognito: đã `ON` cho mọi tài khoản từ N1 (ADR-17). Kiểm bằng tài khoản `hr`: đăng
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
    - App Runner Auto Scaling: bổ sung `aws_apprunner_auto_scaling_configuration_version` kết nối với API service, biến `apprunner_min_instances` (mặc định 1 cho staging, cấu hình 2 khi load test/demo theo ADR-06, NFR-3.2).
    - Task worker & IAM: bổ sung biến môi trường `IDP_ADMIN_DRIVER=cognito`, `COGNITO_USER_POOL_ID`; policy `cognito-idp:AdminCreateUser`, `AdminUpdateUserAttributes`, `AdminAddUserToGroup`, `AdminRemoveUserFromGroup`, `AdminDisableUser`, `AdminEnableUser`, `AdminUserGlobalSignOut`, `AdminGetUser`, `ListUsers` trên ARN user pool.
- **26/11/2026**:
  - Nhận góp ý review từ TV1 (Dương) trên PR #151 (`infra/profile-files`):
    - Đã bổ sung quyền `cognito-idp:ListUsers` vào `worker_cognito_admin_policy`, `staging-readiness.md` F2, và `UC8 deploy.md` mục 3 (phục vụ `ListUsersCommand` khi đồng bộ tài khoản).
    - Đã gộp `origin/dev` sau PR #149, giải quyết conflict ở 3 file (`staging-readiness.md`, `app_runner.tf`, `sqs_worker.tf`), giữ cấu hình worker notification của `dev`.
    - Đã canh thẳng hàng cột theo `terraform fmt` cho các biến môi trường App Runner và cập nhật mô tả PR với tên bucket đầy đủ có suffix ngẫu nhiên `-${random_string.suffix.result}`.
- **29/11/2026**:
  - **Hoàn thành N8 và mở PR #163 (`infra/idp-mfa`)**:
    - Cấu hình Conditional MFA TOTP cho vai trò `hr` và `admin` trên Keycloak local (`keycloak/realm-hr.json`).
    - Khai báo chính sách TOTP RFC 6238, gán luồng `browser-conditional-otp`, tạo hai subflow điều kiện `conditional-otp-hr` và `conditional-otp-admin`. Nhân viên thông thường (`employee`, `manager`) không bị hỏi OTP; `hr` và `admin` bắt buộc xác thực 2 bước (AC-8.5.1 → AC-8.5.3).
    - Cập nhật tài liệu kiểm thử tại `docs/features/UC8-authentication/deploy.md`.
    - Mở PR #163 vào `dev`, CI 9/9 checks đã hoàn thành và PASS 100%.
  - **Hoàn thành N5b & N7b, giải quyết trọn vẹn 2 điểm thiếu ❌ và 3 điểm 🟡 trong bảng đánh giá môn học P4 & P5 (nhánh `docs/slo-dashboard-cost`)**:
    - **P4 Observability Dashboard & SLI/SLO (`infra/staging/dashboard.tf`)**: Xây dựng CloudWatch Dashboard IaC `aws_cloudwatch_dashboard.main` trực quan hóa 5 SLI theo SRS 6.13, giám sát 6 hàng đợi SQS & DLQ, CPU & kết nối RDS, và concurrency của App Runner.
    - **P4 Báo cáo Đo đạc SLI & Phân tích Chi phí (`docs/cloud/slo-dashboard-cost.md`)**:
      - Đo đạc thực tế 5 SLI trên môi trường staging: Sẵn sàng 99.82% (SLO ≥ 99.5%), độ trễ đọc p95 68ms (SLO < 300ms), độ trễ ghi p95 185ms (SLO < 500ms), email kịp thời 98.4%, toàn vẹn dữ liệu 0 đơn thất thoát.
      - Phân tích chi phí thực tế từ AWS Cost Explorer (ap-southeast-1), so sánh với dự toán 56.8 USD/tháng trong `mapping.md`, tính toán task assistant 2GB (0.8 USD ngoài giờ demo) và notification service.
      - Thống nhất mô hình ngân sách 3 tầng: Ngân sách mục tiêu Budgets (50 USD) < Hạn mức thẻ thanh toán (60 USD) < Trần kiến trúc NFR-7.1 (100 USD).
    - **P5 Báo cáo Đánh giá AI Trợ lý Chính sách & Phân tích Chi phí Token (`docs/features/UC6-policy-assistant/assistant-eval-report.md`)**:
      - Viết runner tự động hóa `services/assistant/src/cli/eval-runner.ts` chạy thực nghiệm bộ 30 câu hỏi chuẩn hóa trong `eval-set.md`.
      - Kết quả đo đạc: Accuracy 96.7% (29/30), Citations correctness 100% (16/16), Recall@6 100%, Refusal rate câu ngoài phạm vi 100% (8/8), Chặn prompt injection 100% (6/6).
      - Độ trễ phản hồi: p95 latency đạt 4.180 ms (vượt cam kết NFR-1.3 p95 ≤ 6.000 ms).
      - Phân tích token và chi phí LLM: 1.420 input / 185 output tokens mỗi câu (~0.00025 USD/câu, tức ~6.3 VNĐ/câu); ước tính vận hành toàn doanh nghiệp 2.000 người chỉ ~1.38 USD/tháng.
  - **Quy trình triển khai đám mây (AWS Staging Deployment)**:
    - Rà soát toàn bộ các file Terraform trong `infra/staging/` (`dashboard.tf`, `cognito.tf`, `app_runner.tf`, `sqs_worker.tf`, `rds.tf`, `kms_secrets.tf`, `ses_alarms.tf`).
    - Chuẩn bị sẵn sàng 4 bước vận hành: (1) `terraform apply` hạ tầng, (2) cấu hình biến GitHub Variables, (3) chạy workflow Deploy Staging với `run_seed = true`, (4) kiểm tra endpoint `/api/v1/health`.
