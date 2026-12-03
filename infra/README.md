# Hạ tầng Cloud AWS Staging bằng Terraform

Thư mục này chứa mã nguồn Infrastructure as Code (IaC) bằng **Terraform** để thiết lập toàn bộ môi trường Staging trên **Amazon Web Services (AWS)** cho dự án Enterprise HR Platform, tuân thủ quyết định kiến trúc [ADR-12](../docs/cloud/mapping.md).

> [!WARNING]
> **Trước `terraform apply` lần đầu** đọc [Rà soát trước khi deploy staging](../docs/cloud/staging-readiness.md) (25/11/2026):
> `cognito.tf` phải bật MFA bắt buộc và thêm `/callback` trước khi tạo user pool (B1); email, đồng bộ Cognito, bucket hồ sơ, trợ lý chính sách còn thiếu (F1–F4).

---

## 1. Cấu trúc thư mục

```
infra/
├── .gitignore               # Loại trừ *.tfstate, *.tfvars nhạy cảm, .terraform/
├── README.md                # Tài liệu hướng dẫn vận hành hạ tầng
├── bootstrap/               # Khởi tạo S3 Bucket & DynamoDB Table lưu remote state & lock
│   ├── main.tf
│   ├── outputs.tf
│   └── variables.tf
└── staging/                 # Toàn bộ tài nguyên môi trường Staging
    ├── main.tf              # Terraform block, provider AWS, random suffix, tags
    ├── variables.tf         # Khai báo biến đầu vào
    ├── terraform.tfvars.example # File mẫu cấu hình biến
    ├── outputs.tf           # Các đầu ra (URLs, IDs, ARNs - không lộ secret)
    ├── network.tf           # VPC, 2 Public Subnets, 2 Private Subnets, IGW, NAT instance t4g.nano
    ├── security_groups.tf   # Security Groups cho ALB, API, RDS, worker, notification, assistant
    ├── kms_secrets.tf       # KMS Key, random DB password, random FIELD_ENCRYPTION_KEY, Secrets Manager
    ├── rds.tf               # RDS PostgreSQL 16 db.t4g.micro, automated backup 7 ngày
    ├── ecr.tf               # ECR Repositories (hr-api, hr-web) & lifecycle policies
    ├── api.tf               # ECS Fargate Service & ALB cho API (ADR-19, thay thế App Runner)
    ├── sqs_worker.tf        # SQS Queue + DLQ, ECS Cluster & Fargate Service cho Worker
    ├── s3_cloudfront.tf     # S3 Bucket Frontend SPA & Docs, CloudFront Distribution (OAC)
    ├── cognito.tf           # Cognito User Pool, Web Client PKCE, 4 Groups & 4 Demo Users
    ├── budgets.tf           # AWS Budgets cảnh báo chi phí tại 25 / 40 / 50 USD
    └── iam_oidc.tf          # GitHub Actions OIDC Provider & IAM Deploy Role
```

---

## 2. Hướng dẫn khởi tạo Remote State (Bootstrap)

Trước khi chạy hạ tầng staging lần đầu, cần tạo S3 bucket và DynamoDB table để lưu trữ file trạng thái (`terraform.tfstate`) và khóa trạng thái (state locking):

### Bước 1: Khởi tạo bootstrap
```bash
cd infra/bootstrap
terraform init
terraform plan -out bootstrap.tfplan
terraform apply bootstrap.tfplan
```

### Bước 2: Kích hoạt S3 backend trong `staging/main.tf`
Lấy thông tin `backend_config_snippet` từ output của bước bootstrap, mở file `infra/staging/main.tf` và bỏ comment khối `backend "s3"`:

```hcl
terraform {
  backend "s3" {
    bucket         = "hr-platform-tfstate-staging-0nb2cc"
    key            = "staging/terraform.tfstate"
    region         = "ap-southeast-1"
    dynamodb_table = "hr-platform-tflocks-staging"
    encrypt        = true
  }
}
```

> [!NOTE]
> Backend S3 đã được khởi tạo và kích hoạt thành công trên tài khoản AWS staging với bucket `hr-platform-tfstate-staging-0nb2cc` và bảng DynamoDB `hr-platform-tflocks-staging`. Các thành viên khi làm việc chỉ cần chạy `terraform init` để đồng bộ state từ bucket này.

