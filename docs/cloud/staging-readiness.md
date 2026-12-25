# Rà soát trước khi deploy staging lên AWS (25/11/2026)

> File này đối chiếu `infra/staging/*.tf`, `.github/workflows/deploy-staging.yml`, 8 file `docs/features/UCn-*/deploy.md`,
> [`configuration.md`](../development/configuration.md) với code trên `dev` (2b81b78). Staging **chưa `apply`**.
> Cách chạy Terraform, deploy, rollback và tắt staging nằm ở [`infra/README.md`](../../infra/README.md).
> Làm xong mục nào thì người làm đánh dấu ở cột "Xong" và sửa `deploy.md` của UC liên quan trong cùng PR.

## 1. Tóm tắt

Nếu `apply` Terraform hiện tại rồi chạy Deploy Staging, API, web, database, queue nghỉ phép lên được, nhưng:

- **Không đăng nhập được**: web gửi `redirect_uri = <origin>/callback`, app client Cognito chỉ khai báo `<origin>` và `<origin>/`
  nên Cognito trả `redirect_mismatch` (B1).
- **User pool tạo sai và không sửa tại chỗ được**: chưa bật MFA bắt buộc; Cognito không cho đổi sang MFA `ON` sau khi tạo, phải tạo
  lại pool (mất tài khoản) (B1).
- **Không có email nào gửi được** (F1), **không tự tạo, khóa tài khoản trên Cognito** (F2), **file hồ sơ trả 503** (F3),
  **trợ lý luôn trả `fallback`** (F4), **IP trong audit là IP của App Runner** (F5).

Vì vậy **không được chạy `terraform apply` lần đầu trước khi xong B1**. Các mục F được làm trước buổi demo; các mục L không chặn.

## 2. Chặn: phải sửa trước `terraform apply` lần đầu

