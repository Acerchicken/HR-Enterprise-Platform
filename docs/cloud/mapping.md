# Ánh xạ năng lực hệ thống sang dịch vụ Cloud & Ước tính chi phí (AWS)

Tài liệu này hiện thực hóa quyết định kiến trúc [ADR-12](../architecture/adr/ADR-12-cloud-provider.md), ánh xạ 7 năng lực cốt lõi (capabilities) từ kiến trúc v1 sang các dịch vụ cụ thể trên **Amazon Web Services (AWS)** và lập bảng dự toán chi phí chi tiết hàng tháng cho môi trường Staging/Production.

---

## 1. Bảng ánh xạ 7 Năng lực cốt lõi (Capability Mapping)

Hệ thống tuân thủ nguyên tắc không bị khóa chặt vào nhà cung cấp (vendor lock-in) bằng cách sử dụng các chuẩn công nghệ mở: container OCI, cơ sở dữ liệu quan hệ PostgreSQL chuẩn, giao thức xác thực OIDC, và API lưu trữ S3-compatible.

| # | Năng lực (Capability) | Thành phần hệ thống | Dịch vụ Local (Docker) | Dịch vụ Cloud (AWS) | Lý do lựa chọn & Cấu hình |
|---|---|---|---|---|---|
| **1a** | **API Hosting & Compute** | Backend API (Modular Monolith) | Node.js container (`Dockerfile`) | **Amazon ECS Fargate + ALB** | Container serverless đặt trong Private Subnet sau Application Load Balancer và CloudFront ([ADR-19](../architecture/adr/ADR-19-api-compute-ecs-alb.md), phương án L7). CloudFront chuyển tiếp `/api/*` về ALB, giải quyết triệt để Mixed Content HTTPS; ALB chỉ nhận từ CloudFront IP (`pl-31a34658`). Cấu hình: 0.25–0.5 vCPU, 0.5–1 GB RAM, auto-scaling 1–5 tasks theo CPU 70% ([ADR-06](../architecture/adr/ADR-06-availability-50-rps.md), NFR-3.2). |
| **1b** | **Worker Compute** | Notification & Outbox Worker | Node.js worker (`worker/`) | **Amazon ECS Fargate** | Worker cần chạy ngầm liên tục để polling message từ queue SQS. App Runner sẽ tự động giảm (throttle) CPU khi không có request HTTP đến, nên không phù hợp cho worker. ECS Fargate chạy 1 Task độc lập 24/7 đặt trong Private Subnet với chi phí cố định thấp. Cấu hình: 0.25 vCPU, 0.5 GB RAM. |
| **2** | **Relational Database** | Dữ liệu nhân sự, tổ chức, đơn nghỉ phép, số dư, audit | PostgreSQL 16 container (`postgres:16-alpine`) | **Amazon RDS for PostgreSQL 16** | Dịch vụ CSDL quan hệ managed hoàn toàn; hỗ trợ extension `pgvector` cho RAG ở tuần 12; tự động sao lưu hàng ngày (Automated Backup) và khôi phục về điểm thời gian bất kỳ (PITR) đáp ứng RPO ≤ 1 giờ, RTO ≤ 4 giờ ([ADR-00](../architecture/adr/ADR-00-managed-services.md)). Cấu hình: `db.t4g.micro`, 20 GB SSD gp3, Single-AZ đặt trong Private Subnet. |
| **3** | **Object Storage** | Kho tài liệu chính sách HR & hồ sơ nhân viên | MinIO (`docker-compose.yml`) | **Amazon Simple Storage Service (S3)** | Độ bền 99.999999999% (11 9's), mã hóa at-rest SSE-KMS (`aws_kms_key.main`, S3 Bucket Key) cho cả bucket tài liệu và bucket hồ sơ. Trình duyệt PUT trực tiếp qua Presigned URL (FR-5.1, [ADR-13](../architecture/adr/ADR-13-document-storage.md)), tải xuống stream qua API sau khi kiểm quyền (DR-06). Cấu hình: Bucket `hr-platform-staging-docs-*`, CORS cho domain CloudFront, Block Public Access bật 100%, IAM quyền hạn tối thiểu cho App Runner và Worker. |
| **4** | **Identity & Access Management (OIDC)** | Xác thực người dùng, cấp phát JWT, vai trò người dùng | Keycloak container (`quay.io/keycloak/keycloak:26.0.7`) | **Amazon Cognito User Pool** | Tuân thủ chuẩn OpenID Connect (OIDC) với Authorization Code Grant + PKCE. Miễn phí vĩnh viễn cho 50,000 người dùng hàng tháng (MAU). **Lưu ý kỹ thuật:** Access token của Cognito không có claim `azp` mà sử dụng `client_id`, nhóm người dùng nằm trong mảng `cognito:groups` (thay vì `realm_access.roles`). Module identity của backend được TV1 cập nhật tương thích ở nhánh `feat/auth-cognito` (tuần 9) để chạy linh hoạt cả Keycloak (local) và Cognito (staging). |
| **5** | **Asynchronous Messaging & Queue** | Outbox pattern, hàng đợi gửi email & trích xuất văn bản | RabbitMQ container (`rabbitmq:3-management-alpine`) | **Amazon Simple Queue Service (SQS) & Amazon SES** | Dịch vụ hàng đợi serverless, độ trễ thấp, tích hợp sẵn Dead-Letter Queue (DLQ). Miễn phí 1,000,000 requests/tháng. Worker gửi email thông báo nghỉ phép qua Amazon SES API (gửi qua AWS SDK bằng ECS task role, `MAIL_DRIVER=ses`). Cấu hình: Standard Queue `hr-leave-notifications` + DLQ, SES email identity. |
| **6** | **Observability & Logging** | Thu thập log ứng dụng, audit trail, giám sát chỉ số (RPS, latency p95) | Console logs / Container logs | **Amazon CloudWatch** (Logs & Metrics) & **Amazon SNS** | Thu thập tập trung log của backend và worker; 5 CloudWatch Metric Alarms (API 5xx, latency p95 > 1000ms, RDS CPU > 80%, RDS connections > 80, SQS DLQ > 0) gửi thông báo về SNS Topic tới email ban quản trị. Đặt log retention 14 ngày cho môi trường staging để tối ưu chi phí. |
| **7** | **Secrets & Key Management** | Khóa mã hóa cột nhạy cảm (CCCD, lương) & thông tin kết nối DB | Biến môi trường local (`.env`) | **AWS Secrets Manager** & **AWS Key Management Service (KMS)** | Quản lý vòng đời khóa bí mật tập trung. Khóa AES-256 mã hóa trường nhạy cảm theo [ADR-08](../architecture/adr/ADR-08-field-encryption.md) được bảo vệ bằng KMS CMK (Customer Managed Key), tách biệt hoàn toàn khỏi database và log. |
| **+** | **Edge & Static Hosting** | Frontend Web (React SPA) & Phân phối nội dung | Nginx container (`frontend/Dockerfile`) | **Amazon S3** + **Amazon CloudFront** | Lưu trữ mã nguồn tĩnh (HTML/JS/CSS) trên S3 bucket và phân phối qua CDN CloudFront toàn cầu; tích hợp chứng chỉ SSL/TLS miễn phí từ AWS Certificate Manager (ACM). |

---

## 2. Kiến trúc Mạng & Lưu lượng ra của ECS Fargate (Egress Networking)

Theo [ADR-19](../architecture/adr/ADR-19-api-compute-ecs-alb.md), toàn bộ các container backend (**ECS Fargate API, Worker, Notification, Assistant**) đều được đặt trong **Private Subnet** với `assign_public_ip = false` để bảo vệ khỏi truy cập trực tiếp từ Internet và tiết kiệm phí Public IPv4. Do đó, ***toàn bộ lưu lượng ra (egress traffic) của các ECS task phải đi qua VPC***.
API Backend và các Worker cần gọi ra các dịch vụ phụ trợ:
- **Amazon Cognito:** Cần tải JWKS public keys (`https://cognito-idp.<region>.amazonaws.com/...`) để xác thực chữ ký token. AWS Cognito IDP **không hỗ trợ** Interface VPC Endpoint (PrivateLink), do đó bắt buộc phải có đường ra Internet.
- **AWS Secrets Manager, Amazon SQS, Amazon SES & ECR:** Có hỗ trợ Interface VPC Endpoint, nhưng chi phí ~$7.20/tháng cho mỗi endpoint/AZ (nhiều dịch vụ sẽ tốn >$30/tháng).
- **Amazon S3:** Hỗ trợ Gateway VPC Endpoint miễn phí ($0.00).

### Phân tích và lựa chọn giải pháp:
- *Phương án A (Chỉ dùng VPC Endpoints):* Tiết kiệm chi phí NAT, nhưng API không thể gọi Cognito JWKS vì Cognito không có VPC Endpoint private. Nếu dùng phương án này thì bắt buộc phải cấu hình cache JWKS vĩnh viễn hoặc tải sẵn file certs tĩnh vào image, phá vỡ tính năng xoay vòng khóa tự động (key rotation) của OIDC.
- *Phương án B1 (AWS NAT Gateway Managed):* Chi phí cố định ~$32.40/tháng + phí dữ liệu, làm tổng chi phí vượt quá hạn mức thanh toán thẻ (~60 USD).
- *Phương án B2 (NAT Instance `t4g.nano` đặt tại Public Subnet):* Cung cấp kết nối Internet ra ngoài an toàn cho Private Subnet chứa toàn bộ ECS Fargate tasks (API, Worker, Notification, Assistant). Các container gọi được cả Cognito JWKS, Secrets Manager, SQS, SES và pull image ECR liền mạch, chuẩn enterprise. Chi phí ~$0.0053/h × 730h ≈ $3.87 + ổ gp3 8 GB ≈ $0.77 + **1 public IPv4 của chính NAT instance $3.65** ≈ **$8.30/tháng**. Dùng public IP tự cấp (không Elastic IP) nên khi stop NAT ngoài giờ demo thì không bị tính phí instance lẫn IPv4.

=> **Quyết định:** Nhóm chọn **Phương án B2 (NAT Instance `t4g.nano` / Single-AZ NAT tối ưu chi phí)** cho môi trường Staging nhằm đảm bảo tính ổn định, đúng chuẩn kiến trúc OIDC và giữ tổng chi phí hàng tháng dưới 60 USD.

### Cấu hình chi tiết các thành phần mạng:
1. **Amazon RDS for PostgreSQL:** Nằm trong **Private Subnet** (không gán Public IP), chỉ nhận traffic cổng 5432 từ Security Group của ECS Fargate API, Worker, Notification và Assistant.
2. **Backend API (Amazon ECS Fargate + ALB):** Đặt trong **Private Subnet** (`assign_public_ip = false`), nhận lưu lượng nội bộ qua ALB (`hr-platform-staging-alb`, chỉ mở ingress cho CloudFront origin-facing prefix list `pl-31a34658`). Toàn bộ outbound traffic đi qua NAT Instance để gọi Cognito JWKS, Secrets Manager, SQS.
3. **Worker & Notification (Amazon ECS Fargate):** Triển khai trong **Private Subnet** với `Assign Public IP = DISABLED`. Toàn bộ outbound traffic đi qua NAT chung với API. Phương án này an toàn hơn (container không có Public IP) và **tiết kiệm hoàn toàn phí Public IPv4** ($0.00/tháng thay vì $3.65/task/tháng).
4. **Amazon S3:** Kết nối qua **Gateway VPC Endpoint** miễn phí ($0.00).
5. **Dịch vụ Email trên Staging:** Triển khai **Amazon SES Email Identity** (email người gửi đã xác minh trong SES console); ECS Notification service gửi email qua **Amazon SES API** (sử dụng AWS SDK với ECS task role, `MAIL_DRIVER=ses`), không sử dụng SMTP credentials để tránh phải quản lý và lưu trữ thông tin đăng nhập SMTP riêng. Trong chế độ sandbox của SES, cả email người gửi và người nhận thử nghiệm đều cần được xác minh trước trong AWS Console.

---

## 3. Dự toán chi phí hàng tháng (Monthly Cost Breakdown)

Dựa trên phân tích workload tuần 5:
- Quy mô doanh nghiệp: ~2,000 nhân viên, 1,200 người dùng hoạt động hàng ngày (DAU).
- Lưu lượng: trung bình ≈ 0.5 RPS, peak ≈ 10 RPS, thiết kế hệ thống chịu tải 50 RPS.
- Dữ liệu: ~2 GB tài liệu PDF, ~1.25 triệu bản ghi audit/năm.

Bảng dự toán chi phí ước tính tại region **ap-southeast-1 (Singapore)** (đơn vị: USD/tháng):

| Dịch vụ AWS | Cấu hình & Thông số sử dụng | Chi phí dự kiến / tháng (24/7) | Ghi chú tối ưu |
|---|---|---|---|
| **Application Load Balancer (ALB)** | 1 ALB đặt tại 2 Public Subnet, cân bằng tải HTTP cho ECS API | **$16.20** | Cố định ~$0.0225/giờ + LCU; chỉ nhận lưu lượng từ CloudFront edge IPs |
| **AWS Public IPv4 (cho ALB)** | 2 Public IPv4 tự cấp bởi AWS cho 2 Public Subnet của ALB ($0.005/h) | **$7.30** | Chi phí cố định do AWS tính phí Public IPv4 từ 02/2024 |
| **Amazon ECS Fargate (API Service)** | 1 Task 0.5 vCPU (512 CPU), 1.0 GB RAM trong Private Subnet (khớp `api.tf`) | **$18.02** | Tối ưu: scale về `desired_count = 0` ngoài giờ demo/bảo vệ |
| **Amazon ECS Fargate (Worker Service)** | 1 Task 0.25 vCPU, 0.5 GB RAM chạy trong Private Subnet (outbox + email) | **$9.05** | Polling SQS xử lý sự kiện bất đồng bộ |
| **Amazon ECS Fargate (Notification Service)** | 1 Task 0.25 vCPU, 0.5 GB RAM chạy trong Private Subnet | **$9.05** | Xử lý gửi email qua SES và lưu vết `processed_event` |
| **Amazon ECS Fargate (Assistant Service)** | 1 Task 0.5 vCPU, 2 GB RAM (RAG, embedding EmbeddingGemma chạy trong task) | **$0.00** *(chế độ chờ)* | **`desired_count = 0`** (tiết kiệm hoàn toàn $22.50/tháng; chỉ bật khi demo) |
| **AWS Public IPv4 (cho ECS Tasks)** | 0 IPv4 public (Toàn bộ task đặt trong Private Subnet) | **$0.00** | Tiết kiệm $3.65/task/tháng so với phương án đặt ở Public Subnet |
| **NAT Egress (Single-AZ)** | NAT Instance `t4g.nano` trong Public Subnet (có swap 1GB, gp3 8 GB + 1 public IPv4) | **$8.30** | Thay NAT Gateway (~$32.40). Tắt ngoài giờ demo để không tính tiền |
| **Amazon RDS for PostgreSQL** | Instance `db.t4g.micro`, 20 GB gp3, backup tự động lưu 7 ngày | **$18.00** | Compute ~$15.70/tháng + storage gp3 ~$2.30/tháng |
| **Amazon Cognito User Pool** | Quản lý định danh OIDC cho ~1,200 active users, TOTP MFA | **$0.00** | Miễn phí trong gói Always Free cho tối đa 50,000 MAU |
| **Amazon S3 (Docs, Profile files & Web SPA)** | 3 Buckets (Docs, Profile, Web), mã hóa KMS | **$0.50** | Miễn phí 5 GB trong 12 tháng đầu |
| **Amazon CloudFront** | CDN phân phối Web SPA & reverse proxy `/api/*` về ALB | **$0.00** | Miễn phí trong gói Always Free 1 TB/tháng của AWS |
| **Amazon SQS** | 3 Queues chính + 3 DLQ tương ứng (outbox, identity, assistant) | **$0.00** | Miễn phí trong gói Always Free 1,000,000 requests/tháng |
| **Amazon CloudWatch** | Logs ingestion + 5 CloudWatch Alarms + 1 Dashboard SLI | **$3.50** | 5 GB log đầu tiên được miễn phí; Dashboard $3.00/tháng |
| **Amazon Route 53 (Cloud Map)** | 1 private hosted zone của namespace Cloud Map `internal` (API gọi assistant qua DNS nội bộ) | **$0.50** | Phí cố định $0.50/hosted zone/tháng, tính cả khi tắt dịch vụ; truy vấn DNS trong VPC miễn phí (thấy trong Cost Explorer 01/12) |
| **AWS X-Ray (Distributed Tracing)** | ADOT Collector sidecar trong 4 ECS tasks (`OTEL_EXPORTER_OTLP_ENDPOINT`); `$5.00 / 1 triệu traces` đầu ghi (sau 100k free/tháng) | **~$0.00 – $1.50** *(sau PR #177)* | **Trước 03/12:** phát sinh `~246.000 traces/ngày` (~$1.06–$1.84/ngày, ~$38–$55/tháng nếu để 24/7) và **không có trong dự toán ban đầu**. Sau PR #177 (`94d282c`), chỉ trace request/SQS thật |
| **AWS Secrets Manager & KMS** | 4 secrets (DB, app, assistant, demo) + 1 KMS Customer Managed Key | **$2.60** | $0.40/secret/tháng + $1.00/KMS key |
| **Chi phí truyền dữ liệu (Data Transfer)** | Data Transfer Out ra ngoài Internet (~10 GB) | **$1.00** | – |
| **TỔNG CỘNG DỰ TOÁN BAN ĐẦU (24/7, CHƯA GỒM X-RAY & TAX)** | | **~$94.02 / tháng** | **VƯỢT ngưỡng Budgets 50 USD và hạn mức thẻ 60 USD nếu bật 24/7 liên tục!** |
| **TỔNG DỰ TOÁN KHI TỐI ƯU DỪNG NGOÀI GIỜ** | Chi phí cố định không thể tắt (~$32.90) + Chi phí hoạt động ~40–80h demo (~$3.35–$6.70) | **~$36.25 – $39.60 / tháng** | Chỉ đạt được sau khi chặn orphan traces X-Ray (PR #177) và tắt tài nguyên compute ngoài giờ demo |

> [!WARNING]
> **Giải trình chênh lệch Dự toán vs Thực tế & Chiến lược kiểm soát chi phí (cập nhật 03/12/2026):**
> - Nếu để toàn bộ tài nguyên chạy 24/7 không tắt, tổng chi phí thực tế trước khi sửa X-Ray đạt **`$5.57 – $6.54 USD/ngày`** (tức **~$167 – $196 USD/tháng** nếu giữ 24/7 cả tháng, gần gấp đôi mức dự toán 24/7 ban đầu `$94.02/tháng`).
> - Nhóm phân tích 2 cấu phần và bảng đối chiếu chi tiết theo ngày bên dưới:
>   1. **Nhóm chi phí cố định vẫn duy trì khi tắt dịch vụ (~$32.90/tháng):**
>      - ALB ($16.20) và 2 Public IPv4 của ALB ($7.30) (giữ nguyên để tránh mất cấu hình DNS và CloudFront target).
>      - Dung lượng lưu trữ ổ đĩa RDS gp3 20 GB ($2.30/tháng) ngay cả khi DB stopped.
>      - 4 Secrets trong Secrets Manager và 1 KMS Key ($2.60/tháng).
>      - CloudWatch Dashboard và lưu trữ log ($3.50/tháng), S3 static assets ($0.50/tháng).
>      - Route 53 private hosted zone của namespace Cloud Map ($0.50/tháng).
>   2. **Nhóm chi phí biến đổi được tối ưu bằng quy trình tắt ngoài giờ + lọc trace X-Ray:**
>      - **Task Assistant (2 GB RAM):** Đặt `desired_count = 0` khi không demo (những ngày verify M3 `02/12–03/12` bật `desired_count = 1` nên ECS tăng từ `$1.48` lên `$1.79/ngày`).
>      - **Tắt NAT Instance ngoài giờ:** Dừng EC2 NAT instance (`aws ec2 stop-instances`) giúp tiết kiệm toàn bộ phí compute và phí public IPv4 nhàn rỗi.
>      - **Tạm dừng RDS PostgreSQL ngoài giờ:** Sử dụng `aws rds stop-db-instance` giúp tiết kiệm toàn bộ phí compute ~$15.70/tháng. **Lưu ý:** AWS RDS chỉ cho phép dừng tối đa **7 ngày liên tục**, sau 7 ngày AWS sẽ **tự động khởi động lại DB instance**. Do đó nếu tạm ngưng dài ngày cần theo dõi và dừng lại định kỳ (hoặc chạy `terraform destroy` ngay sau bảo vệ).
>      - **Scale ECS Tasks về 0 ngoài giờ:** Scale `hr-platform-staging-api`, `worker`, `notification`, `assistant` về `desired_count = 0` giúp tiết kiệm chi phí compute ECS.
>   3. **Đối chiếu Dự toán vs Thực tế theo ngày ([`cost-explorer-daily.csv`](cost-explorer-daily.csv), lấy tới 07/12/2026):**
>
> | Dịch vụ AWS | Dự toán 24/7 (`/ngày` = `/30`) | Thực tế `01/12` *(24h, Est.)* | Thực tế `02/12` *(24h, Est.)* | Giải thích nguyên nhân chênh lệch |
> |---|---|---|---|---|
> | **Amazon ECS Fargate** | `$1.19` *($36.12/tháng)* | **`$1.48`** | **`$1.79`** | `01/12` cao hơn `$0.29/ngày` do mỗi task có thêm **ADOT collector sidecar container**; `02/12` tăng thêm do bật **`assistant` (`desired_count = 1`, 2 GB RAM)** cho T5 |
> | **AWS X-Ray** | `$0.00` *(chưa có trong dự toán)* | **`$1.48`** *(30/11: `$1.06`)* | **`$1.99`** | **Nguyên nhân xác minh thật trên X-Ray** (`aws xray get-trace-summaries` khung `10:24–10:39 UTC` `03/12`, trước PR #177): **0 trace `/api/v1/health`** (đã bỏ qua bằng `ignoreIncomingRequestHook`), thay vào đó là **`2.570 traces / 15 phút` (~`246.000 traces/ngày`)** gồm `pg-pool.connect` (`641`), `pg.query:COMMIT/SELECT/START` (`594–624` mỗi loại do `OutboxPublisher` quét 1 giây/lần) và `POST sqs` (`92` do long-poll 20s) |
> | **Amazon RDS** | `$0.60` *($18.00/tháng)* | `$0.69` | `$0.69` | Bật 24/7 không stop (`db.t4g.micro` + 20 GB gp3 + I/O) |
> | **ALB** | `$0.54` *($16.20/tháng)* | `$0.60` | `$0.60` | Bật 24/7 trong 2 Public Subnet |
> | **VPC Public IPv4** | `$0.24` *(riêng ALB; NAT gộp EC2)* | `$0.36` | `$0.36` | Gồm 2 IP ALB (`$0.24`) + 1 IP NAT (`$0.12`) hiển thị chung dưới mục VPC |
> | **EC2 NAT + EBS** | `$0.15` *(chưa tính IP NAT)* | `$0.16` | `$0.17` | `t4g.nano` (`$0.13`) + EBS 8 GB (`$0.03–$0.04`) |
> | **Route 53 (Cloud Map)** | `$0.50/tháng` | `$0.50` *(1 lần đầu tháng)* | `$0.00` | Phí cố định private hosted zone tính vào ngày 01 |
> | **KMS, Secrets, ECR, S3, CE** | `$0.10` | `$0.11` | `$0.12` | 4 secrets + KMS CMK + Cost Explorer API |
> | **Tax (VAT ~10%)** | *(chưa gộp vào bảng gốc)* | `$2.06` | *(chưa kết chuyển ngày 02)* | AWS áp dụng thuế trên hóa đơn (đã chốt cộng cho đầu tháng) |
> | **Tổng ngày** | **`~$3.13/ngày`** *(chưa X-Ray/Tax)* | **`$7.44`** | **`$5.72`** | `30/11` (`Est=False`) = **`$3.85`**; `03/12` = **`$4.48`**; **`04–05/12` tạm tắt = `$0.94/ngày`**; `06/12` bật lại lúc ~22:00 = **`$2.56`**; `07/12` mới `$0.50` *(trễ ~24h)* |
>
>   4. **Theo dõi thực tế tới 07/12 so với Budgets `$50 USD` & Hiệu quả cắt/lấy mẫu X-Ray:**
>      - **Đã chi thực tế (AWS Budgets `hr-platform-staging-monthly-budget` tính tới `07/12` — kỳ hóa đơn tháng 12, không gồm `$3.85` của ngày `30/11` thuộc tháng 11):** **`$22.58 USD / $50.00 USD`** (khớp tổng Cost Explorer `01/12–07/12` trong [`cost-explorer-daily.csv`](cost-explorer-daily.csv): `01/12` = `$7.44` [gồm Tax `$2.06`], `02/12` = `$5.72`, `03/12` = `$4.48`, **`04/12–05/12` tạm tắt = `$0.94/ngày`** [`X-Ray $0.00, ECS $0.00`], `06/12` bật lại lúc ~22:00 = `$2.56` [`X-Ray $0.32, ECS $0.91`], `07/12` chưa kết chuyển đủ = `$0.50`).
>      - **Hành động 1 — Đã triển khai (`TV1`, `03/12`, [PR #177](https://github.com/Acerchicken/HR-Enterprise-Platform/pull/177) `94d282c`, đã deploy staging `20cb89c`):** Bỏ tạo root trace cho SQL (`pg-pool.connect`, `pg.query`) và HTTP ngoài incoming request. Kiểm chứng trực tiếp trên AWS X-Ray khung `15:19–15:39 UTC` (`03/12`): giảm từ `2.570 traces / 15 phút` xuống còn **`1 trace / 20 phút`** khi rỗi.
>      - **Hành động 2 — Đã áp dụng (`TV3`, `07/12`, `infra/staging/tracing.tf`):** Bật `OTEL_TRACES_SAMPLER=parentbased_traceidratio` và `OTEL_TRACES_SAMPLER_ARG=0.1` lên toàn bộ ECS services trên staging trước khi chạy tải M5. Kiểm chứng thực tế bằng `aws xray get-trace-summaries` trong lượt tải A2 (`16:15–16:32 UTC` `07/12`, `50.511` ALB requests): chỉ phát sinh **`5.086` traces (`10,07%`)**, giảm ~90% chi phí ingestion/storage X-Ray khi tải cao.
>      - **Dự kiến tới bảo vệ (`11/12`):** `22,58` (`01–07/12`) + `~4,00` (phần còn lại ngày `07/12` do chạy M4/M5/PITR trễ ~24h) + `3 × 0,94` (tạm tắt `08–10/12` = `2,82`) + `~5,00` (ngày bảo vệ `11/12` bật toàn bộ) **`≈ $34,4 USD`** *(khoảng `~$33 – $36 USD`)* — **an toàn dưới ngưỡng AWS Budgets `$50.00 USD`** và trần thẻ `$60`.

---

## 4. Quản trị rủi ro & Chiến lược kiểm soát chi phí

Để đảm bảo an toàn tuyệt đối cho tài chính của nhóm trong suốt quá trình triển khai:

1. **Quản trị tài khoản và thanh toán:**
   * Hệ thống staging sử dụng tài khoản AWS của **TV3 (Bảo)**, liên kết thẻ thanh toán quốc tế Debit đã được cài đặt hạn mức chi tiêu tối đa 1.500.000 VNĐ (~60 USD).
   * Nhóm đăng ký gói **AWS Educate / GitHub Student Developer Pack** (tài khoản `bao1022004`) để bổ sung credit hỗ trợ.

2. **Thiết lập cảnh báo ngân sách tự động (AWS Budgets):**
   * Ngưỡng 1 (**$25.00 USD - 50% ngân sách**): Gửi email cảnh báo sớm cho TV3 (Bảo) và TV1 (Dương) để kiểm tra dung lượng log và lưu lượng.
   * Ngưỡng 2 (**$40.00 USD - 80% ngân sách**): Cảnh báo khẩn cấp để rà soát các tài nguyên nhàn rỗi, lưu lượng NAT hoặc task chạy thừa.
   * Ngưỡng 3 (**$50.00 USD - 100% ngân sách**): Kích hoạt quy trình hạ cấu hình hoặc tạm tắt container ngoài giờ demo.

3. **Phương án dự phòng kỹ thuật (Fallback Plan):**
   * Nhóm đã trao đổi và được sự xác nhận đồng ý của **TV2 (Thanh)** về việc sử dụng tài khoản **Azure for Students ($100 credit miễn phí không cần thẻ tín dụng)** làm phương án dự phòng chính thức.
   * Nếu tài khoản AWS gặp sự cố thanh toán thẻ hoặc bị giới hạn quota trong tuần 9, nhóm sẽ kích hoạt ngay tài khoản Azure của TV2 và triển khai hệ thống lên **Azure Container Apps + Azure Database for PostgreSQL Flexible Server** mà không phải sửa mã nguồn ứng dụng.