---

## 3. Quy trình triển khai Staging (`terraform plan` & `apply`)

> [!IMPORTANT]
> **Quy ước nhóm:** Chỉ chạy `terraform apply` sau khi Trưởng nhóm (TV1) duyệt kết quả `terraform plan`. Không tự ý apply trực tiếp.

### 3.1. Lưu ý quan trọng cho lần triển khai đầu tiên (Bootstrap Deployment)
Do **ECS Fargate API & Worker Task Definitions** yêu cầu image container đã tồn tại trong ECR (`hr-api:latest`), trong khi ECR repository mới được tạo lần đầu còn rỗng, quy trình triển khai lần đầu cần thực hiện theo 3 bước:

```bash
cd infra/staging
terraform init

# Bước 1 (chỉ làm sau khi TV1 đã duyệt plan): tạo trước ECR Repositories bằng -target
terraform apply -target=aws_ecr_repository.api -auto-approve   # chỉ có repo hr-api; web deploy thẳng lên S3

# Bước 1b: tạo địa chỉ gửi SES trước, rồi bấm link xác minh AWS gửi tới sender_email.
# User pool Cognito gửi email qua SES (B1), địa chỉ chưa xác minh thì bước tạo pool có thể lỗi.
terraform apply -target=aws_ses_email_identity.sender

# Bước 2: Đăng nhập ECR và push image ban đầu (:latest)
aws ecr get-login-password --region ap-southeast-1 | docker login --username AWS --password-stdin <aws_account_id>.dkr.ecr.ap-southeast-1.amazonaws.com
docker build -t <aws_account_id>.dkr.ecr.ap-southeast-1.amazonaws.com/hr-api:latest ./backend
docker push <aws_account_id>.dkr.ecr.ap-southeast-1.amazonaws.com/hr-api:latest

# Bước 3: Tạo plan toàn bộ tài nguyên còn lại và gửi TV1 duyệt
terraform plan -out plan.tfplan

# Bước 4: Áp dụng toàn bộ sau khi TV1 phê duyệt
terraform apply plan.tfplan
```

---

## 4. Danh sách tài nguyên triển khai