| Mã | Việc | Hiện trạng | Cần | Người | Xong |
|---|---|---|---|---|---|
| B1 | User pool, app client Cognito theo UC8 ([deploy.md mục 3](../features/UC8-authentication/deploy.md#3-hạ-tầng)) | `cognito.tf`: không có `mfa_configuration`, `allow_admin_create_user_only = false`, `require_uppercase = false`, `explicit_auth_flows` có `ALLOW_USER_PASSWORD_AUTH`, `ALLOW_USER_SRP_AUTH`; email gửi bằng Cognito mặc định; token mặc định 60 phút; `callback_urls` thiếu `/callback`; không có Managed Login v2 | `mfa_configuration = "ON"` + `software_token_mfa_configuration`; `user_pool_tier = "ESSENTIALS"`; `allow_admin_create_user_only = true`; `require_uppercase = true`; `temporary_password_validity_days = 7`; `account_recovery_setting` (`verified_email`); `email_configuration` qua SES (`aws_ses_email_identity.sender`); `explicit_auth_flows = ["ALLOW_REFRESH_TOKEN_AUTH"]`; access/ID token 15 phút, refresh 10 giờ; `callback_urls` thêm `http://localhost:5173/callback` và `https://<cloudfront>/callback`; domain `managed_login_version = 2` | TV3 | ☑ Đã apply & kiểm chứng 02/12 (`hr@hr.local` QR TOTP + từ chối mã sai, bật default branding `da12da18-6839-4f2d-bcbf-b3623e9bc3c3`, sửa `VITE_OIDC_LOGOUT_URL` trong `outputs.tf` và GitHub Variable) |
| B2 | Lệnh bootstrap ECR | `infra/README.md` mục 3.1 `-target=aws_ecr_repository.web` nhưng `ecr.tf` chỉ có `api` → Terraform báo lỗi | Đã sửa trong PR này: chỉ `-target=aws_ecr_repository.api` | TV1 | ☑ |

## 3. Chức năng hỏng nếu không sửa (làm trước demo)

| Mã | Việc | Hiện trạng (đã kiểm trong code) | Cần | Người | Xong |
|---|---|---|---|---|---|
| F1 | Email (UC1, UC3, UC4, UC8) | (Trước 25/11) Worker gửi bằng nodemailer SMTP `secure: false`, không xác thực (`backend/src/worker/notification-worker.ts`, nay chuyển sang `services/notification`, xem F6). Không chỗ nào đọc `MAIL_DRIVER`; task worker chỉ đặt `MAIL_DRIVER=ses`, `SMTP_FROM`, nên `SMTP_HOST` về mặc định `localhost:1025` → mọi email lỗi, vào DLQ sau 5 lần | **Đề xuất:** code đọc `MAIL_DRIVER=ses` và gửi bằng `@aws-sdk/client-sesv2` (IAM `worker_ses_policy` đã có `ses:SendEmail`), local giữ SMTP. Cách khác: SMTP credentials SES + cổng 587 STARTTLS, nhưng code phải thêm `auth`, `requireTLS` và một secret nữa | TV1 (code), TV3 (kiểm IAM) | ☑ Đạt 03/12: đã apply `ses_alarms.tf` (`identity/*` + `ses:FromAddress`), SES identity `<email người gửi staging>` đạt `Success`, test luồng SQS → `notification` ECS → SESv2 (`LeaveApproved`) gửi thư thành công (`SentLast24Hours = 1.0`; chú ý trong SES sandbox chỉ gửi được tới các hộp thư đã xác minh) |
| F2 | Đồng bộ tài khoản sang Cognito (UC8 FR-8.3, 8.4, 8.6, 8.7) | Task worker không có `IDP_ADMIN_DRIVER`, `COGNITO_USER_POOL_ID` → driver `none`: không tạo, mời, khóa tài khoản, không đổi nhóm `hr`, `admin` (MFA theo nhóm không áp). Role worker không có quyền `cognito-idp:*` | Thêm `IDP_ADMIN_DRIVER=cognito`, `COGNITO_USER_POOL_ID = aws_cognito_user_pool.main.id` vào task worker; policy `cognito-idp:AdminCreateUser`, `AdminUpdateUserAttributes`, `AdminAddUserToGroup`, `AdminRemoveUserFromGroup`, `AdminDisableUser`, `AdminEnableUser`, `AdminUserGlobalSignOut`, `AdminGetUser`, `ListUsers` trên ARN user pool | TV3 | ☑ (`infra/profile-files`) |
| F3 | Bucket file hồ sơ (UC1 FR-1.10) | Không có bucket; App Runner không có `PROFILE_STORAGE_BUCKET` → mọi thao tác file hồ sơ trả 503 (phần khác chạy) | Bucket `hr-platform-staging-profile-files`: chặn public, SSE-KMS (`aws_kms_key.main`), CORS chỉ `PUT` từ domain CloudFront, lifecycle xóa object tag `deleted=true` sau 30 ngày; IAM App Runner `s3:GetObject`, `PutObject`, `DeleteObject`, **`PutObjectTagging`**; biến `PROFILE_STORAGE_BUCKET` | TV3 | ☑ Đã kiểm chứng 02/12: upload & download `cv-demo.pdf` HTTP 200 ([f3-profile-file.png](evidence/f3-profile-file.png)), S3 SSE-KMS (`aws:kms`) |
| F4 | Trợ lý chính sách (UC6) | Không có gì cho `services/assistant` trong Terraform và workflow. API thiếu `ASSISTANT_URL`, `ASSISTANT_INTERNAL_TOKEN`, `SQS_ASSISTANT_QUEUE_URL` → câu hỏi trả `fallback = true`, event tài liệu bị bỏ qua (log cảnh báo), không lỗi 5xx | Xem mục 4 | TV1 (25/11, nhánh `infra/assistant-staging`), TV3 kiểm tra khi apply | ◷ API & indexing ☑ (02/12: `assistant` running `embeddinggemma-300m`, `/assistant/questions` HTTP 200 trả `fallback: true` kèm `documents`); lỗi crash UI `AssistantPanel` đã được TV1 sửa ở PR #175 (staging đang chạy `20cb89c`), chỉ còn dán LLM API key trên `/admin/assistant` |
| F6 | Notification service ([ADR-15](../architecture/adr/ADR-15-service-extraction.md) bước 1) | Từ 26/11 (`feat/notification-service`) email do `services/notification` gửi, worker của backend chỉ nghe queue `identity-sync`. Terraform chưa có task ECS, ECR, queue `identity-sync`, secret `notification_svc` → trên staging email và đồng bộ tài khoản đều dừng nếu deploy code mà chưa apply | ECR `hr-notification`; task ECS notification (`MAIL_DRIVER=ses`, `SQS_QUEUE_URL` leave-notifications, `NOTIFICATION_DB_URL` từ secret); chuyển quyền `ses:SendEmail` sang role của task notification; queue `identity-sync` + DLQ, API `SQS_IDENTITY_QUEUE_URL` + `sqs:SendMessage`, worker nghe queue này; `ALTER ROLE notification_svc LOGIN PASSWORD` từ Secrets Manager; workflow build image | TV1 (code, PR Terraform `infra/notification-staging`), TV3 (apply) | ☑ 02/12: đã cấp `LOGIN` `notification_svc`, task ECS `hr-platform-staging-notification` chạy & đọc SQS sang RDS/SES (trace F7) |
| F5 | IP người dùng trong audit (UC7 FR-7.1) | Không đặt `trust proxy` (`backend/src/main.ts`), nên `req.ip` là IP proxy của App Runner, không phải IP người dùng | Đặt `app.set('trust proxy', <số hop>)` theo biến `TRUST_PROXY` (staging: web gọi thẳng URL App Runner, có một lớp proxy của App Runner phía trước); kiểm lại bằng một thao tác rồi xem cột IP trên `/audit` | TV1 | ☑ Đạt 02/12 (`TRUST_PROXY=2`): `/audit` ghi nhận IP public thật `2402:800:…:xxxx` ([f5-audit-ip.png](evidence/f5-audit-ip.png), đã che phần đuôi IP) |
| F7 | Truy vết phân tán X-Ray ([ADR-15](../architecture/adr/ADR-15-service-extraction.md) bước 4) | Từ 26/11 (#152) code gửi trace qua OTLP khi có `OTEL_EXPORTER_OTLP_ENDPOINT`, nhưng staging không có collector nào nhận | `infra/staging/tracing.tf`: App Runner bật observability configuration (vendor `AWSXRAY`, collector của App Runner nhận gRPC `localhost:4317`, nên API dùng `OTEL_EXPORTER_OTLP_PROTOCOL=grpc`); task worker, notification, assistant thêm container phụ ADOT collector (OTLP/HTTP `127.0.0.1:4318` → X-Ray, cấu hình qua `AOT_CONFIG_CONTENT`); gắn `AWSXRayDaemonWriteAccess` cho instance role App Runner và 3 task role. Tắt bằng `xray_tracing_enabled = false` | TV1 (code, PR `infra/xray-tracing`), TV3 (apply, kiểm trên bảng X-Ray) | ☑ Đạt 02/12: trace `1-2767fcd8-f7d67868f4f01648e3bf55c1` (`hr-api` → SQS → `notification`) và `1-4eac3784-c8477b40b6c49860c5807576` (`hr-assistant`) |

## 4. Trợ lý chính sách trên staging (F4 chi tiết)

Theo [UC6 deploy.md](../features/UC6-policy-assistant/deploy.md) và [ADR-16](../architecture/adr/ADR-16-policy-assistant.md). Code đã có sẵn (`services/assistant`, migration
`AssistantSchema`). **25/11:** toàn bộ bảng dưới đã có trong `infra/staging/assistant.tf` (cùng sửa `app_runner.tf`,
`security_groups.tf`, `sqs_worker.tf`, `iam_oidc.tf`) và bước build image trong `deploy-staging.yml`; `terraform validate` đã qua nhưng
chưa `apply`. Tên nội bộ là Cloud Map `assistant.staging.hr.internal:3100`. Việc còn làm tay sau migration đầu là chạy `ALTER ROLE
assistant_svc LOGIN PASSWORD` với `ASSISTANT_DB_PASSWORD` trong secret `<project>/<env>/assistant`, rồi đồng bộ lần đầu.

| Việc | Ghi chú |
|---|---|
| ECR `hr-assistant` | Workflow thêm bước build `services/assistant`, push tag SHA và `latest` |
| SQS `hr-platform-staging-assistant-document` + DLQ | Giữ message 14 ngày (service tắt thì event chờ). Hiện chưa có SNS fan-out: API gửi thẳng event `document.*` vào queue này (`backend/src/messaging/routing.ts`) |
| Task definition + ECS service `assistant` | 0,5 vCPU, 2 GB, `desired_count = 0` (bật khi demo, [UC6 mục 4a](../features/UC6-policy-assistant/deploy.md#4a-bật-tắt-khi-demo-tiết-kiệm-chi-phí)); security group cho phép API gọi cổng 3100, cho service ra HTTPS qua NAT instance |
| Địa chỉ cho API gọi | Task Fargate đổi IP mỗi lần bật: cần tên ổn định, ví dụ ECS Service Connect hoặc Cloud Map (`assistant.hr.local:3100`), App Runner gọi qua VPC connector. Đặt vào `ASSISTANT_URL` |
| Secrets Manager | `ASSISTANT_INTERNAL_TOKEN` (API và service cùng giá trị), `ASSISTANT_CONFIG_KEY` (32 byte base64), mật khẩu `assistant_svc` |
| Biến service | `ASSISTANT_DB_URL` (user `assistant_svc`, `sslmode=require`), `QUEUE_DRIVER=sqs`, `SQS_ASSISTANT_QUEUE_URL`, `AWS_REGION`, `STORAGE_BUCKET`, `STORAGE_REGION`, `ASSISTANT_EMBEDDING_MODEL` |
| Biến API | `ASSISTANT_URL`, `ASSISTANT_INTERNAL_TOKEN`, `SQS_ASSISTANT_QUEUE_URL`; IAM App Runner thêm `sqs:SendMessage` trên queue mới |
| IAM task assistant | `sqs:ReceiveMessage`, `DeleteMessage`, `ChangeMessageVisibility` trên queue mới; `s3:GetObject` bucket tài liệu; `kms:Decrypt` |
| Database (một lần, sau migration) | RDS 16.4 có sẵn `vector`, `unaccent`; migration chạy bằng user master nên tạo được. Sau đó: `ALTER ROLE assistant_svc LOGIN PASSWORD '<secret>';` (migration tạo role `NOLOGIN`) |
| Đồng bộ lần đầu | Chạy `node dist/database/sync-document-events.js` (mục 5) để đưa tài liệu đã đăng vào index |

## 5. Lệnh chạy một lần trên staging

App Runner không có `exec` vào container, và image production không có `ts-node` (`npm run grant-admin`, `npm run assistant:sync`
chỉ dùng ở local). Các lệnh này chạy bằng task ECS một lần, dùng task definition worker như bước migration trong workflow:

```bash
aws ecs run-task --cluster hr-platform-staging-cluster --task-definition hr-platform-staging-worker \
  --launch-type FARGATE \
  --network-configuration "awsvpcConfiguration={subnets=[<private-subnets>],securityGroups=[<worker-sg>],assignPublicIp=DISABLED}" \
  --overrides '{"containerOverrides":[{"name":"worker","command":["node","dist/database/grant-admin.js","<email>"]}]}'
```

| Lệnh (`command`) | Khi nào |
|---|---|
| `node dist/database/grant-admin.js <email>` | Cấp ADMIN đầu tiên ([ADR-18](../architecture/adr/ADR-18-authorization.md)) nếu không chạy seed; người đó phải có hồ sơ chưa nghỉ việc |
| `node dist/database/sync-document-events.js` | Sau khi bật assistant service lần đầu (UC5 spec 13.2) |
| `node dist/database/seed.js` | Đã có sẵn: input `run_seed` của Deploy Staging |

## 6. Lệch so với yêu cầu, không chặn demo

| Mã | Việc | Ghi chú | Người |
|---|---|---|---|
| L1 | **Đã sửa & apply 2/12 (`infra/staging/s3_cloudfront.tf`):** bucket tài liệu chuyển SSE-KMS (`aws_kms_key.main`, bật S3 Bucket Key), CORS chỉ còn `PUT` ([ADR-13](../architecture/adr/ADR-13-document-storage.md)). Đã kiểm chứng `head-object` trả về `ServerSideEncryption: aws:kms`, `BucketKeyEnabled: true`. Object cũ giữ SSE-S3, vẫn đọc được | [UC5 deploy.md mục 3](../features/UC5-document-repository/deploy.md#3-hạ-tầng) | TV3 (✅ 2/12) |
| L2 | SNS `hr-events` fan-out ([ADR-15](../architecture/adr/ADR-15-service-extraction.md)), Lambda Post-authentication | Queue `identity-sync` riêng chuyển thành F6 (code tách 26/11). Hiện API gửi thẳng vào từng queue theo loại event, chưa cần SNS | TV3 |
| L3 | Tách quyền database cho bảng audit (NFR-5.14) | `TRUNCATE` đã bị trigger chặn (UC7 E10), nhưng user ứng dụng là chủ bảng nên tắt được trigger. Cần user ứng dụng riêng, không phải chủ bảng. Không chạy seed `--reset` trên staging | TV3, TV1 |
| L4 | **Đã xử lý 2/12 (PR #170):** bật lại `push: branches: [dev]` (bỏ qua `docs/**`, `**/*.md`) kèm `concurrency: deploy-staging` | Vẫn hỗ trợ chạy tay `workflow_dispatch` (rollback `image_tag`, `run_seed`) | TV3 (✅) |
| L5 | `force_destroy`, `skip_final_snapshot = true`, `deletion_protection = false` | Chấp nhận cho staging, không mang lên production | – |
| L6 | Migration chạy hai lần mỗi deploy: task ECS trong workflow và `CMD` của image API khi App Runner khởi động | Không hại (migration đã chạy thì bỏ qua). Có thể bỏ khỏi `CMD` để App Runner khởi động nhanh hơn | TV1 |
| L7 | Tài khoản AWS mới bị hạn chế App Runner ("App Runner is no longer available to new customers") | **Đã xử lý (30/11, [ADR-19](../architecture/adr/ADR-19-api-compute-ecs-alb.md), PR #165)**: Chuyển toàn bộ API sang Amazon ECS Fargate (0,5 vCPU, 1 GB, 1–5 task qua autoscaling) sau Application Load Balancer (ALB). CloudFront tích hợp ALB làm origin thứ hai (`/api/*`), SG của ALB chỉ nhận traffic từ CloudFront managed prefix list `pl-31a34658`, `TRUST_PROXY=2`. X-Ray của API dùng ADOT sidecar container phụ (`127.0.0.1:4318`) như các task ECS khác. | TV3 |
| L8 | Cognito Managed Login v2 thiếu branding resource trong Terraform AWS provider `5.100.0` (lỗi 403 `Login pages unavailable`) | **Đã bật ngoài Terraform (02/12):** chạy AWS CLI `aws cognito-idp create-managed-login-branding --use-cognito-provided-values` ([UC8 deploy.md mục 3](../features/UC8-authentication/deploy.md#3-hạ-tầng)); cần chạy lại bước này sau mỗi lần `destroy`/`apply` lại Cognito user pool | TV3 |

## 7. Thứ tự đề xuất

1. TV3 sửa B1, F2, F3, F4 trong `infra/staging/`, mở PR; TV1 sửa F1, F5 trong code, mở PR riêng.
2. TV3 làm theo `infra/README.md` mục 7.1: bootstrap, ECR (`hr-api`, thêm `hr-assistant` nếu xong F4), push image, `terraform plan`.
3. TV1 duyệt plan, TV3 `apply` theo thứ tự: `terraform apply -target=aws_ses_email_identity.sender`, bấm link xác minh AWS gửi tới `sender_email`, rồi mới apply phần còn lại. User pool dùng `email_configuration` qua SES (B1), địa chỉ chưa xác minh thì bước tạo pool có thể lỗi. SES còn sandbox nên xác minh luôn email của các thành viên demo. Dán kết quả `terraform plan` thật vào PR hoặc mục này để TV1 duyệt.
4. Cấu hình GitHub Variables (`infra/README.md` mục 6), chạy Deploy Staging với `run_seed = true`.
5. Smoke test theo mục 5 "Kiểm tra sau deploy" của từng `deploy.md`, theo thứ tự UC8 → UC1 → UC2 → UC3 → UC4 → UC5 → UC7 → UC6.
6. Diễn tập rollback (`infra/README.md` mục 7.3), rồi tắt staging khi không dùng (mục 5.3).

## 8. Biến môi trường trên staging

Ký hiệu: ✓ là có trong Terraform, ✗ là thiếu, – là không cần.

| Biến | API (ECS Fargate + ALB) | Worker (ECS) | Notification (ECS) | Assistant (ECS) | Mục |
|---|---|---|---|---|---|
| `NODE_ENV`, `DB_*`, `DB_SSL=require`, `AWS_REGION` | ✓ | ✓ | ✓ (`NOTIFICATION_DB_URL` trong secret, 26/11) | ✓ (`ASSISTANT_DB_URL` trong secret, 25/11) | F6 |
| `DB_PASSWORD`, `FIELD_ENCRYPTION_KEY` (secret) | ✓ | ✓ | – | – | |
| `AUTH_MODE`, `OIDC_*`, `CORS_ORIGIN` | ✓ | – | – | – | |
| `QUEUE_DRIVER=sqs`, `SQS_QUEUE_URL` | ✓ | ✓ (từ 26/11 worker nghe `SQS_IDENTITY_QUEUE_URL`) | ✓ (26/11) | – | F6 |
| `SQS_IDENTITY_QUEUE_URL` | ✓ (26/11) | ✓ (26/11) | – | – | F6 |
| `STORAGE_BUCKET`, `STORAGE_REGION` | ✓ | ✓ | – | ✓ (25/11) | F4 |
| `PROFILE_STORAGE_BUCKET` | ✓ (26/11, #151) | – | – | – | F3 |
| `SMTP_FROM` | – | – (từ 26/11 chuyển sang notification) | ✓ (26/11) | – | F6 |
| `MAIL_DRIVER=ses` | – | – (từ 26/11 chuyển sang notification) | ✓ (26/11) | – | F1, F6 |
| `IDP_ADMIN_DRIVER=cognito`, `COGNITO_USER_POOL_ID` | – | ✓ (26/11, #151) | – | – | F2 |
| `ASSISTANT_URL`, `ASSISTANT_INTERNAL_TOKEN` | ✓ (25/11) | – | – | ✓ (token) | F4 |
| `SQS_ASSISTANT_QUEUE_URL` | ✓ (25/11) | – | – | ✓ | F4 |
| `ASSISTANT_CONFIG_KEY`, `ASSISTANT_EMBEDDING_MODEL` | – | – | – | ✓ (25/11) | F4 |
| `TRUST_PROXY=2` | ✓ (30/11 CloudFront + ALB) | – | – | – | F5 |
| `OTEL_EXPORTER_OTLP_ENDPOINT`, `OTEL_SERVICE_NAME` (X-Ray, F7) | ✓ (30/11, `127.0.0.1:4318` qua ADOT sidecar) | ✓ (26/11, `127.0.0.1:4318`) | ✓ (26/11) | ✓ (26/11) | F7 |
| `RATE_LIMIT_*` | Dùng mặc định | – | – | – | |
