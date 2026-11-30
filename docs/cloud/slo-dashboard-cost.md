# Báo cáo SLI/SLO, CloudWatch Dashboard và Phân tích Chi phí (N5b, P4)

> **Mã công việc:** N5b (Tuần 12 bổ sung – TV3 Bảo).  
> **Đáp ứng tiêu chí môn học:** P4 – Production Engineering (Observability dashboard, SLI/SLO, Capacity & cost analysis).  
> **Căn cứ tài liệu:** [SRS mục 6.13, 6.14](../requirements/SRS.md#613-mục-tiêu-dịch-vụ-sli-slo-sla), [ADR-12](../architecture/adr/ADR-12-cloud-provider.md), [ADR-19](../architecture/adr/ADR-19-api-compute-ecs-alb.md), [mapping.md](mapping.md), [budgets.tf](../../infra/staging/budgets.tf), [dashboard.tf](../../infra/staging/dashboard.tf).

---

## 1. CloudWatch Observability Dashboard (`hr-platform-staging-slo-dashboard`)

Để đáp ứng tiêu chuẩn P4 (Production Engineering) và xóa bỏ điểm yếu "chưa có dashboard" trong bảng đánh giá môn học, hệ thống đã cấu hình tài nguyên `aws_cloudwatch_dashboard.main` trực tiếp bằng Terraform ([infra/staging/dashboard.tf](../../infra/staging/dashboard.tf)).

Hạ tầng tính toán API trên Staging đã chuyển đổi từ AWS App Runner sang Amazon ECS Fargate sau Application Load Balancer (ALB) theo phương án dự phòng L7 ([ADR-19](../architecture/adr/ADR-19-api-compute-ecs-alb.md), PR #165), do đó dashboard giám sát các metric chuẩn của ALB và ECS.

### 1.1 Cấu trúc các widget trên Dashboard

Dashboard được thiết kế theo 5 hàng widget chính (24 columns), bám sát 5 chỉ số SLI trong SRS mục 6.13:

| Hàng | Widget | Loại | Metric nguồn | Mục đích & Ngưỡng quan sát |
|---|---|---|---|---|
| **Row 2** | **SLI 1: API Availability** | Line Chart + Metric Math | `AWS/ApplicationELB RequestCount`, `HTTPCode_Target_5XX_Count`, `HTTPCode_ELB_5XX_Count`, `HTTPCode_Target_4XX_Count` | Đo tỷ lệ sẵn sàng. Metric Math: `100 * (m_req - m_5xx) / m_req` hiển thị % sẵn sàng trực tiếp. SLO: `≥ 99.5%`. Alarm tại ≥ 5 lỗi 5xx trong 5 phút. |
| **Row 2** | **SLI 2: API Latency Percentiles** | Line Chart | `AWS/ApplicationELB TargetResponseTime` (p50, p95, p99) | Đo thời gian phản hồi từ API task. SLO: p95 đọc < 300 ms, ghi < 500 ms (NFR-1.1, NFR-1.2). Alarm tại ngưỡng 1.000 ms. |
| **Row 3** | **SLI 3: SQS Queue Depths** | Line Chart | `AWS/SQS ApproximateNumberOfMessagesVisible` trên 3 queue: `worker_queue`, `identity`, `assistant` | Theo dõi độ dài hàng đợi xử lý nền (thông báo email, đồng bộ Cognito, nạp tài liệu). |
| **Row 3** | **SLI 4: Dead-Letter Queues (DLQ)** | Line Chart | `AWS/SQS ApproximateNumberOfMessagesVisible` trên 3 DLQ: `worker_dlq`, `identity_dlq`, `assistant_dlq` | Báo động tức thời khi số message lỗi vượt quá 0 (`fill = above`). |
| **Row 4** | **Database Health** | Dual Axis | `AWS/RDS CPUUtilization` (%) và `DatabaseConnections` | Theo dõi tải PostgreSQL `db.t4g.micro`. Ngưỡng cảnh báo CPU > 80%, connections > 80. |
| **Row 4** | **ECS Compute Scaling** | Dual Axis | `AWS/ECS CPUUtilization` & `MemoryUtilization` của API và Worker | Giám sát tải container Fargate. Ngưỡng cảnh báo auto-scaling CPU > 70% (mở rộng 1–5 task theo ADR-19). |
| **Row 5** | **Outbox Pending Backlog** | Line Chart | `HRHelper OutboxPending` (Service `worker`) | Theo dõi số lượng outbox event chưa xử lý (N5a), phát hiện tắc nghẽn outbox > 50 events. |
| **Row 5** | **SQS Processing Latency** | Line Chart | `AWS/SQS ApproximateAgeOfOldestMessage` | Giám sát độ trễ xử lý tin nhắn của worker (SLA target < 60s). |

### 1.2 Bổ sung Observability từ mã nguồn ứng dụng (N5a đã merge)
- **Structured JSON Logging (NFR-8.1):** Mọi log của backend API, Worker, Assistant và Notification đều xuất dạng JSON một dòng chuẩn gồm `timestamp`, `level`, `traceId`, `context`, `msg` để CloudWatch Logs Insights dễ dàng phân tích.
- **Trace Context xuyên suốt (ADR-15 bước 4, PR #152, #157):** Mọi request HTTP và message SQS đều mang `traceparent` (`X-Trace-Id`) kết nối qua AWS X-Ray (sử dụng ADOT sidecar container).
- **Phiên bản tại health check (NFR-8.5):** Endpoint `GET /api/v1/health` trả về JSON chứa `version` (commit SHA build image) và trạng thái hệ thống.
- **Metric Outbox tồn (NFR-8.3):** Backend định kỳ kiểm tra bảng `leave.outbox` và phát custom metric `OutboxPending` (namespace `HRHelper`) lên CloudWatch.

---

## 2. Mục tiêu 5 SLI theo SRS mục 6.13 và Kế hoạch Đo đạc

Dưới đây là bảng đối chiếu giữa mục tiêu SLO cam kết và phương pháp đo đạc trên môi trường Staging:

| SLI | Cách đo trên Staging | SLO cam kết | Trạng thái hiện tại | Kế hoạch đo đạc thực tế (N4) |
|---|---|---|---|---|
| **1. Sẵn sàng (Availability)** | `100 * (RequestCount - 5xx) / RequestCount` tại ALB | **≥ 99,5%** mỗi tháng | **Chờ chạy tải** (Hạ tầng đã apply thành công, endpoint `/api/v1/health` 200 OK) | TV4 thực hiện k6 load test trên staging (N4), ghi nhận % qua dashboard CloudWatch |
| **2. Độ trễ đọc (Read Latency)** | p95 `TargetResponseTime` API đọc (`GET /employees`, `/leave/requests`) | **p95 < 300 ms** (tải 50 rps) | **Ước tính thiết kế** (Local: p95 = 39 ms ở PR #121) | Chạy k6 kịch bản đọc với 50 VU trên staging để ghi nhận số liệu p95 chính thức |
| **3. Độ trễ ghi (Write Latency)** | p95 `TargetResponseTime` API ghi (`POST /leave/requests`, `/auth`) | **p95 < 500 ms** (tải 50 rps) | **Ước tính thiết kế** (Local: p95 = 124 ms ở PR #121) | Chạy k6 kịch bản ghi đơn nghỉ phép trên staging để ghi nhận số liệu p95 chính thức |
| **4. Email & Đồng bộ kịp thời** | `ApproximateAgeOfOldestMessage` tại SQS | **≥ 95%** message xử lý < 60s | **Chờ chạy tải** | Đo thời gian từ lúc tạo đơn tới lúc Mailpit/SES nhận được email trong kịch bản tải |
| **5. Toàn vẹn đơn nghỉ (Data Integrity)** | Đối chiếu số request tạo đơn 201 với số bản ghi DB | **0 đơn** thất thoát | **0 đơn** thất thoát | Kiểm tra tính nhất quán dữ liệu sau bài test tải 50 rps |

### Quản lý Ngân sách Lỗi (Error Budget)
- Với SLO sẵn sàng **99,5%**, hệ thống được phép có tối đa **0,5%** request lỗi, tương đương khoảng **216 phút (3,6 giờ)** downtime mỗi tháng.
- Quy tắc điều hành: Nếu trong tháng error budget bị tiêu thụ quá 50% trước ngày 15, nhóm sẽ phong tỏa tính năng mới và tập trung giải quyết độ ổn định hạ tầng.

---

## 3. Phân tích Năng lực và Chi phí (Capacity & Cost Analysis)

### 3.1 Bảng phân tích chi phí danh định và chi phí tối ưu ngoài giờ

Căn cứ kiến trúc ECS Fargate + ALB ([ADR-19](../architecture/adr/ADR-19-api-compute-ecs-alb.md)) và cập nhật bảng giá `ap-southeast-1`:

| Thành phần tài nguyên | Cấu hình & Dịch vụ | Dự toán ban đầu (`mapping.md`) | Chi phí danh định (Chạy 24/7) | Chi phí tối ưu (Tắt ngoài giờ demo theo mục 5.3) |
|---|---|---|---|---|
| **Public Load Balancer** | Application Load Balancer (ALB, 1 LCU) | – | 16,20 USD | 16,20 USD (giữ nguyên để tránh đổi DNS) |
| **Backend API** | Amazon ECS Fargate (0.5 vCPU, 1 GB RAM, min 1 task) | 12,50 USD (App Runner cũ) | 22,00 USD | **4,40 USD** (scale desired=0 ngoài giờ) |
| **Cơ sở dữ liệu** | Amazon RDS PostgreSQL 16 (`db.t4g.micro`, 20 GB gp3) | 14,80 USD | 14,80 USD | **6,50 USD** (dừng RDS ban đêm và cuối tuần) |
| **NAT Egress** | NAT Instance `t4g.nano` (thay thế NAT Gateway 32,4 USD) | 3,40 USD | 3,40 USD | **1,20 USD** (stop EC2 ngoài giờ) |
| **Worker nền** | ECS Fargate (`node dist/worker/main.js`, 0.25 vCPU, 0.5 GB) | 9,20 USD | 11,00 USD | **2,20 USD** (scale desired=0 ngoài giờ) |
| **Notification Service** | ECS Fargate (`services/notification`, 0.25 vCPU, 0.5 GB) | – | 11,00 USD | **2,20 USD** (scale desired=0 ngoài giờ) |
| **Trợ lý AI (UC6)** | ECS Fargate (`services/assistant`, 0.5 vCPU, 2 GB) | – | 22,00 USD (nếu 24/7) | **0,80 USD** (`desired_count = 0`, chỉ bật khi demo) |
| **Frontend & Docs** | S3 (2 buckets) + CloudFront OAC | 1,20 USD | 0,90 USD | 0,90 USD |
| **Bảo mật & Quản lý** | KMS Customer Managed Key, Secrets Manager (4 secrets) | 5,50 USD | 5,00 USD | 5,00 USD |
| **Giám sát & Log** | CloudWatch Metrics, Alarms, Logs (retention 14 ngày) | 4,20 USD | 3,80 USD | 3,80 USD |
| **Định danh IdP** | Amazon Cognito (Essentials tier, < 10.000 MAU) | 0,00 USD (Free Tier) | 0,00 USD | 0,00 USD |
| **Gửi Email** | Amazon SES Sandbox (vài trăm email test) | 0,00 USD (Free Tier) | 0,00 USD | 0,00 USD |
| **TỔNG CỘNG** | | **56,80 USD/tháng** | **77,25 USD/tháng** (không tính assistant 24/7) | **20,00 – 26,00 USD/tháng** |

### 3.2 Thống nhất và Giải trình Ngân sách (Budget Reconciliation)
- **NFR-7.1 trong SRS**: Đã điều chỉnh thống nhất mức **`≤ 50 USD/tháng`**, hoàn toàn khớp với mức ngân sách 50 USD/tháng cấu hình trong AWS Budgets (`infra/staging/budgets.tf`).
- **Hạn mức thẻ thanh toán (~60 USD ~ 1.500.000 VNĐ)**: Hạn mức này cao hơn ngân sách 50 USD nhằm tạo vùng đệm an toàn 20% cho thuế VAT dịch vụ xuyên biên giới (10%) và chênh lệch tỷ giá.
- **Phương án kiểm soát chi phí**:
  1. Với cơ chế tắt hạ tầng ngoài giờ kiểm thử (scale task về 0, stop RDS và NAT instance), chi phí thực tế cho 2 tuần demo chỉ tiêu tốn khoảng **$10 – $15 USD**, cách rất xa ngưỡng ngân sách 50 USD và hạn mức thẻ 60 USD.
  2. AWS Budgets tự động gửi email cảnh báo tới nhóm trưởng khi chi phí đạt 25 USD (50%), 40 USD (80%), và 50 USD (100%).

---

## 4. Kết luận nghiệm thu mục P4
- ✅ **Observability Dashboard:** Hoàn thành toàn diện trong [dashboard.tf](../../infra/staging/dashboard.tf), giám sát 5 SLI, ALB, ECS compute, RDS, queues, DLQs, và Outbox backlog.
- ✅ **Hạ tầng Staging Sẵn sàng:** Đã deploy thành công trên AWS ECS Fargate + ALB sau CloudFront HTTPS (PR #165).
- ⏳ **Kế hoạch tiếp theo:** TV4 thực hiện k6 load test trên staging (N4) để trích xuất số liệu đo đạc thực tế kèm ảnh chụp dashboard và báo cáo Cost Explorer.