| Tài nguyên | Dịch vụ AWS | Cấu hình & Ghi chú |
|---|---|---|
| **Mạng (Network)** | VPC, Subnets, IGW, NAT | 1 VPC (`10.0.0.0/16`), 2 Public Subnets, 2 Private Subnets. 1 NAT instance `t4g.nano` (Amazon Linux 2023 ARM, IMDSv2, không SSH key) tại Public Subnet 1 thay cho NAT Gateway để giữ chi phí dưới hạn mức (ADR-12, phương án B2); cho các task ECS Fargate (API, worker, notification, assistant) gọi Cognito JWKS, Secrets Manager, SQS, SES và LLM API ra ngoài. |
| **Cơ sở dữ liệu** | RDS PostgreSQL 16 | Instance `db.t4g.micro`, 20 GB gp3 SSD, Single-AZ trong Private Subnet, Backup tự động lưu 7 ngày. |
| **Quản lý khóa & bí mật** | Secrets Manager & KMS | 1 Customer Managed KMS Key. Mật khẩu DB và khóa `FIELD_ENCRYPTION_KEY` (32 bytes base64) sinh ngẫu nhiên bảo mật, lưu trực tiếp vào Secrets Manager. |
| **Container Registry** | Amazon ECR | 1 Repository `hr-api` (API và worker dùng chung image), bật scan lỗ hổng khi push image, giữ tối đa 10 tags mới nhất. Web build tĩnh lên S3, không cần ECR. Trợ lý chính sách cần thêm `hr-assistant` (chưa có, F4). Notification service: `hr-notification` (F6, `notification.tf`). |
| **Backend API Compute** | Amazon ECS Fargate + Application Load Balancer (ADR-19, thay App Runner) | 0.5 vCPU, 1 GB RAM, 1–5 task tự co giãn theo CPU 70%, đặt trong Private Subnet nối RDS; ALB ở Public Subnet chỉ nhận từ CloudFront; nạp secrets từ Secrets Manager. |
| **Async Worker Compute** | ECS Fargate & SQS | Từ 26/11 (ADR-15 bước 1, F6): 2 SQS Standard Queue + DLQ (maxReceiveCount = 5): `leave-notifications` cho notification service (gửi email qua SES), `identity-sync` cho worker (đồng bộ Cognito). ECS Cluster chạy 2 Task Fargate 24/7, mỗi task 0.25 vCPU, 0.5 GB RAM: worker (`node dist/worker/main.js`, image `hr-api`) và notification (image `hr-notification`, thêm khoảng 9 USD/tháng nếu chạy 24/7, tắt cùng worker ngoài giờ demo theo mục 5.3). |
| **Frontend Web & Docs** | S3 & CloudFront | 2 S3 Buckets (Web SPA và Docs) chặn 100% public access. CloudFront OAC phân phối HTTPS toàn cầu, định tuyến SPA (rewrite 403/404 về `/index.html`). |
| **Định danh & Phân quyền** | Cognito User Pool | User Pool OIDC với Authorization Code + PKCE. 3 nhóm `employee`, `hr`, `admin` (chỉ để bắt MFA theo vai trò; quyền lấy từ database, ADR-18; quản lý suy ra từ cây tổ chức) và 4 tài khoản demo. |
| **Giám sát ngân sách** | AWS Budgets | Cảnh báo tự động gửi email tới ban quản trị khi chi phí chạm mốc **25 USD (50%)**, **40 USD (80%)**, và **50 USD (100%)**. |
| **CI/CD Deployment** | IAM OIDC Provider | Xác thực GitHub Actions qua OIDC Federation (không tạo static access keys lâu dài), cấp quyền tối thiểu để push ECR, cập nhật ECS, đồng bộ S3 và xóa cache CloudFront. |

### 4.1. Lưu ý về Amazon SES Sandbox & Kiểm thử Email trên Staging

Do tài khoản AWS mới mặc định nằm trong **Amazon SES Sandbox**:
1. **Người gửi (`var.sender_email`):** Phải là email thật được xác minh trong AWS SES Console (`Verified identities`), ví dụ email cá nhân của TV3 (Bảo).
2. **Người nhận:** SES Sandbox chỉ cho phép gửi tới các địa chỉ người nhận đã được xác minh trước trong AWS SES. Các tài khoản demo mang email nội bộ `@hr.local` sẽ bị SES từ chối gửi.
3. **Cách kiểm thử khi demo:**
   - *Cách 1 (Nhận email thật):* Thêm địa chỉ email cá nhân của người kiểm thử vào SES Verified Identities và cập nhật email của tài khoản demo tương ứng để nhận email thật.
   - *Cách 2 (Kiểm tra qua hệ thống giám sát):* Khi gửi tới `@hr.local` chưa xác minh, SES trả lỗi; notification service ghi nhận vào CloudWatch Logs (`/ecs/hr-platform-staging-notification`, thử 3 lần có giãn cách mỗi lượt nhận) và message sau 5 lần retry sẽ được chuyển vào Dead-Letter Queue (DLQ), kích hoạt CloudWatch Alarm `hr-platform-staging-sqs-dlq-messages`.

---

## 5. Hướng dẫn Deploy, Rollback và Tắt Staging để tiết kiệm chi phí

### 5.1. Triển khai ứng dụng (Deploy)
Pipeline CI/CD `.github/workflows/deploy-staging.yml` tự chạy khi có commit vào `dev` (trừ commit chỉ đổi `docs/**`, `*.md`; bật lại từ tuần 13, L4) và vẫn chạy tay được (Actions → Deploy Staging → Run workflow; input `image_tag`, `run_seed`, `skip_migration`). Hai lần chạy không chồng nhau (`concurrency: deploy-staging`). Các bước:
1. Build image backend, gắn tag theo commit SHA (`${{ github.sha }}`) và `latest`.
2. Push image lên ECR `hr-api`.
3. Chạy database migration một lần bằng task ECS Fargate (`node node_modules/typeorm/cli.js migration:run -d dist/database/data-source.js`; image không còn npm/npx).
4. Cập nhật ECS Fargate API, Worker và Notification trỏ sang image SHA mới, chờ `aws ecs wait services-stable`.
5. Build Web SPA với các biến môi trường của staging, đồng bộ file lên S3 và tạo invalidation trên CloudFront.
6. Kiểm tra probe `GET /api/v1/health` qua CloudFront HTTPS để đảm bảo hệ thống phản hồi HTTP 200 OK.

