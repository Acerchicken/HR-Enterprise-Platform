# ADR-12 – Chọn cloud provider

| Mục | Nội dung |
|---|---|
| Trạng thái | **Đã chấp nhận** |
| Ngày quyết định | 8/11/2026 (PR #52) |
| Thời điểm | Tuần 8 – 9 (26/10 – 9/11/2026) |
| Người viết | TV3 (Bảo) |
| Góc nhìn | Hệ thống |
| ADR liên quan | [ADR-00](ADR-00-managed-services.md), [ADR-03](ADR-03-sync-workflow-async-notification.md), [ADR-06](ADR-06-availability-50-rps.md) |
| Nguồn gốc | Mục quyết định trong [tuần 9](../../progress/tuan-09/README.md) |

## Lịch sử thay đổi

- Tuần 8: bản đề xuất đầu tiên (PR #12) bị đóng vì còn 2 điểm cần sửa; ADR chưa chốt trong tuần 8.
- 8/11/2026: bản sửa được merge (PR #52) và được chấp nhận. Nội dung dưới đây là bản này.
- 10/11/2026: chỉ tạo tài nguyên AWS ở tuần 12–13 để giảm chi phí ([tuần 10, mục 3](../../progress/tuan-10/README.md#lùi-thời-điểm-chạy-staging-trên-aws-sang-tuần-1213-10112026)). Lựa chọn AWS không đổi.
- 30/11/2026: AWS không cho tài khoản mới tạo App Runner, nên API chuyển sang ECS Fargate + ALB sau CloudFront theo
  [ADR-19](ADR-19-api-compute-ecs-alb.md). Các đoạn nhắc App Runner và VPC Connector bên dưới chỉ còn giá trị lịch sử; lựa chọn
  AWS và các dịch vụ khác không đổi. Không sửa nội dung quyết định (quy tắc 3 của [README](README.md)).
- 10/12/2026: viết lại theo [mẫu](template.md) mới: tách ràng buộc, phân tích ưu, nhược điểm từng phương án, căn cứ chấm điểm,
  hệ quả và rủi ro (Duong yêu cầu). Không đổi lựa chọn, điểm, trạng thái hay các con số dự toán.

## 1. Bối cảnh

Nhóm cần chọn cloud provider để triển khai hệ thống Enterprise HR Platform (~2,000 nhân viên, workload peak ≈ 10 RPS, thiết kế
cho 50 RPS theo NFR tuần 5). Hệ thống tuân theo các quyết định kiến trúc đã chốt: modular monolith ([ADR-01](ADR-01-modular-monolith.md)), PostgreSQL ([ADR-02](ADR-02-postgresql.md)),
managed services cho database, storage và identity ([ADR-00](ADR-00-managed-services.md)), không dùng Kubernetes ([ADR-06](ADR-06-availability-50-rps.md)). Cần chốt provider ở tuần 8/9 để
viết IaC (Terraform) và deploy staging lần đầu.

## 2. Ràng buộc và yếu tố quyết định

**Ràng buộc:**

- Ngân sách hạ tầng theo NFR là < 100 USD/tháng (mục tiêu tối ưu nội bộ ban đầu ~50 USD/tháng).
- Cần đủ 7 capability managed: database, storage, auth, queue, container, monitor, KMS.
- Cần thẻ thanh toán hoặc credit; nhóm là sinh viên.
- Container OCI và PostgreSQL để không khóa code vào một cloud.

**Yếu tố quyết định:**

1. Đủ dịch vụ managed cho 7 capability.
2. Phù hợp chuẩn môn học và mô hình tham chiếu (Well-Architected Framework).
3. Hệ sinh thái, tài liệu, Terraform.
4. Tiếp cận credit sinh viên, ổn định tài khoản.
5. Chi phí trong ngân sách.
6. Hỗ trợ AI/RAG (pgvector, LLM API).

## 3. Các phương án

### A. Amazon Web Services (AWS)

Hệ sinh thái cloud enterprise toàn diện nhất; App Runner (API), ECS Fargate (Worker), RDS PostgreSQL, S3, Cognito, SQS,
CloudWatch, Secrets Manager.

- **Ưu điểm:**
  - Đủ dịch vụ managed cho cả 7 capability, mỗi capability có dịch vụ trưởng thành.
  - Là nền tảng tham chiếu của môn học; Well-Architected Framework dùng trực tiếp cho phần bảo vệ.
  - Tài liệu, ví dụ Terraform nhiều nhất.
  - RDS PostgreSQL 16 có `pgvector`, PITR.
- **Nhược điểm:**
  - Cần thẻ thanh toán quốc tế; credit sinh viên khó tiếp cận hơn Azure.
  - Nhiều dịch vụ tính tiền theo giờ (NAT, load balancer, public IPv4); dễ vượt ngân sách nếu quên tắt.
  - Tài khoản mới có thể bị giới hạn dịch vụ (đã xảy ra với App Runner, [ADR-19](ADR-19-api-compute-ecs-alb.md)).

### B. Microsoft Azure

Tích hợp tốt với OIDC enterprise; hỗ trợ gói Azure for Students ($100 credit không cần thẻ tín dụng); Azure Container Apps,
PostgreSQL Flexible Server, Blob Storage, Service Bus.

- **Ưu điểm:**
  - Credit sinh viên không cần thẻ tín dụng; tài khoản ổn định cho sinh viên.
  - Entra ID mạnh cho doanh nghiệp đã dùng Microsoft 365.
  - Container Apps gọn cho container không cần cụm.
- **Nhược điểm:**
  - Không phải nền tảng tham chiếu của môn học.
  - Ít tài liệu, ví dụ Terraform hơn AWS cho từng dịch vụ.
  - Tên dịch vụ, mô hình mạng khác tài liệu môn học; nhóm phải tự ánh xạ khi viết tài liệu kiến trúc.

### C. Google Cloud Platform (GCP)

Cloud Run serverless container nhẹ, tự có HTTPS; Cloud SQL for PostgreSQL; Cloud Storage; Cloud Pub/Sub; gói credit dùng thử $300.

- **Ưu điểm:**
  - Cloud Run gọn, tự có HTTPS, scale về 0; chi phí compute thấp nhất ở tải nhỏ.
  - Credit dùng thử lớn.
  - Cloud SQL có pgvector; Vertex AI thuận cho phần AI.
- **Nhược điểm:**
  - Không phải nền tảng tham chiếu của môn học.
  - Credit dùng thử có thời hạn, có thể hết trước khi đồ án kết thúc.
  - Nhóm ít kinh nghiệm hơn.

## 4. So sánh theo tiêu chí

Điểm 1–5, không trọng số.

| Tiêu chí | A (AWS) | B (Azure) | C (GCP) | Căn cứ |
|---|---|---|---|---|
| Hỗ trợ đầy đủ 7 capability managed (DB, Storage, Auth, Queue, Container, Monitor, KMS) | 5 | 4 | 4 | Cả ba đủ; AWS có dịch vụ riêng, trưởng thành cho từng capability |
| Phù hợp chuẩn môn học và mô hình tham chiếu Cloud (Well-Architected Framework) | 5 | 4 | 4 | AWS là chuẩn tham chiếu của môn học |
| Mức độ phổ biến của hệ sinh thái, tài liệu và công cụ IaC (Terraform) | 5 | 4 | 4 | |
| Khả năng tiếp cận credit sinh viên và độ ổn định tài khoản | 3 | 5 | 4 | Azure for Students không cần thẻ; AWS cần thẻ quốc tế |
| Chi phí hàng tháng trong ngân sách (< 100 USD/tháng) | 4 | 4 | 5 | Cloud Run scale về 0 nên rẻ nhất ở tải nhỏ |
| Hỗ trợ mở rộng cho AI/RAG (pgvector, LLM API) ở tuần 12 | 5 | 4 | 5 | RDS và Cloud SQL có pgvector; GCP có Vertex AI |
| **Tổng điểm** | **27** | **25** | **26** | |

_Nguyên tắc phân định khi điểm số tiệm cận:_ khi các phương án đều đáp ứng yêu cầu kỹ thuật và chi phí, ưu tiên nền tảng là chuẩn
tham chiếu chính thức của môn học Cloud Application Development (AWS) để hỗ trợ tốt nhất cho tài liệu kiến trúc và phần phản biện
(Architecture Defense).

## 5. Quyết định

**Phương án được chọn:** **A (Amazon Web Services)**.

**Lý do chọn:**

- Ba phương án chênh nhau ít điểm; cả ba đều đáp ứng kỹ thuật và chi phí. Tiêu chí phân định là chuẩn tham chiếu của môn học
  (nguyên tắc ở mục 4).
- Điểm yếu lớn nhất của AWS (thẻ thanh toán, credit) được xử lý bằng hạn mức thẻ, AWS Budgets và phương án dự phòng Azure (mục 7).
- So với C: GCP rẻ hơn ở compute nhưng không phải chuẩn môn học, nhóm ít kinh nghiệm hơn và credit dùng thử có thời hạn.

**Chi tiết:**

1. **Chuẩn môn học & Kiến trúc:** AWS là nền tảng tham chiếu chuẩn của môn học và đồ án, mô hình Well-Architected Framework hỗ trợ đắc lực cho việc chấm điểm kiến trúc và bảo vệ đồ án.
2. **Compute tối ưu theo vai trò:**
   - Backend API chạy trên **AWS App Runner** (tự scale theo HTTP traffic, có sẵn HTTPS và Load Balancer). _Từ 30/11/2026 thay bằng ECS Fargate + ALB sau CloudFront, [ADR-19](ADR-19-api-compute-ecs-alb.md)._
   - Notification Worker chạy trên **Amazon ECS Fargate** (task độc lập, liên tục polling queue SQS mà không bị throttle CPU như App Runner).
3. **Database & AI:** Amazon RDS for PostgreSQL 16 hỗ trợ sẵn extension `pgvector` phục vụ tính năng RAG ở tuần 12, cùng cơ chế backup tự động và khôi phục point-in-time đáp ứng RPO ≤ 1 giờ, RTO ≤ 4 giờ ([ADR-00](ADR-00-managed-services.md)).
4. **Identity & Storage managed:** Sử dụng **Amazon Cognito User Pool** (chuẩn OIDC, miễn phí vĩnh viễn cho 50,000 MAU; [ADR-17](ADR-17-authentication.md) sau đó chọn gói Essentials, miễn phí dưới 10.000 MAU) và **Amazon S3** (presigned URL cho tải tài liệu trực tiếp). *Lưu ý kỹ thuật:* Token của Cognito dùng `client_id` thay vì `azp`, vai trò nằm trong `cognito:groups`. TV1 cập nhật module identity ở nhánh `feat/auth-cognito` tuần 9 để hỗ trợ cả Keycloak (local) và Cognito (staging).
5. **Message Queue:** Sử dụng **Amazon SQS** (serverless, miễn phí 1 triệu requests/tháng). Module outbox/worker của backend sử dụng interface trừu tượng `EventBus` (publish) và `EventConsumer` (consume) trong `src/messaging/` (chọn driver qua biến `QUEUE_DRIVER=rabbitmq|sqs`), giúp đổi môi trường mà không ảnh hưởng tới business logic.
6. **Mạng ra (Egress) của App Runner & Worker:** Khi gắn VPC Connector vào Private Subnet, toàn bộ outbound traffic của API đi qua VPC. Do Cognito JWKS là public endpoint không hỗ trợ Interface VPC Endpoint (PrivateLink), nhóm triển khai **NAT Instance `t4g.nano`** (~$8.30/tháng, đã gồm public IPv4 của NAT instance) tại Public Subnet, tắt ngoài giờ demo, để API và Worker gọi được Cognito JWKS, Secrets Manager, SQS và SMTP mà vẫn giữ chi phí thấp.
7. **Chi phí:** Dự toán khi chạy 24/7 là **~$56.80 USD/tháng** (dao động 54–59 USD), dưới hạn mức thẻ 1.500.000 VNĐ (~60 USD) của TV3 Bảo và trần môn học (< 100 USD/tháng). Biên an toàn chỉ ~3 USD nên tắt NAT, worker, API và RDS ngoài giờ demo (`infra/README.md` mục 5.3). Worker chạy trong Private Subnet qua NAT, không gán public IP cho task.

## 6. Hệ quả

**Tích cực:**

- Đủ dịch vụ managed cho mọi capability; các ADR sau dùng trực tiếp: Cognito ([ADR-17](ADR-17-authentication.md)), SNS và SQS ([ADR-15](ADR-15-service-extraction.md)), S3 ([ADR-13](ADR-13-document-storage.md)), X-Ray.
- Code không gắn chặt vào AWS: queue qua `QUEUE_DRIVER`, IdP qua OIDC, storage qua API kiểu S3, container OCI.
- Phần bảo vệ dùng được Well-Architected Framework làm khung.

**Tiêu cực và đánh đổi:**

- Biên ngân sách rất mỏng (~3 USD dưới hạn mức thẻ khi chạy 24/7); phải tắt tài nguyên ngoài giờ demo.
- Mọi quyết định sau phải tính chi phí theo giờ (ví dụ ADR-15, ADR-16, ADR-19 đều có mục chi phí).
- Phụ thuộc tài khoản cá nhân và thẻ của một thành viên.

## 7. Rủi ro

| Rủi ro | Khả năng | Ảnh hưởng | Giảm thiểu |
|---|---|---|---|
| Tài khoản và thẻ thanh toán: AWS yêu cầu thẻ quốc tế | Cao | Cao | Tài khoản AWS cá nhân của TV3 (Bảo) liên kết thẻ Debit hạn mức tối đa 1.500.000 VNĐ (~60 USD), kết hợp đăng ký credit sinh viên qua AWS Educate / GitHub Student Developer Pack |
| Chi phí vượt ngân sách | Trung bình | Cao | AWS Budgets cảnh báo ở 3 mốc (ngân sách 50 USD/tháng): **25 USD (50%)** rà soát log và lưu lượng; **40 USD (80%)** kiểm tra tài nguyên nhàn rỗi hoặc lưu lượng NAT; **50 USD (100%)** hạ cấu hình hoặc tạm tắt container ngoài giờ demo |
| Tài khoản AWS gặp sự cố hạn mức hoặc thẻ | Trung bình | Cao | Phương án dự phòng: **TV2 (Thanh) xác nhận đồng ý** cung cấp tài khoản **Azure for Students ($100 credit không cần thẻ)**; chuyển sang Azure Container Apps + Azure Database for PostgreSQL Flexible Server theo phương án B mà không sửa code nhờ container OCI và PostgreSQL |
| Tài khoản mới bị giới hạn dịch vụ | Trung bình | Trung bình | Đã xảy ra với App Runner; xử lý bằng [ADR-19](ADR-19-api-compute-ecs-alb.md) (ECS Fargate + ALB) |

## 8. Tiêu chí nghiệm thu

- Tài khoản AWS được kích hoạt và cài đặt AWS Budget cảnh báo ở 25 USD, 40 USD, 50 USD.
- Bảng mapping 7 capability sang dịch vụ AWS cụ thể được phê duyệt trong `docs/cloud/mapping.md`.
- Dự toán chi phí chi tiết đồng bộ ở mức ~56,80 USD/tháng khi chạy 24/7 (dưới hạn mức thẻ 60 USD; tắt ngoài giờ demo để giữ dưới ngân sách 50 USD/tháng), khớp với Terraform (`network.tf`, `budgets.tf`, `sqs_worker.tf`).
- Viết được mã Terraform (IaC) dựng lại toàn bộ hạ tầng staging trên AWS trong tuần 9.

## 9. Khi nào xem lại

- Tài khoản AWS bị giới hạn quota, hoặc chi phí thực tế tuần 9 vượt quá 50 USD/tháng (ngân sách AWS Budgets) hoặc chạm ngưỡng
  60 USD (hạn mức thẻ thanh toán 1.500.000 VNĐ của TV3 Bảo): chuyển hạ tầng sang Microsoft Azure theo phương án dự phòng B.
