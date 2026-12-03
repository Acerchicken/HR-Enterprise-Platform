# UC8 – Đăng nhập và tài khoản: triển khai

> Cách chạy chung, staging, rollback chung: [README](../README.md#môi-trường). File này chỉ ghi phần riêng của UC8.
> Quyết định: [ADR-17](../../architecture/adr/ADR-17-authentication.md).

## 1. Thành phần

| Thành phần | Phần của UC8 |
|---|---|
| API (`backend/src/modules/identity`) | `TokenVerifier`, `IdentityService`, `RoleAdminController`, `AccountController`; `idp-admin/` driver `keycloak`, `cognito`, `none` |
| Worker | `IdentitySync` (`backend/src/worker/identity-sync.ts`) nhận event tài khoản trên cùng queue với email nghỉ phép |
| Web (`frontend/src/auth`, route `/callback`) | Đăng nhập, đăng xuất, tự gia hạn, tự đăng xuất khi không thao tác (`idle.tsx`), màn hình lỗi `/callback`; dòng "Tài khoản đăng nhập" trong hồ sơ (`profile/AccountRow.tsx`) |
| Database | `iam.user_account` thêm `idp_status`, `invited_at`, `idp_synced_at`, `idp_error` (migration `AccountLifecycle`); `iam.role_assignment` thêm `granted_by`, `granted_at`, `reason` (migration `RoleAssignmentAudit`) |
| Dịch vụ ngoài | Keycloak (local), Cognito + Managed Login (staging), Mailpit (local), SES (staging), Lambda Post-authentication (staging) |

## 2. Biến môi trường

Đầy đủ ở [`configuration.md`](../../development/configuration.md). Biến thêm cho UC8 đánh dấu *(mới)*.

| Biến | Local | Staging | Thiếu thì sao |
|---|---|---|---|
| `AUTH_MODE` | `oidc` (hoặc `dev`) | `oidc` | Mặc định `oidc` |
| `VITE_OIDC_AUTHORITY`, `VITE_OIDC_CLIENT_ID` | `http://localhost:8080/realms/hr`, `hr-web` | Issuer của user pool, ID app client | Web không đăng nhập được |
| `VITE_OIDC_LOGOUT_URL` | Trống | `https://<domain>.auth.ap-southeast-1.amazoncognito.com/logout` | Đăng xuất không kết thúc phiên Cognito |
| `VITE_IDLE_TIMEOUT_MINUTES` *(mới)* | `30` | `30` | Mặc định 30 |
| `IDP_ADMIN_DRIVER` *(mới)* | `keycloak` | `cognito` | `none`: không tạo, khóa tài khoản tự động |
| `KEYCLOAK_ADMIN_URL`, `KEYCLOAK_REALM`, `KEYCLOAK_ADMIN_CLIENT_ID`, `KEYCLOAK_ADMIN_CLIENT_SECRET` *(mới)* | `http://keycloak:8080`, `hr`, `hr-api-admin`, `dev-only-hr-api-admin-secret` (đặt sẵn trong `docker-compose.yml`) | – | Thiếu secret thì worker không khởi động |
| `COGNITO_USER_POOL_ID` *(mới)* | – | Output Terraform | Driver cognito không khởi động |
| `IDP_SYNC_ATTEMPTS`, `IDP_SYNC_RETRY_DELAY_MS` *(mới)* | `5`, `1000` | `5`, `1000` | Dùng mặc định |

Chưa tách queue riêng `identity-sync`: event tài khoản đi chung queue với email nghỉ phép (`QUEUE_DRIVER`). Tách queue và DLQ riêng
trên staging là phần của TV3 (mục 3).

## 3. Hạ tầng

> Các dòng Staging dưới đây là **yêu cầu**. Rà 25/11: `cognito.tf`, `sqs_worker.tf` chưa có phần lớn (MFA, admin-only,
> `explicit_auth_flows`, `/callback`, SES, token, quyền `cognito-idp`, biến worker). Xem B1, F2 trong
> [staging-readiness](../../cloud/staging-readiness.md); B1 phải xong trước `apply` lần đầu.

| Môi trường | Tài nguyên | File |
|---|---|---|
| Local | Realm `hr`: bỏ realm role `manager` (ADR-18), client `hr-api-admin` (service account có `manage-users`, `view-users`, `view-realm` của `realm-management`), SMTP Mailpit, `resetPasswordAllowed`, event đăng nhập; `passwordPolicy`, `failureFactor: 5`, `waitIncrementSeconds: 900`, `ssoSessionMaxLifespan: 36000` (đã xong ở `infra/idp-hardening`); **Conditional OTP cho `hr`, `admin`** qua luồng `browser-conditional-otp` (đã xong ở `infra/idp-mfa`, N8) | `keycloak/realm-hr.json` |
| Local | Worker đặt `IDP_ADMIN_DRIVER=keycloak` và biến Keycloak | `docker-compose.yml` |
| Staging | User pool: `user_pool_tier = "ESSENTIALS"`, `allow_admin_create_user_only = true`, `require_uppercase = true`, `mfa_configuration = "ON"` + `software_token_mfa_configuration`, `account_recovery_setting` (`verified_email`), `email_configuration` qua SES, `temporary_password_validity_days = 7` (đã cấu hình trong `infra/idp-hardening`) | `infra/staging/cognito.tf` |
| Staging | App client: `callback_urls` thêm `/callback` (localhost và CloudFront), `explicit_auth_flows = ["ALLOW_REFRESH_TOKEN_AUTH"]`, token 15 phút / refresh 10 giờ (`token_validity_units`) (đã cấu hình trong `infra/idp-hardening`) | `infra/staging/cognito.tf` |
| Staging | Managed Login (domain `managed_login_version = 2`); Terraform AWS provider `5.100.0` chưa hỗ trợ resource branding nên bật default branding qua AWS CLI/API (`create-managed-login-branding --use-cognito-provided-values`, branding ID `da12da18-6839-4f2d-bcbf-b3623e9bc3c3`). Biến `VITE_OIDC_LOGOUT_URL` giữ URL gốc `/logout` (không nối sẵn query để tránh trùng `client_id` khi frontend điều hướng) | `infra/staging/cognito.tf`, `infra/staging/outputs.tf` |
| Staging | SQS `identity-sync` + DLQ (5 lần), subscription SNS `hr-events` lọc `event_type` `EmployeeCreated`, `EmployeeTerminated`, `EmployeeReinstated`, `EmployeeEmailChanged`, `AccountInviteRequested`, `RoleGranted`, `RoleRevoked` (spec mục 9.2) | `infra/staging/sqs_worker.tf` |
| Staging | IAM worker: `cognito-idp:AdminCreateUser`, `AdminUpdateUserAttributes`, `AdminAddUserToGroup`, `AdminRemoveUserFromGroup`, `AdminDisableUser`, `AdminEnableUser`, `AdminUserGlobalSignOut`, `AdminGetUser`, `ListUsers` trên ARN user pool | `infra/staging/sqs_worker.tf` |
| Staging | Lambda Post-authentication → SNS `hr-events` (nhánh `infra/idp-auth-events`) | đề xuất `infra/staging/cognito_triggers.tf` |

## 4. Các bước

- **Migration:** `AccountLifecycle`, `RoleAssignmentAudit` chạy tự động khi API khởi động; dòng `user_account` có sẵn thành
  `ACTIVE`. Sau khi bỏ đọc vai trò từ token, ai đang có quyền HR, ADMIN chỉ nhờ nhóm trên IdP sẽ mất quyền: trước khi deploy
  `feat/uc8-roles-from-db`, đối chiếu nhóm `hr`, `admin` trên IdP với `iam.role_assignment` và thêm dòng còn thiếu (seed đã có 4
  tài khoản demo).
- **ADMIN đầu tiên** (môi trường mới, ADR-18): `npm run grant-admin -- <email công ty>` (local) hoặc
  `node dist/database/grant-admin.js <email>` bằng task ECS một lần (staging; không dùng exec vào container,
  lệnh ở [staging-readiness mục 5](../../cloud/staging-readiness.md#5-lệnh-chạy-một-lần-trên-staging)). Người đó phải có hồ sơ chưa nghỉ việc. Seed local đã
  có `admin@hr.local`.
- **Local:** Keycloak chỉ import `realm-hr.json` khi realm chưa có, nên sau khi đổi file realm (ví dụ `passwordPolicy`, chống dò mật khẩu ở #150) phải tạo lại
  container: `docker compose up -d --force-recreate keycloak` (container không gắn volume dữ liệu nên realm được import lại từ đầu; tài khoản tạo thêm trên Keycloak sẽ mất). Mở Mailpit (8025) để xem thư mời (tiêu đề mặc định của Keycloak "Update Your Account") và thư đặt lại mật khẩu. Sau khi có
  Conditional OTP (`infra/idp-mfa`), đăng nhập `hr@hr.local` hoặc `admin@hr.local` lần đầu sẽ phải quét mã QR TOTP (AC-8.5.1), các lần sau nhập mã 6 số (AC-8.5.2); `employee@hr.local` đăng nhập bình thường không bị hỏi (AC-8.5.3).
- **Staging:** SES phải xác minh địa chỉ gửi trước khi tạo user pool: `terraform apply -target=aws_ses_email_identity.sender`, bấm link xác minh, rồi apply phần còn lại ([infra/README.md mục 3.1](../../../infra/README.md)) (SES sandbox chỉ gửi tới địa chỉ đã xác minh: xác minh luôn email
  của các thành viên dùng để demo). Mật khẩu demo đọc từ Secrets Manager `…/cognito-demo-credentials`; lần đầu đăng nhập phải
  đăng ký TOTP, ghi lại cách làm trong `infra/README.md`.

## 5. Kiểm tra sau deploy (smoke test)

1. Mở web, đăng nhập `employee@hr.local`: vào được trang chủ, không lỗi `redirect_mismatch`.
2. Đăng nhập `hr@hr.local`: bị hỏi mã TOTP.
3. "Quên mật khẩu" với một email demo: nhận được thư (Mailpit hoặc hộp thư đã xác minh trên SES).
4. HR tạo nhân viên thử: trong 1 phút có thư mời; cho nghỉ việc: đăng nhập lại bị từ chối.
5. ADMIN cấp `HR` cho một người trên trang Phân quyền: người đó vào được trang HR ngay; trong 1 phút có trong nhóm `hr` trên IdP.
6. `aws cognito-idp describe-user-pool-client`: `ExplicitAuthFlows` chỉ có `ALLOW_REFRESH_TOKEN_AUTH`.

**Kết quả kiểm tra staging (02–03/12/2026 trên `https://d2lu1u91xvflv5.cloudfront.net`):**
- Đạt mục 1–2 (kiểm `1/4` tài khoản demo là `hr@hr.local`, đồng thời đã đặt lại TOTP bằng `admin-delete-software-token` ngày 03/12 và tạo tài khoản staging riêng cho TV2/TV4 tự quét QR): sau khi bật default branding cho Managed Login v2 và sửa `VITE_OIDC_LOGOUT_URL` bỏ query lặp, trang đăng nhập không có nút Đăng ký ([cognito-login-no-signup.png](evidence/cognito-login-no-signup.png)), lần đầu hiển thị QR TOTP ([cognito-mfa-1-qr.png](evidence/cognito-mfa-1-qr.png), đã che mã QR), nhập sai `000000` bị từ chối `Invalid input: Invalid or expired code entered. Try again.` ([cognito-mfa-2-invalid.png](evidence/cognito-mfa-2-invalid.png)), nhập đúng mã 6 số vào trang chủ thành công ([cognito-mfa-3-success.png](evidence/cognito-mfa-3-success.png)).
- Đạt mục 6: `ExplicitAuthFlows = ["ALLOW_REFRESH_TOKEN_AUTH"]`.
- Ghi chú RDS: đã cấp quyền `LOGIN` và đặt mật khẩu cho `assistant_svc`, `notification_svc` từ Secrets Manager; 24 tài khoản seed ban đầu đã có trong `iam.user_account`, cộng thêm các tài khoản staging riêng cấp cho TV2/TV4.
- SES (mục 3 / F1): `<email người gửi staging>` đã đạt trạng thái `Success` ngày `03/12/2026` và gửi thử thư qua SQS → `notification` ECS → SESv2 thành công (`SentLast24Hours = 1.0`; môi trường sandbox vẫn cần xác minh email người nhận nếu thử gửi tới địa chỉ thật).

## 6. Rollback và sự cố

- Cấu hình IdP: revert commit Terraform rồi `apply`; realm local: import lại bản cũ.
- **Không đổi tại chỗ được:** Cognito chỉ cho đặt MFA bắt buộc (`ON`) lúc tạo user pool, và không đổi `ON` sang `OFF`, `OPTIONAL`
  sau đó. Vì vậy phải khai báo `mfa_configuration = "ON"` trước lần `apply` đầu tiên (staging chưa `apply`, tạo T3 24/11). Đổi sau
  đó thì Terraform tạo lại pool: mất mọi tài khoản và TOTP đã đăng ký.
- Consumer `identity-sync` lỗi: hồ sơ vẫn lưu, đăng nhập của người cũ không ảnh hưởng; message nằm trong DLQ, sửa xong thì chuyển
  lại về queue (redrive).
- IdP ngừng: không đăng nhập mới được; phiên còn hạn vẫn dùng (JWKS được cache, SRS mục 6.14).

## 7. Còn thiếu

Phần staging ở mục 3 (Cognito, SQS, IAM, SES) và cấu hình realm còn lại (mật khẩu, khóa, OTP); người làm theo mục 4 của
[`requirements.md`](requirements.md). Code của ứng dụng (API, worker, web, driver) đã có.