### 5.2. Khôi phục phiên bản trước (Rollback)
Khi phiên bản mới gặp sự cố:
1. Xác định commit SHA hoạt động ổn định trước đó (ví dụ: `abc1234`).
2. Vào GitHub Actions -> chọn workflow **Deploy Staging** -> bấm **Run workflow**, nhập tham số `IMAGE_TAG = abc1234`.
3. Pipeline sẽ trỏ lại ECS API, Worker và Notification sang image SHA cũ mà không cần build lại.
4. Nếu có migration lỗi, chạy ECS task revert: `node node_modules/typeorm/cli.js migration:revert -d dist/database/data-source.js`.

### 5.3. Quy trình tắt tạm thời Staging (Tiết kiệm ngân sách)
Khi không có lịch demo hoặc ngoài giờ làm việc, thực hiện các thao tác sau để giảm chi phí về mức tối thiểu (chi phí cố định vẫn duy trì ~$32.90/tháng gồm ALB, 2 IPv4 ALB, storage RDS, Secrets/KMS, Dashboard, Route 53 hosted zone của Cloud Map; xem chi tiết tại `docs/cloud/mapping.md` mục 3):
1. **Tạm dừng toàn bộ ECS Services (API, Worker, Notification; Assistant mặc định đã là 0):**
   ```bash
   aws ecs update-service --cluster hr-platform-staging-cluster --service hr-platform-staging-api --desired-count 0
   aws ecs update-service --cluster hr-platform-staging-cluster --service hr-platform-staging-worker --desired-count 0
   aws ecs update-service --cluster hr-platform-staging-cluster --service hr-platform-staging-notification --desired-count 0
   ```
   Event chờ trong SQS (giữ 4 ngày), bật lại thì gửi bù. Nhờ `lifecycle { ignore_changes = [desired_count] }` trên API service, `terraform apply` sẽ không ghi đè lại `desired_count`.
2. **Tạm dừng RDS PostgreSQL:**
   ```bash
   aws rds stop-db-instance --db-instance-identifier hr-platform-staging-db
   ```
   > **Lưu ý quan trọng:** AWS RDS chỉ giữ trạng thái `stopped` tối đa **7 ngày liên tục**, sau đó AWS sẽ **tự động khởi động lại DB instance**. Nếu không dùng quá 7 ngày, cần stop lại định kỳ (hoặc `terraform destroy` sau bảo vệ) để tránh phát sinh phí compute ngoài dự toán.
3. **Tạm dừng NAT instance** (sau khi đã dừng API và worker; public IP tự cấp được giải phóng nên không tính phí IPv4 khi dừng):
   ```bash
   aws ec2 stop-instances --instance-ids $(terraform output -raw nat_instance_id)
   ```
4. **Xóa toàn bộ hạ tầng (khi hoàn thành môn học):**
   ```bash
   cd infra/staging
   terraform destroy
   ```

---

## 6. Danh sách GitHub Secrets & Variables phục vụ CI/CD Staging

Sau khi chạy `terraform apply`, lấy các giá trị từ `terraform output` để cấu hình trong repository Settings (mục **Secrets and variables -> Actions**):

| Tên biến / Secret | Loại | Giá trị lấy từ Terraform Output | Mục đích sử dụng |
|---|---|---|---|
| `AWS_DEPLOY_ROLE_ARN` | Secret | `github_actions_role_arn` | IAM Role ARN để GitHub Actions assume qua OIDC |
| `AWS_REGION` | Variable | `ap-southeast-1` (hoặc biến cấu hình) | AWS Region của staging |
| `STAGING_API_BASE_URL` | Variable | `https://${aws_cloudfront_distribution.web.domain_name}` | Base URL CloudFront phục vụ health check |
| `STAGING_API_URL` | Variable | `api_url` (`https://${aws_cloudfront_distribution.web.domain_name}/api/v1`) | Endpoint API REST HTTPS cung cấp cho Web bundle (`VITE_API_URL`) |
| `API_SERVICE_NAME` | Variable | `api_service_name` (`hr-platform-staging-api`) | Tên ECS service của API để trigger deploy |
| `STAGING_OIDC_AUTHORITY` | Variable | `cognito_user_pool_endpoint` | URL OIDC Issuer của Cognito cung cấp cho Web (`VITE_OIDC_AUTHORITY`) |
| `STAGING_OIDC_CLIENT_ID` | Variable | `cognito_client_id` | Cognito Web Client ID (`VITE_OIDC_CLIENT_ID`) |
| `VITE_OIDC_LOGOUT_URL` | Variable | `oidc_logout_url` | URL đăng xuất Cognito Hosted UI |
| `S3_WEB_BUCKET` | Variable | `s3_web_bucket` | Tên S3 Bucket lưu trữ mã tĩnh frontend Web SPA |
| `CLOUDFRONT_DISTRIBUTION_ID` | Variable | ID từ `aws_cloudfront_distribution.web` | ID CDN CloudFront cần xóa cache (invalidation) khi deploy |

---

## 7. Kế hoạch triển khai AWS Staging Tuần 12–13 (Rollout Plan)

Căn cứ quyết định của Nhóm trưởng (10/11/2026), hạ tầng AWS Staging được lùi thời điểm khởi tạo sang **Tuần 12 và 13** nhằm tối ưu chi phí thẻ Debit (~60 USD). Dưới đây là kế hoạch chi tiết cho giai đoạn này:

### 7.1. Thứ tự các bước triển khai (Đầu tuần 12)

| Bước | Nội dung công việc | Người thực hiện | Thời gian ước tính | Tiêu chí nghiệm thu |
|---|---|---|---|---|
| **1** | Khởi tạo Remote State Bootstrap (`infra/bootstrap/`) | TV3 (Bảo) | 15 phút | S3 bucket & DynamoDB table khóa trạng thái hoạt động |
| **2** | Kích hoạt S3 backend và tạo trước ECR Repository | TV3 (Bảo) | 15 phút | `terraform apply -target=aws_ecr_repository.api` thành công (chỉ giữ `hr-api`, web deploy lên S3) |
| **3** | Build và push image khởi tạo (`:latest`) lên ECR | TV3 (Bảo) | 20 phút | ECR `hr-api` có ít nhất 1 image tag `:latest` |
| **4** | Chạy `terraform plan` toàn bộ staging và gửi review | TV3 (Bảo) | 10 phút | Gửi dòng nguyên văn `Plan: N to add, 0 to change, 0 to destroy` cho TV1 duyệt trước khi chạy bước 5 |
| **5** | Áp dụng hạ tầng staging (`terraform apply`) | TV3 (Bảo) | 25 phút | Toàn bộ 40+ tài nguyên AWS tạo thành công (ECS Fargate + ALB per ADR-19) |
| **6** | Cấu hình GitHub Actions Secrets & Variables | TV3 (Bảo) | 10 phút | Đủ các biến theo bảng mục 6 trong repo settings |
| **7** | Kích hoạt tự động deploy hoặc chạy tay pipeline | TV3 & TV1 | 15 phút | Workflow `deploy-staging.yml` chạy qua và API health check 200 |
| **8** | Chạy seed dữ liệu mẫu 2,000 nhân viên trên AWS RDS | TV1 (Dương) | 10 phút | DB RDS có đủ 2,000 nhân viên và 4 tài khoản demo |
| **9** | Smoke test staging với 4 tài khoản | TV4 (Duy) | 45 phút | Đăng nhập 4 vai trò, thử luồng nghỉ phép và xem tài liệu |

### 7.2. Dự toán chi phí và lịch trình bật/tắt (2 tuần: Tuần 12 & 13)

- **Dự toán tổng:** Xem chi tiết tại `docs/cloud/mapping.md` mục 3: chạy 24/7 danh định là **~$94.02 USD/tháng**; với quy trình tắt ngoài giờ demo (chi phí cố định ~$32.90 + biến đổi ~40–80h demo ~$3.35–$6.70), tổng dự toán cả tháng là **~$36.25 – $39.60 USD/tháng** (nằm dưới AWS Budgets 50 USD và hạn mức thẻ ~60 USD).
- **Lịch trình bật/tắt cụ thể:**
  - *Giờ bật (Active hours):* 08:30 – 18:00 các ngày kiểm thử và buổi báo cáo/bảo vệ đồ án.
  - *Quy trình tắt cuối ngày (18:00):* Thực hiện tuần tự theo mục 5.3:
    1. Dừng các ECS services: `aws ecs update-service --cluster hr-platform-staging-cluster --service hr-platform-staging-api --desired-count 0`, tương tự cho worker, notification, assistant.
    2. Stop RDS PostgreSQL (`aws rds stop-db-instance --db-instance-identifier hr-platform-staging-db`). *(Lưu ý: RDS sẽ tự bật lại sau 7 ngày bị stop).*
    3. Stop NAT instance (`aws ec2 stop-instances --instance-ids <nat_instance_id>`).
  - *Quy trình bật lại đầu ngày:* Khởi động theo thứ tự: NAT instance -> RDS instance (chờ available) -> Scale ECS services lại (`desired-count = 1` cho API, worker và notification).

### 7.3. Kịch bản diễn tập Rollback (Tuần 12)

Nhóm sẽ thực hiện một lượt diễn tập rollback có kiểm soát trong Tuần 12 mà không cần tạo commit lỗi hay dùng nhánh test:
1. Nhóm deploy một commit mới trên nhánh `dev` qua workflow Deploy Staging như bình thường và kiểm tra hệ thống hoạt động ổn định với version mới.
2. Để diễn tập rollback: TV3 vào GitHub Actions -> chọn workflow **Deploy Staging** -> bấm **Run workflow** (kích hoạt thủ công `workflow_dispatch`), nhập tham số `IMAGE_TAG` là commit SHA của bản build trước đó.
3. Pipeline sẽ trỏ lại ECS API, Worker và Notification sang image SHA cũ mà không cần build lại image.
4. Đo thời gian ECS API và Worker cập nhật xong (`services-stable`), TV4 kiểm tra lại endpoint `/health` và giao diện web để xác nhận hệ thống đã khôi phục về trạng thái ổn định trong vòng < 5 phút.

### 7.4. Kế hoạch dọn dẹp hoàn toàn sau Tuần 13 (Teardown)

Ngay sau buổi bảo vệ đồ án kết thúc (sau ngày 7/12/2026):
1. **Chạy `terraform destroy`:**
   ```bash
   cd infra/staging
   terraform destroy -auto-approve
   ```
2. **Dọn dẹp ECR Images & S3 Buckets:**
   - Xóa các image còn lưu trong ECR Repositories.
   - Xóa S3 bucket bootstrap và DynamoDB lock table trong `infra/bootstrap/` bằng `terraform destroy`.
3. **Kiểm tra AWS Budgets & Billing Console:**
   - Đảm bảo không còn tài nguyên nào chạy ngầm (NAT, Elastic IP, RDS snapshot giữ lại).
   - Xác nhận hóa đơn cuối cùng và đóng tài khoản hoặc hủy liên kết thẻ thanh toán để an toàn 100%.

### 7.5. Quản lý Workflow Deploy trong giai đoạn chuyển tiếp

- Từ Tuần 10 đến hết Tuần 12: Workflow `.github/workflows/deploy-staging.yml` chỉ được kích hoạt thủ công (`workflow_dispatch`), không tự động chạy khi merge vào `dev` để tránh gây báo lỗi đỏ cho các PR code và docs. Từ tuần 13 (L4) tự chạy khi merge vào `dev`.
- Khi hạ tầng AWS sẵn sàng ở đầu Tuần 12: TV3 sẽ bật lại trigger tự động `push: branches: [dev]` trong workflow.
